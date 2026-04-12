# corpWiki

[English](./README.md) | [中文](./README.zh-CN.md)

`corpWiki` is an AI-native knowledge compiler for enterprise knowledge governance.

It is not a thin RAG wrapper that feeds documents into a model and returns answers. It is an attempt to turn scattered materials into a knowledge system that is readable, reviewable, traceable, and reusable.

One-line description:

> This is not a more talkative knowledge base. It is a system for turning company materials into knowledge assets.

## Why This Project Exists

This project started from a practical question: how should a company actually use AI to build a knowledge base?

In conversations with business teams, I kept seeing two recurring problems with common AI knowledge-base products:

- They are mainly built for AI, not for human reading
- Even when the source materials are accessible, they are often fragmented, jumpy, and unsystematic

`corpWiki` tries to solve a different layer of the problem:

- First, turn raw materials into structured knowledge that people can actually read
- Then use that higher-quality knowledge as the foundation for AI retrieval, question answering, and agents
- Preserve review flows, versioning, and evidence tracing along the way

## Core Idea

The main thread of `corpWiki` is not "let the model answer directly", but "govern knowledge first, then use knowledge".

Materials in the system roughly go through this pipeline:

1. Upload raw materials
2. Create and review a `trusted document`
3. Parse, normalize, chunk, and index approved source materials
4. Let AI generate draft entries, paragraphs, or structure adjustments
5. Publish content to the Reader only after human review
6. Expose search, QA, and MCP capabilities on top of published content

Key principles:

- AI can generate candidates, but it cannot publish official content directly
- Every published paragraph should be traceable to source evidence whenever possible
- Knowledge should be readable for humans and stable enough for AI consumption

## Current Capabilities

- Reader: read knowledge content as books, entries, and paragraphs
- Admin: upload materials, create trusted documents, run analysis jobs, trigger rewrites, and review pending items
- Evidence tracing: expand a paragraph and inspect its supporting fragments
- Search: semantic retrieval over trusted document fragments
- QA: question answering over approved knowledge content
- MCP: expose published knowledge bases as callable tools

## Repository Layout

The project is currently maintained as a single repository. The main applications are `backend` and `wikibook`:

```txt
corpWiki/
├── backend/    # NestJS API, job queue, Prisma, search, review, MCP
├── wikibook/   # Next.js reader/admin UI
└── docs/       # design notes and article drafts
```

If you are exploring the project for the first time, start here:

- [backend](./backend)
- [wikibook](./wikibook)
- [docs/knowledge-compiler-architecture.md](./docs/knowledge-compiler-architecture.md)

## Tech Stack

- Frontend: Next.js, React, TypeScript
- Backend: NestJS, Prisma
- Database: PostgreSQL + `pgvector`
- Queue: Redis + BullMQ
- Model integration: OpenAI-compatible generation and embeddings, with fallback paths

## Local Development

### 1. Start backend dependencies

```bash
cd backend
docker compose up -d
```

This starts:

- PostgreSQL
- Redis

### 2. Configure backend environment variables

```bash
cd backend
cp .env.example .env
npm install
npm run prisma:generate
npm run db:init
npm run start:dev
```

Default API endpoint:

```txt
http://localhost:3000/api
```

### 3. Start the frontend

```bash
cd wikibook
cp .env.example .env
npm install
npm run dev
```

Default URLs:

- Reader: `http://localhost:3002`
- Admin: `http://localhost:3002/admin`

## Project Status

The project is still evolving quickly.

That means two things:

- The implementation in the repository may not exactly match a snapshot described in an article
- Some modules have already grown beyond the project's original scope of "building an enterprise knowledge base" and are moving toward a fuller knowledge-compiler architecture

If you notice some boundaries, names, or modules that feel like they have "grown out" of the initial plan, that is usually intentional. The project is still expanding.

## Writing and Build Context

This project is also part of a broader experiment in building products together with AI.

I plan to keep writing about how it grew from a specific question into a working system. If you want the narrative background, start here:

- [I Built a Library with AI](./docs/wo-yong-ai-zuo-le-ge-tu-shu-guan.md)

If you are interested in the collaboration process between me and AI, feel free to reach out. I can share selected `vibe coding` fragments, major decision points, and the main evolution of the build process.

## Who This Is For

This project is a better fit for:

- knowledge-intensive teams
- companies that care about onboarding and knowledge retention
- teams that are sensitive to source quality, review, and content trustworthiness
- people who want to provide better knowledge foundations for AI agents

## What It Is Not

To avoid confusion:

- It is not a lightweight "upload a PDF and you're done" tool
- It is not a chat-first knowledge assistant
- It is not a simple RAG demo with vector search on top

It is closer to infrastructure for editing, reviewing, publishing, and serving knowledge.

## Near-Term Direction

- smoother ingestion and review workflows
- better structure planning and rewrite quality
- stronger multimodal material handling
- clearer Agent / MCP integration
- cleaner open-source boundaries and deployment experience

## Roadmap

The core pipeline already works, but several important capabilities still need to be built before this becomes a more complete open-source product.

- user login and permission management
- OSS or S3 integration for source-document storage
- online reading for source documents
- fuller access control and sharing mechanisms for knowledge bases
- better source-location jumps, evidence navigation, and review ergonomics
- more stable multimodal ingestion flows, including audio, video, and attachment-heavy content
