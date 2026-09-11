# HomeTask

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-61DAFB?style=flat&logo=react&logoColor=black)
![Hono](https://img.shields.io/badge/Hono-E36002?style=flat&logo=hono&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat&logo=postgresql&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-1C3C3C?style=flat&logo=langchain&logoColor=white)
![OpenAI](https://img.shields.io/badge/OpenAI-412991?style=flat&logo=openai&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?style=flat&logo=cloudflare&logoColor=white)

> Group task manager where you describe tasks in plain language, review them in one shared list, and coordinate work with your group.

[中文文档](./README_CN.md)
- Cloudflare end-to-end deployment guide: [`DEPLOY_CLOUDFLARE.md`](./DEPLOY_CLOUDFLARE.md)

---

<!-- TODO: Replace with a GIF showing: type a sentence → AI creates task → task appears in list (5–10s) -->
<!-- ![Demo GIF](./docs/screenshots/demo.gif) -->

---

## ✨ Highlights

**AI-assisted task capture** — Describe a task in plain language; the assistant creates, lists, or completes it. Editing and deletion stay in the task list so changes are confirmed in one place.

**Group-first task coordination** — Tasks are scoped to groups, not just individuals. Public tasks sync to all members in real time. Groups are joined by a 4-digit invite code — no account linking required.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, Vite, React Router v7, TanStack Query v5 |
| UI | Tailwind CSS v4, shadcn/ui |
| Backend | Hono.js (Node.js) |
| Database | Neon (Serverless PostgreSQL), Drizzle ORM |
| Auth | Better Auth — email/password + Google OAuth |
| AI | OpenAI GPT-4o / DeepSeek (via AIHubMix) |
| AI Orchestration | Tool-calling agent; optional LangGraph multi-agent |

---

## Features

### Group Management
- Create groups with auto-generated invite codes
- Join by 4-digit code — no account linking required
- Role-based permissions: `owner` / `member`

### Task Management
- Personal (private) and group (shared) tasks in a unified feed
- Priority levels, due dates, fuzzy time segments (morning / afternoon / evening / all-day)
- Recurring tasks: daily, weekly, monthly, yearly with custom rules
- Task assignment within a group

### AI Assistant
- Natural language input — create, query, and complete tasks in plain language
- Editing and deletion stay in the task list
- Optional LangGraph multi-agent (`ENABLE_MULTI_AGENT=true`) adds calendar / weather / reminder tools; it is not the default demo path

---

## Architecture

```
┌──────────────────────────────────────────────────┐
│                   Client Layer                    │
│  React Web (Vite)                               │
└──────────────────┬───────────────────────────────┘
                   │ HTTP
┌──────────────────▼───────────────────────────────┐
│             Hono.js API (Node.js)                 │
│                                                   │
│  ┌───────────────────────────────────────────┐    │
│  │  AI Chat (create / query / complete)      │    │
│  │  optional LangGraph Supervisor + agents   │    │
│  └───────────────────────────────────────────┘    │
└──────────────────┬───────────────────────────────┘
                   │
         ┌─────────▼──────────┐
         │  Neon PostgreSQL   │
         └────────────────────┘

```

---

## Getting Started

### Prerequisites
- Node.js 18+, pnpm
- [Neon](https://neon.tech) PostgreSQL database (free tier works)
- OpenAI API key **or** [AIHubMix](https://aihubmix.com) key (supports DeepSeek, recommended for CN users)

### Environment Variables

**`packages/server/.dev.vars`**
```env
DATABASE_URL=postgresql://...
BETTER_AUTH_SECRET=any-random-string
BETTER_AUTH_URL=http://localhost:3000
RESEND_API_KEY=re_...

# Pick one:
OPENAI_API_KEY=sk-...
# or
AIHUBMIX_API_KEY=...
AIHUBMIX_BASE_URL=https://aihubmix.com/v1
AIHUBMIX_MODEL_NAME=deepseek-v3.2   # optional, this is the default

# Optional. Strictly "true" enables LangGraph multi-agent.
ENABLE_MULTI_AGENT=false

```

**`packages/web/.env`**
```env
VITE_API_BASE_URL=http://localhost:3000
```

### Run

```bash
pnpm install
pnpm -C packages/server db-push
pnpm -C packages/server dev    # backend → localhost:3000
pnpm -C packages/web dev       # frontend (new terminal)
```

### Test

```bash
pnpm -C packages/server test
```

---

## Current Scope

The working demo covers text-based task creation, task queries, task completion, and group collaboration. Voice input, mobile, e-ink, and push notifications are outside the current end-to-end workflow.

---

## License

MIT
