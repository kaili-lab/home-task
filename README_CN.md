# HomeTask

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-61DAFB?style=flat&logo=react&logoColor=black)
![Hono](https://img.shields.io/badge/Hono-E36002?style=flat&logo=hono&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat&logo=postgresql&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-1C3C3C?style=flat&logo=langchain&logoColor=white)
![OpenAI](https://img.shields.io/badge/OpenAI-412991?style=flat&logo=openai&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?style=flat&logo=cloudflare&logoColor=white)

> 以群组为核心的任务管理器——用自然语言创建、查询和完成任务，并与群组成员协作管理待办事项。

[English](./README.md)
- Cloudflare 全自动部署文档：[`DEPLOY_CLOUDFLARE.md`](./DEPLOY_CLOUDFLARE.md)

---

<!-- TODO: 替换为 GIF，内容：输入一句话 → AI 创建任务 → 任务出现在列表（5-10 秒） -->
<!-- ![演示 GIF](./docs/screenshots/demo.gif) -->

---

## ✨ 亮点

**自然语言创建任务** — 用中文描述待办，AI 负责创建、查询和完成。编辑与删除在任务列表中操作。

**群组优先的任务协作** — 任务以群组为单位组织，不只是个人 todo。公开任务实时同步给所有成员，用 4 位邀请码加入群组，无需账号关联。

**清晰的能力边界** — 当前演示聚焦文字任务处理和群组协作；语音、移动端、墨水屏和推送不在端到端流程中。

---

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React 19、Vite、React Router v7、TanStack Query v5 |
| UI | Tailwind CSS v4、shadcn/ui |
| 后端 | Hono.js（Node.js）|
| 数据库 | Neon（Serverless PostgreSQL）、Drizzle ORM |
| 认证 | Better Auth —— 邮箱密码 + Google OAuth |
| AI | OpenAI GPT-4o / DeepSeek（经由 AIHubMix） |
| AI 编排 | 工具调用 Agent；可选 LangGraph 多 Agent |

---

## 功能

### 群组管理
- 创建群组，自动生成唯一邀请码
- 凭 4 位邀请码加入，无需账号关联
- 角色权限：`群主` / `成员`

### 任务管理
- 个人（私有）与群组（共享）任务合并展示
- 优先级、截止时间、模糊时间段（上午 / 下午 / 晚上 / 全天）
- 重复任务：按天、周、月、年自定义规则
- 群组内任务分配

### AI 助手
- 自然语言输入，用中文创建、查询和完成任务
- 编辑和删除在任务列表中操作
- 可选 LangGraph 多 Agent（`ENABLE_MULTI_AGENT=true`）会接入日历 / 天气 / 提醒工具，不在默认演示范围内

---

## 架构

```
┌──────────────────────────────────────────────────┐
│                    客户端                         │
│  React Web（Vite）                              │
└──────────────────┬───────────────────────────────┘
                   │ HTTP
┌──────────────────▼───────────────────────────────┐
│             Hono.js API（Node.js）                │
│                                                   │
│  ┌───────────────────────────────────────────┐    │
│  │  AI 对话（创建 / 查询 / 完成）              │    │
│  │  可选 LangGraph Supervisor + 专责 Agent    │    │
│  └───────────────────────────────────────────┘    │
└──────────────────┬───────────────────────────────┘
                   │
         ┌─────────▼──────────┐
         │  Neon PostgreSQL   │
         └────────────────────┘

```

---

## 本地运行

### 前置条件
- Node.js 18+、pnpm
- [Neon](https://neon.tech) PostgreSQL 数据库（免费套餐够用）
- OpenAI API Key **或** [AIHubMix](https://aihubmix.com) Key（支持 DeepSeek，国内推荐）

### 环境变量

**`packages/server/.dev.vars`**
```env
DATABASE_URL=postgresql://...
BETTER_AUTH_SECRET=随机字符串
BETTER_AUTH_URL=http://localhost:3000
RESEND_API_KEY=re_...

# 二选一：
OPENAI_API_KEY=sk-...
# 或
AIHUBMIX_API_KEY=...
AIHUBMIX_BASE_URL=https://aihubmix.com/v1
AIHUBMIX_MODEL_NAME=deepseek-v3.2   # 可选，默认值

# 可选。仅当严格等于 true 时启用 LangGraph 多 Agent。
ENABLE_MULTI_AGENT=false

```

**`packages/web/.env`**
```env
VITE_API_BASE_URL=http://localhost:3000
```

`ENABLE_MULTI_AGENT` 语义：

- `true`：`POST /api/ai/chat` 走 LangGraph 多 Agent（`MultiAgentService`）
- `false`、未配置、空字符串、其他值：默认走单 Agent（`AIService`）

### 启动

```bash
pnpm install
pnpm -C packages/server db-push
pnpm -C packages/server dev    # 后端 → localhost:3000
pnpm -C packages/web dev       # 前端（新终端）
```

### 测试

```bash
pnpm -C packages/server test
```

---

## 当前边界

当前演示聚焦文字创建、查询和完成任务，以及群组协作。编辑和删除任务请在任务列表中操作；语音输入、移动端、墨水屏和推送尚未接入完整用户流程。

---

## License

MIT
