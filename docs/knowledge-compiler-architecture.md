# Knowledge Compiler 架构草案

## 1. 产品定位

Knowledge Compiler 是一个以证据为核心、以审核为发布门槛、以版本化为治理手段的企业知识编译系统。

系统目标不是直接生成“答案”，而是把原始资料整理为可审核、可发布、可追溯的知识词条，并同时服务于：

- 人类阅读
- AI 检索与问答
- 后续扩展的可信信源采集与研究型知识生产

## 2. 已确认的核心规则

### 2.1 内容边界

- `Book` 是一组原始资料经过整理和重写后的知识集合，也是内容命名空间。
- `Entry` 是词条单位，不跨 `Book` 复用。
- `ParagraphBlock` 是词条中的稳定段落对象。
- 段落允许单独演化，用户默认看到每个段落最新的已审核版本。
- 词条标题与段落内容分开审核。

### 2.2 证据规则

- `EvidenceSet` 对应可信文档中的具体片段，而不是抽象来源集合。
- 一个 `EvidenceSet` 必须保留定位信息，例如页码、章节、锚点、时间戳。
- 一个段落版本可绑定一个或多个 `EvidenceSet`。
- 多个段落可共用同一个 `EvidenceSet`。

### 2.3 发布规则

- AI 只能生成候选内容，不能直接改写正式内容。
- 审核通过后，标题修订或段落版本成为当前生效内容。
- 同一段落同一时刻只有一个正式版本。
- 被 reject 的版本不参与展示，但后台仍需保留最小审计记录。

### 2.4 可信文档规则

- 在 MVP 中，原始文档与可信文档基本等价，可信性来自人工审核标记。
- 在扩展场景中，网页、音视频等原始资料需经过单独流程转换为可信文档。
- 外部网页采用“先抓取快照，再人工审核是否可用”的流程。
- 不在 MVP 中自动跟踪网页更新。

## 3. 领域模型

## 3.1 核心实体关系

### Book

知识集合与权限、处理任务的边界。

关键字段：

- `id`
- `name`
- `description`
- `status`
- `created_by`
- `created_at`

### BookNode

书目目录节点，用于解决“目录结构”和“词条本体”分离的问题。

节点类型：

- `group`
- `section`
- `entry_ref`
- `placeholder`

关键字段：

- `id`
- `book_id`
- `parent_id`
- `node_type`
- `title`
- `entry_id` `nullable`
- `order_index`
- `created_at`

说明：

- 同一个 `Entry` 可在同一 `Book` 中出现在多个目录位置。
- 目录是静态编排对象，不承载正文版本语义。

### Entry

词条主体。

关键字段：

- `id`
- `book_id`
- `slug`
- `status`
- `created_at`

说明：

- `title` 不直接固化在 `Entry` 上作为最终展示值，而由标题修订决定当前生效标题。
- 标题在同一父目录节点下应唯一，由程序校验，不做数据库唯一索引。

### EntryTitleRevision

词条标题修订记录。

关键字段：

- `id`
- `entry_id`
- `title`
- `status`
- `created_by`
- `reviewed_by`
- `review_comment`
- `created_at`
- `reviewed_at`

状态建议：

- `draft`
- `pending_review`
- `approved`
- `archived`
- `rejected`

### ParagraphBlock

词条中的稳定段落对象，用于承载段落身份、顺序和历史版本集合。

关键字段：

- `id`
- `entry_id`
- `block_type`
- `order_index`
- `status`
- `created_at`

说明：

- `ParagraphBlock` 表示一个“段落位”。
- 文本内容不直接放在本表中，而是由 `ParagraphVersion` 承载。

### ParagraphVersion

段落版本记录。

关键字段：

- `id`
- `paragraph_block_id`
- `content`
- `status`
- `change_type`
- `created_by`
- `reviewed_by`
- `review_comment`
- `created_at`
- `reviewed_at`

状态建议：

- `draft`
- `pending_review`
- `approved`
- `archived`
- `rejected`

变更类型建议：

- `insert`
- `rewrite`
- `reorder`

说明：

- 每个 `ParagraphBlock` 只有一个当前 `approved` 版本。
- 新版本审核通过后，旧的 `approved` 版本转为 `archived`。

### EvidenceSet

一组用于支持某段落版本的可信文档片段引用。

关键字段：

- `id`
- `name`
- `explanation`
- `confidence`
- `created_at`

说明：

- `EvidenceSet` 是展示与审核层的引用集合。
- 不建议把文档片段直接拍平成 JSON 存在版本表中，后续审核与检索都不方便。

### EvidenceFragmentLink

`EvidenceSet` 与可信文档片段的关联。

关键字段：

- `id`
- `evidence_set_id`
- `trusted_document_fragment_id`
- `order_index`

### ParagraphEvidenceBinding

段落版本与证据集合的关联。

关键字段：

- `id`
- `paragraph_version_id`
- `evidence_set_id`
- `binding_type`

绑定类型建议：

- `inherited`
- `new`
- `mixed`

说明：

- 改写现有段落时可继承旧证据，但必须显式标记为 `inherited`，便于审核聚焦风险。

### SourceAsset

系统接收的原始输入对象。

关键字段：

- `id`
- `book_id`
- `type`
- `origin_uri`
- `file_path`
- `uploaded_by`
- `status`
- `created_at`

### TrustedDocument

经审核可用于知识生产和证据引用的文档对象。

关键字段：

- `id`
- `book_id`
- `source_asset_id`
- `document_type`
- `title`
- `status`
- `is_active`
- `approved_by`
- `approved_at`
- `created_at`

状态建议：

- `draft`
- `pending_review`
- `approved`
- `disabled`

说明：

- MVP 中可通过“从原始文档生成可信文档副本”的方式实现。
- 扩展场景下，网页快照、转写文本、OCR 文本都可归入该实体。

### TrustedDocumentFragment

可信文档中的可引用片段。

关键字段：

- `id`
- `trusted_document_id`
- `fragment_type`
- `content`
- `locator`
- `summary`
- `embedding`
- `created_at`

定位信息示例：

- `page`
- `section_title`
- `dom_path`
- `timestamp_start`
- `timestamp_end`

### AnalysisJob

对上传文档进行拆分、摘要、嵌入、结构化的任务。

关键字段：

- `id`
- `book_id`
- `triggered_by`
- `status`
- `error`
- `created_at`
- `finished_at`

### RewriteJob

把可信文档整理为词条候选变更的任务。

关键字段：

- `id`
- `book_id`
- `triggered_by`
- `scope`
- `status`
- `error`
- `created_at`
- `finished_at`

作用：

- 新增词条建议
- 现有词条标题修订建议
- 现有段落改写建议
- 新段落插入建议

### ReviewTask

审核任务。

关键字段：

- `id`
- `book_id`
- `target_type`
- `target_id`
- `reviewer_id`
- `status`
- `decision`
- `comment`
- `created_at`
- `reviewed_at`

目标类型建议：

- `entry_title_revision`
- `paragraph_version`
- `trusted_document`

## 4. 状态流转

## 4.1 可信文档

`SourceAsset` 上传后，经过人工动作生成 `TrustedDocument`。

状态流：

- `draft` -> `pending_review` -> `approved`
- `approved` -> `disabled`

说明：

- `disabled` 表示不能继续用于新知识生产，但历史引用仍需可追溯。

## 4.2 词条标题

状态流：

- `draft` -> `pending_review`
- `pending_review` -> `approved`
- `pending_review` -> `rejected`
- `approved` -> `archived`

规则：

- 每个 `Entry` 只有一个当前生效标题。
- 新标题通过后，旧标题修订转为 `archived`。

## 4.3 段落版本

状态流：

- `draft` -> `pending_review`
- `pending_review` -> `approved`
- `pending_review` -> `rejected`
- `approved` -> `archived`

规则：

- 同一个 `ParagraphBlock` 只有一个当前 `approved` 版本。
- 新版本通过时，旧版本归档。
- reject 不对外展示，但保留审计记录。

## 4.4 审核任务

状态流：

- `pending`
- `approved`
- `rejected`

说明：

- 审核界面可按词条聚合展示，但后端仍以标题修订和段落版本为独立审核对象。

## 5. 核心流程

## 5.1 文档上传与分析

1. 用户在 `Book` 下上传原始文档，生成 `SourceAsset`
2. 编辑用户执行“生成可信文档”
3. 审核通过后生成 `TrustedDocument`
4. 用户手动触发“文档分析”
5. 系统拆分 `TrustedDocumentFragment`
6. 系统生成摘要、定位信息、embedding

## 5.2 加入知识库

1. 用户手动触发“加入知识库”
2. `RewriteJob` 读取 `Book` 下的可信文档与现有词条
3. Agent 输出候选变更
4. 系统落库为：
   - `Entry` 候选
   - `EntryTitleRevision`
   - `ParagraphBlock`
   - `ParagraphVersion`
   - `EvidenceSet`
5. 系统创建 `ReviewTask`
6. 审核人逐条通过或拒绝

## 5.3 审核与发布

1. 审核界面按 `Entry` 聚合展示候选变更
2. 审核人查看段落内容与引用片段
3. 可分别审批标题修订与段落版本
4. 审批通过的对象成为当前生效内容
5. 历史 approved 内容可按段落查看

## 5.4 冲突处理

当不同文档或同一文档存在冲突信息时：

1. Agent 为同一 `ParagraphBlock` 生成不同候选版本
2. 每个候选版本绑定各自的 `EvidenceSet`
3. 审核人选择一个通过
4. 通过版本成为正式版本，其余候选进入 `rejected` 或保留最小审计记录

## 6. API 边界建议

## 6.1 面向前端的核心接口

### Book

- `GET /books`
- `POST /books`
- `GET /books/:id`
- `PATCH /books/:id`

### Book 目录

- `GET /books/:id/toc`
- `POST /books/:id/toc/nodes`
- `PATCH /books/:id/toc/nodes/:nodeId`
- `DELETE /books/:id/toc/nodes/:nodeId`

### 文档

- `POST /books/:id/source-assets`
- `GET /books/:id/source-assets`
- `POST /source-assets/:id/trusted-documents`
- `POST /trusted-documents/:id/approve`
- `POST /books/:id/analysis-jobs`

### 词条

- `GET /books/:id/entries`
- `POST /books/:id/rewrite-jobs`
- `GET /entries/:id`
- `GET /entries/:id/history`
- `GET /paragraph-blocks/:id/history`

### 审核

- `GET /review-tasks`
- `GET /entries/:id/review`
- `POST /entry-title-revisions/:id/approve`
- `POST /entry-title-revisions/:id/reject`
- `POST /paragraph-versions/:id/approve`
- `POST /paragraph-versions/:id/reject`

### 引用

- `GET /paragraph-versions/:id/evidence`
- `GET /evidence-sets/:id`
- `GET /trusted-document-fragments/:id`

## 6.2 面向 AI 问答 / MCP 的接口

只返回已审核通过内容。

- `search_entries`
- `get_entry`
- `get_entry_paragraphs`
- `get_paragraph_history`
- `get_evidence_set`
- `query_book`

问答侧建议默认仅检索：

- 当前生效标题
- 当前生效段落版本
- 已启用的 `Book`

## 7. 技术栈建议

## 7.1 总体原则

MVP 优先解决“证据化发布闭环”，不是追求最复杂的多模态能力。

因此技术栈应优先满足：

- 稳定的数据建模与事务一致性
- 异步任务调度
- 文件存储与片段索引
- 可控的 AI 调用链路
- 审核界面开发效率

## 7.2 推荐技术栈

### 前端

- `Next.js`
- `TypeScript`
- `React Server Components + Route Handlers`
- `TanStack Query`
- `Zustand` 或 `Jotai` 处理局部编辑状态
- `Tailwind CSS`
- `shadcn/ui` 作为基础组件层

前端模块建议：

- 资料上传与状态页
- Book 目录编辑页
- 词条浏览页
- 词条审核页
- 文档片段与引用查看器

### 后端

- `NestJS`
- `TypeScript`
- `Prisma` 或 `TypeORM`
- `class-validator`
- `BullMQ`

建议优先选 `Prisma`，原因：

- 模型清晰
- 迁移可控
- 对中后台业务开发更快

如果需要复杂 SQL、向量检索和大量手工优化，也可以采用：

- `NestJS + Prisma + 原生 SQL`

### 数据库

- `PostgreSQL`
- `pgvector`

建议把以下能力都放在 PostgreSQL 内完成第一版：

- 业务主数据
- 审核与版本记录
- 目录结构
- embedding 检索

这样可以减少引入额外基础设施的复杂度。

### 缓存与队列

- `Redis`
- `BullMQ`

队列至少拆为：

- `document-analysis`
- `rewrite`
- `snapshot-fetch`

### 文件存储

MVP 可从本地文件系统起步，生产建议：

- `S3 / MinIO`

存储对象包括：

- 原始文档
- 网页快照
- 转换后的可信文档
- 审核截图或派生附件

### AI 编排

推荐分两层：

1. 应用层工作流
   - NestJS 服务负责任务编排、状态跟踪、入库
2. 模型调用层
   - 封装 LLM、embedding、rerank、解析器

模型建议：

- 文本生成：`OpenAI` 可配置
- embedding：统一走一个 provider，避免向量混用
- 后续可扩展本地模型，但不要在 MVP 同时支持太多 provider

### 检索与引用

MVP 建议直接采用：

- PostgreSQL + pgvector
- 应用层自行封装检索逻辑

不建议一开始引入过重的 RAG 编排框架。若需要工具化组装，可有限使用：

- `LlamaIndex` 作为检索与上下文构建层

建议原则：

- 用框架解决通用拼装问题
- 业务对象、审核规则、引用绑定仍由自有领域服务控制

### 认证与权限

MVP：

- Session 或 JWT 任一即可
- 两类角色：
  - `viewer`
  - `editor`

后续扩展：

- 基于 ACL 的接口权限矩阵
- 审核权限、文档准入权限、任务触发权限拆分

## 8. 后端模块拆分建议

NestJS 可按领域拆分模块：

- `book`
- `toc`
- `entry`
- `paragraph`
- `evidence`
- `source-asset`
- `trusted-document`
- `analysis-job`
- `rewrite-job`
- `review`
- `qa`

另加基础设施模块：

- `auth`
- `storage`
- `queue`
- `llm`
- `search`

## 9. 开发流程建议

## 9.1 第一阶段：可信闭环 MVP

目标：

- 上传文本类文档
- 人工标记可信文档
- 分片与 embedding
- 手动触发加入知识库
- 生成段落候选
- 审核通过后发布
- 浏览正式词条

本阶段不做：

- 自动网页更新
- 音视频处理
- 复杂 ACL
- 高级评测体系

## 9.2 第二阶段：可运营化

补齐：

- 段落历史查看
- 标题修订审核
- 目录编辑
- 引用查看器
- 审核日志
- 风险标记

## 9.3 第三阶段：可信信源扩展

新增：

- 网页抓取与快照
- 快照准入审核
- 外部资料转可信文档
- 研究型 Book 构建

## 9.4 第四阶段：多模态与 MCP

新增：

- 图片 OCR 与结构抽取
- 音视频转写
- MCP 接口
- AI 问答能力增强

## 10. 当前最重要的实现决策

以下决策建议在正式开发前直接冻结：

1. `Entry` 不承载目录树，目录使用 `BookNode`
2. `ParagraphBlock` 与 `ParagraphVersion` 分离
3. 标题修订与段落修订分开建模
4. reject 内容不前台展示，但后台保留审计记录
5. `EvidenceSet` 必须关联具体可信文档片段
6. 问答只读取已审核通过内容

## 11. 建议的下一步产出

在本草案基础上，下一步应继续输出三份可直接指导开发的文档：

1. 数据库表结构草案
2. 审核页与词条页的信息架构
3. Rewrite Agent 的输入输出协议
