# corpWiki

[English](./README.md) | [中文](./README.zh-CN.md)

`corpWiki` 是一个面向企业知识治理的 AI-native knowledge compiler。

它不是把文档直接喂给模型、再返回一个答案的传统 RAG 壳子，而是试图把零散资料整理成一套可阅读、可审核、可追溯、可复用的企业知识系统。

一句话解释:

> 这不是一个更会聊天的知识库，而是一套把企业资料整理成知识资产的系统。

## 为什么做这个项目

这个项目最初来自一个很具体的问题: 企业到底该怎么用 AI 做知识库。

我在和业务团队交流时发现，常见 AI 知识库通常有两个问题:

- 它主要是给 AI 用的，不是给人读的
- 原始资料即便能看，也往往零散、跳跃、不成体系

`corpWiki` 想解决的是另一层问题:

- 先把原始资料整理成适合阅读的系统化知识
- 再把这套高质量知识提供给 AI 检索、问答和 Agent 使用
- 同时保留审核、版本和出处追溯能力

## 核心思路

`corpWiki` 的主线不是“让模型直接回答”，而是“先治理知识，再使用知识”。

系统中的资料大致会经过这条链路:

1. 上传原始资料
2. 创建并审核 `trusted document`
3. 对可信文档做解析、标准化、切片和索引
4. 由 AI 生成词条、段落或结构调整的候选稿
5. 人工审核后发布到 Reader
6. 以已发布内容为基础提供搜索、问答和 MCP 工具能力

这里有几个关键原则:

- AI 只能生成候选内容，不能直接发布正式内容
- 每一段正式内容都尽量能追溯到原始证据
- 知识既要能给人连续阅读，也要能给 AI 稳定调用

## 当前能力

- Reader: 按“书 / 词条 / 段落”阅读知识内容
- Admin: 上传资料、创建可信文档、跑分析任务、触发重写、进入审核队列
- Evidence tracing: 段落可展开出处，查看对应文档片段
- Search: 基于向量检索可信文档片段
- QA: 基于已审批知识内容进行问答
- MCP: 将已发布知识库暴露为可调用工具

## 仓库结构

当前仓库按单仓库方式维护，主应用是 `backend` 和 `wikibook`:

```txt
corpWiki/
├── backend/    # NestJS API, job queue, Prisma, search, review, MCP
├── wikibook/   # Next.js reader/admin UI
└── docs/       # 设计文档、文章草稿
```

如果你是第一次看这个项目，建议优先关注:

- [backend](./backend)
- [wikibook](./wikibook)
- [docs/knowledge-compiler-architecture.md](./docs/knowledge-compiler-architecture.md)

## 技术栈

- Frontend: Next.js, React, TypeScript
- Backend: NestJS, Prisma
- Database: PostgreSQL + `pgvector`
- Queue: Redis + BullMQ
- Model integration: OpenAI-compatible generation / embeddings, with fallback paths

## 本地运行

### 1. 启动后端依赖

```bash
cd backend
docker compose up -d
```

这会启动:

- PostgreSQL
- Redis

### 2. 配置后端环境变量

```bash
cd backend
cp .env.example .env
npm install
npm run prisma:generate
npm run db:init
npm run start:dev
```

默认 API 地址:

```txt
http://localhost:3000/api
```

### 3. 启动前端

```bash
cd wikibook
cp .env.example .env
npm install
npm run dev
```

默认地址:

- Reader: `http://localhost:3002`
- Admin: `http://localhost:3002/admin`

## 项目状态

项目仍在持续迭代中。

这意味着两件事:

- 仓库中的实际实现，可能和某篇介绍文章中的阶段性描述并不完全一致
- 某些模块可能已经超出了项目最初“做一个企业知识库”的范围，逐渐向更完整的 knowledge compiler 演进

如果你看到设计、命名或能力边界有些“长出来”的痕迹，这通常不是偶然，而是项目还在快速生长。

## 写作与构建背景

这个项目也是一组“和 AI 一起构建产品”的实践样本。

我会陆续写一些相关内容，记录它从一个具体问题出发，如何一步步变成一个可运行系统。如果你对构建过程感兴趣，可以从这篇文章开始:

- [《我用AI做了个图书馆》](./docs/wo-yong-ai-zuo-le-ge-tu-shu-guan.md)

如果你对我和 AI 的协作过程感兴趣，也欢迎交流。我可以整理并分享 `vibe coding` 过程中较关键的信息片段、思路变化和核心决策。

## 适合谁

这个项目更适合这些场景:

- 知识密集型业务团队
- 有培训和知识沉淀需求的企业
- 对来源、审核和内容可信度比较敏感的团队
- 想给 AI Agent 提供更高质量知识底座的人

## 现在它不是什么

为了避免误解，也可以直接说清楚:

- 它不是一个“上传 PDF 就结束”的轻量工具
- 它不是一个纯聊天型知识助手
- 它不是一个只做向量检索封装的 RAG demo

它更像一套知识编辑、审核、发布和调用的基础设施。

## 后续方向

- 更顺滑的文档入馆和审核流程
- 更稳定的结构规划与改写质量
- 更强的多模态资料处理能力
- 更清晰的 Agent / MCP 接入方式
- 更明确的开源边界和部署体验

## Roadmap

当前项目已经能跑通核心链路，但距离一个更完整的开源产品还有一些关键能力需要补上。

- 用户登录与权限管理
- 原始文档接入 OSS 或 S3 等对象存储
- 原始文档的在线阅读功能
- 更完整的知识库访问控制与分享机制
- 更顺手的原文定位、出处跳转和审校体验
- 更稳定的多模态资料接入流程，包括音频、视频和附件类内容
