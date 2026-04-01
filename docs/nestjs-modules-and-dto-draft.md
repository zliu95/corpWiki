# Knowledge Compiler NestJS 模块与 DTO 草案

## 1. 目标

本文档用于把前面的领域模型、数据库结构进一步下沉为可开发的 NestJS 应用层设计，重点覆盖：

- 模块边界
- 服务职责
- 控制器路由
- 首批 DTO 草案
- 与审核流、任务流的接口衔接方式

原则：

- 按领域拆模块，不按页面拆模块
- 写接口时优先服务主流程，而不是先铺满 CRUD
- AI 任务、审核流程、正式内容读取严格分层

## 2. 推荐目录结构

```txt
src/
  app.module.ts
  main.ts
  common/
    dto/
    filters/
    guards/
    interceptors/
    pipes/
    utils/
  prisma/
    prisma.module.ts
    prisma.service.ts
  auth/
    auth.module.ts
    auth.controller.ts
    auth.service.ts
    dto/
  book/
    book.module.ts
    book.controller.ts
    book.service.ts
    dto/
  toc/
    toc.module.ts
    toc.controller.ts
    toc.service.ts
    dto/
  source-asset/
    source-asset.module.ts
    source-asset.controller.ts
    source-asset.service.ts
    dto/
  trusted-document/
    trusted-document.module.ts
    trusted-document.controller.ts
    trusted-document.service.ts
    dto/
  analysis-job/
    analysis-job.module.ts
    analysis-job.controller.ts
    analysis-job.service.ts
    analysis-job.processor.ts
    dto/
  rewrite-job/
    rewrite-job.module.ts
    rewrite-job.controller.ts
    rewrite-job.service.ts
    rewrite-job.processor.ts
    dto/
  entry/
    entry.module.ts
    entry.controller.ts
    entry.service.ts
    dto/
  paragraph/
    paragraph.module.ts
    paragraph.controller.ts
    paragraph.service.ts
    dto/
  evidence/
    evidence.module.ts
    evidence.controller.ts
    evidence.service.ts
    dto/
  review/
    review.module.ts
    review.controller.ts
    review.service.ts
    dto/
  qa/
    qa.module.ts
    qa.controller.ts
    qa.service.ts
    dto/
  llm/
    llm.module.ts
    llm.service.ts
    providers/
  search/
    search.module.ts
    search.service.ts
  storage/
    storage.module.ts
    storage.service.ts
  queue/
    queue.module.ts
    queue.service.ts
```

## 3. 模块边界

## 3.1 AppModule

负责装配基础模块：

- `PrismaModule`
- `AuthModule`
- `QueueModule`
- `StorageModule`
- `LlmModule`
- `SearchModule`
- 各领域模块

## 3.2 PrismaModule

职责：

- 提供 Prisma Client
- 提供事务封装
- 集中管理数据库连接生命周期

不要放：

- 业务逻辑
- 查询拼装规则

## 3.3 AuthModule

MVP 只需要支持：

- 当前用户识别
- 角色区分：`viewer` / `editor`

职责：

- 登录态解析
- 用户上下文注入
- 角色守卫

## 3.4 BookModule

职责：

- 创建与更新 `Book`
- 查询 book 基本信息
- 管理 book 级状态

不负责：

- 目录树操作
- 词条内容操作

## 3.5 TocModule

职责：

- 管理 `BookNode`
- 返回整本书的目录树
- 支持目录排序与挂接 entry

说明：

- 目录是编排对象，不审核
- 但如果目录动作影响词条归属规则，可在 service 层增加校验

## 3.6 SourceAssetModule

职责：

- 上传原始文档
- 查询文档列表
- 记录文件元信息

不负责：

- 文档分析
- 可信文档审批

## 3.7 TrustedDocumentModule

职责：

- 从 `SourceAsset` 生成 `TrustedDocument`
- 审核可信文档
- 查询可信文档及片段

说明：

- MVP 中可信文档本质上是人工确认可用于引用和知识生产的文档副本

## 3.8 AnalysisJobModule

职责：

- 创建文档分析任务
- 调度队列
- 拆分 `TrustedDocumentFragment`
- 生成摘要、locator、embedding

包含：

- controller：接收触发请求、查询任务状态
- service：建任务、落库、协调 processor
- processor：BullMQ 消费者

## 3.9 RewriteJobModule

职责：

- 创建“加入知识库”任务
- 读取 book 下可信文档和现有词条
- 调用 agent/LLM 生成候选变更
- 创建候选标题修订、段落版本、证据绑定、审核任务

说明：

- 核心业务逻辑会比较重，建议把 agent 输出解析放到本模块 service 层

## 3.10 EntryModule

职责：

- 查询词条详情
- 查询词条历史
- 查询当前生效标题和段落

不负责：

- 审核动作
- 文档处理

## 3.11 ParagraphModule

职责：

- 查询段落历史
- 查询段落当前版本
- 处理段落级只读接口

说明：

- 如果后期段落操作很多，也可以和 `EntryModule` 合并

## 3.12 EvidenceModule

职责：

- 查询 `EvidenceSet`
- 查询可信文档片段
- 提供审核页证据面板数据

## 3.13 ReviewModule

职责：

- 查询审核任务
- 审批标题修订
- 审批段落版本
- 审批可信文档
- 负责“批准后切换 current 指针”的事务逻辑

这是核心治理模块。

## 3.14 QaModule

职责：

- 只基于已审核通过内容进行搜索和问答
- 调用 `SearchModule` 和 `EntryModule`
- 返回知识库答案与出处链接

MVP 中应避免直接检索原始文档。

## 3.15 SearchModule

职责：

- 封装向量检索
- 封装全文检索
- 封装可信文档片段召回

说明：

- 只提供检索能力，不处理业务审核规则

## 3.16 LlmModule

职责：

- 统一封装模型提供方
- 文本生成
- embedding 生成
- 结构化输出解析

建议：

- 业务模块不要直接写 OpenAI SDK 调用，统一走 `LlmService`

## 3.17 StorageModule

职责：

- 上传文件
- 下载文件
- 生成存储路径
- 后续接 S3 / MinIO

## 3.18 QueueModule

职责：

- 注册 BullMQ queue
- 统一任务名
- 统一重试和死信策略

建议至少注册：

- `document-analysis`
- `rewrite`
- `snapshot-fetch`

## 4. 主流程对应的接口设计

## 4.1 文档上传流程

### 1. 上传原始文档

`POST /books/:bookId/source-assets`

职责：

- 接收文件
- 写对象存储
- 创建 `source_assets`

### 2. 生成可信文档

`POST /source-assets/:sourceAssetId/trusted-documents`

职责：

- 基于原始文档生成 `trusted_documents`
- 初始状态为 `draft` 或 `pending_review`

### 3. 审核可信文档

`POST /trusted-documents/:trustedDocumentId/approve`
`POST /trusted-documents/:trustedDocumentId/reject`

职责：

- 控制文档能否进入后续分析与引用链路

### 4. 触发文档分析

`POST /books/:bookId/analysis-jobs`

职责：

- 将 book 下指定可信文档送入分析队列

## 4.2 加入知识库流程

### 1. 创建重写任务

`POST /books/:bookId/rewrite-jobs`

职责：

- 选择本次处理的文档范围
- 生成候选词条、标题修订、段落版本

### 2. 查询任务状态

`GET /rewrite-jobs/:rewriteJobId`

### 3. 获取待审核聚合视图

`GET /entries/:entryId/review`

职责：

- 返回该词条下所有待审标题和待审段落版本

## 4.3 审核发布流程

### 标题审批

`POST /entry-title-revisions/:id/approve`
`POST /entry-title-revisions/:id/reject`

### 段落审批

`POST /paragraph-versions/:id/approve`
`POST /paragraph-versions/:id/reject`

### 可信文档审批

`POST /trusted-documents/:id/approve`
`POST /trusted-documents/:id/reject`

## 4.4 浏览与问答

### 词条列表

`GET /books/:bookId/entries`

### 词条详情

`GET /entries/:entryId`

### 词条历史

`GET /entries/:entryId/history`

### 段落历史

`GET /paragraph-blocks/:paragraphBlockId/history`

### 引用查看

`GET /paragraph-versions/:paragraphVersionId/evidence`

### AI 问答

`POST /books/:bookId/qa`

## 5. DTO 设计原则

统一建议：

- 输入 DTO 只描述请求体，不混入 path param
- 输出 DTO 分为：
  - 轻量列表 DTO
  - 详情 DTO
  - 聚合视图 DTO
- 时间字段统一 ISO string
- status 字段直接暴露字符串枚举值

## 6. 通用 DTO

## 6.1 分页 DTO

```ts
export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;
}
```

## 6.2 ID 响应 DTO

```ts
export class IdResponseDto {
  id: string;
}
```

## 6.3 排序 DTO

```ts
export class ReorderItemDto {
  @IsUUID()
  id: string;

  @Type(() => Number)
  @IsInt()
  orderIndex: number;
}
```

## 7. Book 模块 DTO

## 7.1 CreateBookDto

```ts
export class CreateBookDto {
  @IsString()
  @Length(1, 255)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;
}
```

## 7.2 UpdateBookDto

```ts
export class UpdateBookDto {
  @IsOptional()
  @IsString()
  @Length(1, 255)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;
}
```

## 7.3 BookListItemDto

```ts
export class BookListItemDto {
  id: string;
  name: string;
  description?: string | null;
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}
```

## 8. Toc 模块 DTO

## 8.1 CreateBookNodeDto

```ts
export class CreateBookNodeDto {
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @IsEnum(['group', 'section', 'entry_ref', 'placeholder'])
  nodeType: 'group' | 'section' | 'entry_ref' | 'placeholder';

  @IsString()
  @Length(1, 255)
  title: string;

  @IsOptional()
  @IsUUID()
  entryId?: string;

  @Type(() => Number)
  @IsInt()
  orderIndex: number;
}
```

说明：

- 若 `nodeType = 'entry_ref'`，service 层必须校验 `entryId` 必填

## 8.2 UpdateBookNodeDto

```ts
export class UpdateBookNodeDto {
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  title?: string;

  @IsOptional()
  @IsUUID()
  entryId?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  orderIndex?: number;

  @IsOptional()
  @IsBoolean()
  isVisible?: boolean;
}
```

## 8.3 TocNodeDto

```ts
export class TocNodeDto {
  id: string;
  parentId?: string | null;
  nodeType: 'group' | 'section' | 'entry_ref' | 'placeholder';
  title: string;
  entryId?: string | null;
  orderIndex: number;
  isVisible: boolean;
  children: TocNodeDto[];
}
```

## 9. SourceAsset 模块 DTO

## 9.1 CreateSourceAssetDto

如果走 `multipart/form-data`，DTO 只保留元信息字段。

```ts
export class CreateSourceAssetDto {
  @IsOptional()
  @IsString()
  originUri?: string;
}
```

## 9.2 SourceAssetListItemDto

```ts
export class SourceAssetListItemDto {
  id: string;
  assetType: string;
  originalFilename?: string | null;
  mimeType?: string | null;
  status: string;
  createdAt: string;
}
```

## 10. TrustedDocument 模块 DTO

## 10.1 CreateTrustedDocumentDto

```ts
export class CreateTrustedDocumentDto {
  @IsString()
  @Length(1, 255)
  title: string;

  @IsOptional()
  @IsEnum(['pdf', 'doc', 'docx', 'txt', 'web_snapshot', 'ocr_text', 'transcript'])
  documentType?: string;
}
```

## 10.2 ReviewTrustedDocumentDto

```ts
export class ReviewTrustedDocumentDto {
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  comment?: string;
}
```

## 10.3 TrustedDocumentDto

```ts
export class TrustedDocumentDto {
  id: string;
  title: string;
  documentType: string;
  status: string;
  isActive: boolean;
  approvedAt?: string | null;
  createdAt: string;
}
```

## 11. AnalysisJob 模块 DTO

## 11.1 CreateAnalysisJobDto

```ts
export class CreateAnalysisJobDto {
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  trustedDocumentIds?: string[];
}
```

说明：

- 为空时可默认分析当前 book 下所有 approved 且 active 的可信文档

## 11.2 JobStatusDto

```ts
export class JobStatusDto {
  id: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  error?: string | null;
  createdAt: string;
  startedAt?: string | null;
  finishedAt?: string | null;
}
```

## 12. RewriteJob 模块 DTO

## 12.1 CreateRewriteJobDto

```ts
export class CreateRewriteJobDto {
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  trustedDocumentIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  entryIds?: string[];

  @IsOptional()
  @IsBoolean()
  includeNewEntries?: boolean = true;
}
```

说明：

- `trustedDocumentIds` 表示本次增量重写的输入范围
- `entryIds` 表示限定受影响的词条范围

## 12.2 RewriteJobDto

```ts
export class RewriteJobDto extends JobStatusDto {
  scope?: Record<string, unknown> | null;
}
```

## 13. Entry 模块 DTO

## 13.1 EntryListItemDto

```ts
export class EntryListItemDto {
  id: string;
  title: string;
  status: string;
  paragraphCount: number;
  updatedAt: string;
}
```

## 13.2 EntryDetailDto

```ts
export class EntryDetailDto {
  id: string;
  bookId: string;
  title: string;
  status: string;
  paragraphs: EntryParagraphDto[];
  createdAt: string;
  updatedAt: string;
}
```

## 13.3 EntryParagraphDto

```ts
export class EntryParagraphDto {
  blockId: string;
  versionId: string;
  orderIndex: number;
  blockType: string;
  content: string;
  evidenceSetIds: string[];
  updatedAt: string;
}
```

## 13.4 EntryHistoryDto

```ts
export class EntryHistoryDto {
  entryId: string;
  titleHistory: EntryTitleHistoryItemDto[];
  paragraphHistories: ParagraphHistorySummaryDto[];
}
```

## 14. Paragraph 模块 DTO

## 14.1 ParagraphHistorySummaryDto

```ts
export class ParagraphHistorySummaryDto {
  blockId: string;
  latestApprovedVersionId?: string | null;
  versions: ParagraphVersionSummaryDto[];
}
```

## 14.2 ParagraphVersionSummaryDto

```ts
export class ParagraphVersionSummaryDto {
  id: string;
  status: string;
  changeType: string;
  createdAt: string;
  reviewedAt?: string | null;
}
```

## 15. Evidence 模块 DTO

## 15.1 EvidenceSetDto

```ts
export class EvidenceSetDto {
  id: string;
  name?: string | null;
  explanation?: string | null;
  confidence?: string | null;
  fragments: EvidenceFragmentDto[];
}
```

## 15.2 EvidenceFragmentDto

```ts
export class EvidenceFragmentDto {
  fragmentId: string;
  trustedDocumentId: string;
  trustedDocumentTitle: string;
  content: string;
  locator: Record<string, unknown>;
}
```

## 16. Review 模块 DTO

## 16.1 ReviewTaskListItemDto

```ts
export class ReviewTaskListItemDto {
  id: string;
  targetType: 'entry_title_revision' | 'paragraph_version' | 'trusted_document';
  targetId: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}
```

## 16.2 ReviewDecisionDto

```ts
export class ReviewDecisionDto {
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  comment?: string;
}
```

## 16.3 EntryReviewDto

用于审核页聚合展示。

```ts
export class EntryReviewDto {
  entryId: string;
  currentTitle: string;
  pendingTitleRevisions: EntryTitleHistoryItemDto[];
  currentParagraphs: ReviewParagraphCurrentDto[];
  pendingParagraphVersions: ReviewParagraphCandidateDto[];
}
```

## 16.4 EntryTitleHistoryItemDto

```ts
export class EntryTitleHistoryItemDto {
  id: string;
  title: string;
  status: string;
  createdAt: string;
  reviewedAt?: string | null;
}
```

## 16.5 ReviewParagraphCurrentDto

```ts
export class ReviewParagraphCurrentDto {
  blockId: string;
  currentVersionId?: string | null;
  orderIndex: number;
  content?: string | null;
}
```

## 16.6 ReviewParagraphCandidateDto

```ts
export class ReviewParagraphCandidateDto {
  versionId: string;
  blockId: string;
  changeType: string;
  content: string;
  inheritedEvidenceSetIds: string[];
  newEvidenceSetIds: string[];
  createdAt: string;
}
```

## 17. Qa 模块 DTO

## 17.1 AskQuestionDto

```ts
export class AskQuestionDto {
  @IsString()
  @Length(1, 5000)
  question: string;
}
```

## 17.2 QaAnswerDto

```ts
export class QaAnswerDto {
  answer: string;
  entryIds: string[];
  paragraphVersionIds: string[];
  evidenceSetIds: string[];
}
```

## 18. 服务层关键事务

以下逻辑建议都放在 service 层事务中处理，而不是 controller：

### 18.1 approveEntryTitleRevision

步骤：

1. 校验 revision 当前状态为 `pending_review`
2. 找到同一 entry 当前 approved 标题
3. 将旧标题改为 `archived`
4. 将新标题改为 `approved`
5. 更新 `entries.latest_approved_title_revision_id`
6. 创建 `audit_log`
7. 更新对应 `review_task`

### 18.2 approveParagraphVersion

步骤：

1. 校验 paragraph version 当前状态为 `pending_review`
2. 锁定 `paragraph_block`
3. 找到当前 approved 版本
4. 将旧版本改为 `archived`
5. 将新版本改为 `approved`
6. 更新 `paragraph_blocks.latest_approved_version_id`
7. 创建 `audit_log`
8. 更新 `review_task`

### 18.3 approveTrustedDocument

步骤：

1. 校验可信文档状态
2. 更新为 `approved`
3. 设置 `is_active = true`
4. 更新审核任务
5. 创建审计日志

## 19. RewriteJob 输出协议建议

为了让 `RewriteJobModule` 更稳，建议让 LLM/Agent 输出固定结构 JSON，然后 service 层再入库：

```json
{
  "entries": [
    {
      "entry_id": "optional-existing-entry-id",
      "title_revision": {
        "title": "string"
      },
      "paragraph_changes": [
        {
          "paragraph_block_id": "optional-existing-block-id",
          "change_type": "insert | rewrite",
          "order_index": 10,
          "content": "string",
          "evidence_sets": [
            {
              "name": "string",
              "explanation": "string",
              "binding_type": "inherited | new | mixed",
              "fragment_ids": ["fragment-id-1", "fragment-id-2"]
            }
          ]
        }
      ]
    }
  ]
}
```

这样可以避免：

- 直接让 agent 输出数据库结构
- 让 controller 处理过多解析逻辑
- 审核对象生成规则分散

## 20. 当前最值得先做的实现顺序

如果你马上开始搭 NestJS，我建议按这个顺序写：

1. `PrismaModule`
2. `AuthModule`
3. `BookModule`
4. `SourceAssetModule`
5. `TrustedDocumentModule`
6. `AnalysisJobModule`
7. `EntryModule`
8. `ReviewModule`
9. `RewriteJobModule`
10. `EvidenceModule`
11. `QaModule`

原因：

- 先打通“文档进入系统”的链路
- 再打通“审核发布”的链路
- 最后再补“AI 生成候选”的链路

## 21. 下一步建议

基于这份文档，接下来最适合继续输出的内容有两个：

1. NestJS 项目脚手架与模块文件骨架
2. OpenAPI 风格的接口规范草案
