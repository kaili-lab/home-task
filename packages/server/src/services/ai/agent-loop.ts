import { ChatOpenAI } from "@langchain/openai";
import {
  HumanMessage,
  SystemMessage,
  ToolMessage,
  type BaseMessage,
} from "@langchain/core/messages";
import type { Bindings } from "../../types/bindings";
import { TOOL_DEFINITIONS } from "./tool-definitions";
import type { HistoryManager } from "./history-manager";
import type { PromptBuilder } from "./prompt-builder";
import type { HallucinationGuard } from "./hallucination-guard";
import type { ToolExecutor } from "./tool-executor";
import type { AIServiceResult, TaskIntent, ToolResult } from "./types";
import { withRetry, withTimeout } from "../../utils/ai-error-handler";

export class AgentLoop {
  constructor(
    private env: Bindings,
    private requestId: string,
    private historyManager: HistoryManager,
    private promptBuilder: PromptBuilder,
    private hallucinationGuard: HallucinationGuard,
    private toolExecutor: ToolExecutor,
  ) {}

  isDebugEnabled(): boolean {
    return this.env.NODE_ENV !== "production";
  }

  truncateText(text: string, maxLength = 240): string {
    if (text.length <= maxLength) return text;
    return `${text.slice(0, maxLength)}...(truncated)`;
  }

  toJsonPreview(value: unknown, maxLength = 800): string {
    try {
      const raw = JSON.stringify(value);
      if (!raw) return "";
      return this.truncateText(raw, maxLength);
    } catch {
      return "[unserializable]";
    }
  }

  toContentPreview(content: unknown): string {
    if (typeof content === "string") return this.truncateText(content);
    return this.toJsonPreview(content, 400);
  }

  toToolCallsPreview(
    toolCalls: Array<{ id?: string; name: string; args?: unknown }> | undefined,
  ): Array<{ id?: string; name: string; args: string }> {
    if (!toolCalls || toolCalls.length === 0) return [];
    return toolCalls.map((toolCall) => ({
      id: toolCall.id,
      name: toolCall.name,
      args: this.toJsonPreview(toolCall.args, 300),
    }));
  }

  debugLog(stage: string, details?: Record<string, unknown>): void {
    if (!this.isDebugEnabled()) return;
    const detailText = details ? ` ${this.toJsonPreview(details, 1200)}` : "";
    console.log(`[ai-debug][${this.requestId}][${stage}]${detailText}`);
  }

  createLLM(): ChatOpenAI {
    if (this.env.AIHUBMIX_API_KEY) {
      const config = {
        apiKey: this.env.AIHUBMIX_API_KEY,
        model: this.env.AIHUBMIX_MODEL_NAME || "deepseek-v3.2",
        temperature: 0,
        configuration: {
          baseURL: this.env.AIHUBMIX_BASE_URL,
        },
      };
      this.debugLog("model.select", {
        provider: "aihubmix",
        model: config.model,
        hasBaseURL: !!this.env.AIHUBMIX_BASE_URL,
      });
      return new ChatOpenAI(config as any);
    }

    this.debugLog("model.select", {
      provider: "openai",
      model: "gpt-4o",
    });
    return new ChatOpenAI({
      apiKey: this.env.OPENAI_API_KEY,
      model: "gpt-4o",
      temperature: 0,
    });
  }

  buildPayloadFromToolResult(
    toolResult: ToolResult | null,
  ): AIServiceResult["payload"] {
    return {
      task: toolResult?.task,
      conflictingTasks: toolResult?.conflictingTasks,
    };
  }

  buildUnsupportedIntentMessage(intent: TaskIntent): string | null {
    if (intent === "update") {
      return "AI 聊天暂不支持修改任务，请到任务列表中直接修改。";
    }
    if (intent === "delete") {
      return "AI 聊天暂不支持删除任务，请到任务列表中直接删除。";
    }
    return null;
  }

  async finishChat(params: {
    userId: number;
    message: string;
    content: string;
    type: AIServiceResult["type"];
    payload?: AIServiceResult["payload"];
    persistType?: boolean;
  }): Promise<AIServiceResult> {
    const { userId, message, content, type, payload, persistType = true } = params;
    await this.historyManager.saveMessage(userId, "user", message);
    if (persistType) {
      if (payload === undefined) {
        await this.historyManager.saveMessage(userId, "assistant", content, type);
      } else {
        await this.historyManager.saveMessage(
          userId,
          "assistant",
          content,
          type,
          payload,
        );
      }
    } else {
      await this.historyManager.saveMessage(userId, "assistant", content);
    }
    if (payload) {
      return { content, type, payload };
    }
    return { content, type };
  }

  async chat(userId: number, message: string): Promise<AIServiceResult> {
    const llm = this.createLLM();
    const systemPrompt = await this.promptBuilder.buildSystemPrompt(userId);
    const chatHistory = await this.historyManager.loadHistory(userId);
    const lastAssistantMessage =
      await this.historyManager.loadLastAssistantMessage(userId);
    const userMessagePolicy = this.hallucinationGuard.evaluateUserMessage(
      message,
      lastAssistantMessage?.content ?? null,
    );
    const { inferredIntent, requireToolCall, skipSemanticConflictCheck } =
      userMessagePolicy;
    const unsupportedIntentMessage =
      this.buildUnsupportedIntentMessage(inferredIntent);
    this.debugLog("chat.start", {
      userId,
      messagePreview: this.toContentPreview(message),
      inferredIntent,
      historyCount: chatHistory.length,
      hasLastAssistantMessage: !!lastAssistantMessage,
      skipSemanticConflictCheck,
    });

    let lastSignificantResult: ToolResult | null = null;

    if (unsupportedIntentMessage) {
      this.debugLog("chat.rule.shortCircuit", {
        userId,
        reason: "unsupported_update_delete_in_chat",
        inferredIntent,
        contentPreview: this.toContentPreview(unsupportedIntentMessage),
      });
      return this.finishChat({
        userId,
        message,
        content: unsupportedIntentMessage,
        type: "text",
      });
    }

    if (message.includes("今天") && this.promptBuilder.hasTimeSegmentHint(message)) {
      const hinted = this.promptBuilder.inferTimeSegmentFromText(message);
      if (
        !this.promptBuilder.isSegmentAllowedForToday(
          this.promptBuilder.getTodayDate(),
          hinted,
        )
      ) {
        const content = this.promptBuilder.buildSegmentNotAllowedMessage(hinted);
        this.debugLog("chat.rule.shortCircuit", {
          userId,
          reason: "today_segment_passed",
          hintedSegment: hinted,
          contentPreview: this.toContentPreview(content),
        });
        return this.finishChat({
          userId,
          message,
          content,
          type: "question",
        });
      }
    }

    const messages: BaseMessage[] = [
      new SystemMessage(systemPrompt),
      ...chatHistory,
      new HumanMessage(message),
    ];

    for (let index = 0; index < 10; index++) {
      const toolChoice =
        index === 0 && (requireToolCall || skipSemanticConflictCheck)
          ? "required"
          : undefined;
      this.debugLog("llm.invoke.request", {
        round: index + 1,
        toolChoice: toolChoice || "auto",
        messageCount: messages.length,
      });
      // 每次 LLM 调用单独 60s 超时；可重试错误（含超时）再试 1 次。
      const response = await withRetry(
        () => {
          const abort = new AbortController();
          return withTimeout(
            llm.invoke(messages, {
              tools: TOOL_DEFINITIONS,
              tool_choice: toolChoice,
              signal: abort.signal,
            }),
            60000,
            { abort },
          );
        },
        { maxRetries: 1, initialDelayMs: 1000 },
      );
      messages.push(response);

      const toolCalls = response.tool_calls || [];
      this.debugLog("llm.invoke.response", {
        round: index + 1,
        contentPreview: this.toContentPreview(response.content),
        toolCallCount: toolCalls.length,
        toolCalls: this.toToolCallsPreview(
          toolCalls as Array<{ id?: string; name: string; args?: unknown }>,
        ),
      });

      if (toolCalls.length === 0) {
        const rawContent =
          typeof response.content === "string" ? response.content : "";
        const noToolCallPolicy = this.hallucinationGuard.resolveNoToolCallResponse({
          llmContent: rawContent,
          inferredIntent,
          lastSignificantResult,
        });
        const content = noToolCallPolicy.content;
        if (noToolCallPolicy.action !== "return_as_is") {
          this.debugLog("llm.response.hallucination", {
            round: index + 1,
            inferredIntent,
            action: noToolCallPolicy.action,
            rawContentPreview: this.toContentPreview(rawContent),
            correctedContentPreview: this.toContentPreview(content),
            hasConflictContext:
              !!lastSignificantResult?.conflictingTasks &&
              lastSignificantResult.conflictingTasks.length > 0,
          });
        }

        const type =
          lastSignificantResult?.responseType ||
          (lastSignificantResult?.task ? "task_summary" : "text");
        const payload = this.buildPayloadFromToolResult(lastSignificantResult);

        this.debugLog("chat.finish.no_tool_calls", {
          userId,
          type,
          hasTask: !!lastSignificantResult?.task,
          hasConflicts:
            !!lastSignificantResult?.conflictingTasks &&
            lastSignificantResult.conflictingTasks.length > 0,
          contentPreview: this.toContentPreview(content),
        });

        return this.finishChat({
          userId,
          message,
          content,
          type,
          payload,
        });
      }

      for (const toolCall of toolCalls) {
        let toolResult: ToolResult;
        try {
          toolResult = await this.toolExecutor.executeToolCall(
            userId,
            toolCall.name,
            toolCall.args as Record<string, unknown>,
            message,
            { skipSemanticConflictCheck },
          );
        } catch (error) {
          this.debugLog("tool.execute.error", {
            toolName: toolCall.name,
            error: error instanceof Error ? error.message : String(error),
          });
          throw error;
        }
        this.debugLog("tool.execute.result", {
          toolName: toolCall.name,
          status: toolResult.status,
          actionPerformed: toolResult.actionPerformed || null,
          hasTask: !!toolResult.task,
          conflictingTasksCount: toolResult.conflictingTasks?.length || 0,
          responseType: toolResult.responseType || null,
          messagePreview: this.toContentPreview(toolResult.message),
        });

        if (toolResult.task || toolResult.conflictingTasks || toolResult.actionPerformed) {
          lastSignificantResult = toolResult;
        }

        if (
          toolResult.status === "need_confirmation" ||
          toolResult.status === "conflict"
        ) {
          const content = toolResult.message;
          const type = toolResult.responseType || "question";
          this.debugLog("chat.finish.need_user_confirmation", {
            userId,
            status: toolResult.status,
            type,
            conflictingTasksCount: toolResult.conflictingTasks?.length || 0,
            contentPreview: this.toContentPreview(content),
          });
          return this.finishChat({
            userId,
            message,
            content,
            type,
            payload: { conflictingTasks: toolResult.conflictingTasks },
          });
        }

        const toolId = toolCall.id || `tool_${Date.now()}_${Math.random()}`;
        messages.push(
          new ToolMessage({ content: toolResult.message, tool_call_id: toolId }),
        );
        this.debugLog("llm.tool_message.appended", {
          toolName: toolCall.name,
          toolCallId: toolId,
        });
      }
    }

    const fallback = "抱歉，处理超时，请重新尝试。";
    this.debugLog("chat.finish.timeout", {
      userId,
      contentPreview: fallback,
    });
    return this.finishChat({
      userId,
      message,
      content: fallback,
      type: "text",
      persistType: false,
    });
  }
}
