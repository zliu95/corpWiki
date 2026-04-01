# Knowledge Compiler 标准化输入层设计

## 1. 设计目标

该设计面向 `TrustedDocument -> Entry Rewrite` 这一阶段。

目标不是用 AI 改写原文，而是把已经可信的文档抽取结果进一步标准化为一套：

- Agent 可直接阅读
- 格式统一
- 可保留原始定位信息
- 支持多模态 sidecar 附件
- 不依赖额外文档解析 MCP / skills

核心原则：

1. `TrustedDocument` 必须是抽取/转换结果，不是 AI 理解后的重写结果。
2. Rewrite 阶段只消费标准化输入包，不再直接处理原始 PDF / DOC / 视频。
3. `markdown` 是主文本层，不是唯一格式。
4. 表格、时间轴、关键帧等作为 sidecar 结构附件保留。

## 2. 核心结论

推荐把每个可信文档组织成一份 `Normalized Source Package`：

- `normalized_markdown`
- `fragment_index`
- `locator_map`
- `artifacts`

其中：

- `markdown` 负责给 agent 阅读
- `fragment_index` 负责检索和 chunk
- `locator_map` 负责追溯
- `artifacts` 负责承载 csv / json / image / frame 等非 md 内容

这意味着 rewrite agent 的输入不再是原始文档，而是标准化后的文档包。

## 3. 标准化文档模型

### 3.1 核心对象

#### SourceAsset

原始文件对象，只负责保存最初上传或抓取的媒体。

#### TrustedDocument

可信文档对象，代表对原始资料的抽取、转换和审核通过后的稳定版本。

它应包含：

- 原始来源引用
- 可信状态
- 标准化主文本
- 定位映射
- 附件索引

#### Normalized Source Package

不是必须单独建实体，但逻辑上应明确存在。

可理解为 `TrustedDocument` 的标准化内容包：

```ts
type NormalizedSourcePackage = {
  primaryFormat: 'markdown' | 'transcript_markdown';
  primaryContent: string;
  fragmentIndex: Array<{
    fragmentId: string;
    headingPath?: string[];
    orderIndex: number;
    locatorRef: string;
    artifactRefs?: string[];
  }>;
  locatorMap: Record<string, {
    page?: number;
    section?: string;
    timestamp?: number;
    domPath?: string;
    frameId?: string;
  }>;
  artifacts: Array<{
    id: string;
    type: 'csv' | 'json' | 'image' | 'frame' | 'table';
    uri: string;
    mimeType?: string;
    description?: string;
  }>;
};
```

## 4. 不同载体的标准化策略

### 4.1 文本文档

适用：

- PDF
- DOC / DOCX
- TXT
- Web 页面

输出：

- `normalized_markdown`
- 段落 fragment
- heading path
- page / anchor / dom locator

要求：

- 尽量保留标题层级
- 列表、引用、代码块转为 markdown 结构
- 原始定位信息不得丢失

### 4.2 音频 / 视频

输出：

- 主体：`transcript_markdown`
- 时间轴：`timeline.json`
- 视频关键帧：`frames/*.png`
- md 中以引用形式关联关键帧

要求：

- transcript 负责 agent 可读性
- timeline 负责精确定位
- 关键帧负责视觉证据回溯

### 4.3 表格

输出：

- `csv` 作为主结构格式
- 可选 `table_summary.md`
- 可选 `table.json`

要求：

- 不强制转 markdown 表格
- Rewrite 时允许 agent 同时读取摘要和 csv

### 4.4 图片 / 流程图 / 截图

输出：

- OCR 文本
- 简短结构描述写入 markdown
- 原图或裁剪图作为 artifact
- 可选结构化 JSON

## 5. Rewrite 输入视图

Rewrite 阶段建议显式使用 `RewriteSourceView` 概念。

它不一定需要单独建表，但在服务层应明确：

```ts
type RewriteSourceView = {
  trustedDocumentId: string;
  title: string;
  markdown: string;
  fragments: Array<{
    id: string;
    content: string;
    summary?: string;
    locator: Record<string, unknown>;
    artifactRefs?: string[];
  }>;
  artifacts: Array<{
    id: string;
    type: string;
    uri: string;
  }>;
};
```

Rewrite agent 只读取该视图，不再直接面向原始文件格式。

## 6. 业务流程

```mermaid
flowchart TD
  A["SourceAsset 上传/抓取"] --> B["内容抽取与格式转换"]
  B --> C["TrustedDocument 生成"]
  C --> D["TrustedDocument 审核"]
  D --> E["标准化输入包生成"]
  E --> F["Book 选择 TrustedDocument"]
  F --> G["Rewrite Agent 读取 TrustedDocument + Existing Entries"]
  G --> H["生成新 Entry 或更新现有 Entry"]
  H --> I["段落级审核与发布"]
```

## 7. Book 与 TrustedDocument 的关系

这里建议从“文档属于 Book”切换到“Book 选择文档”。

更合理的目标模型：

- `TrustedDocument` 是系统级可信文档池
- `Book` 是一个知识编纂任务容器
- `Book` 通过关系表选择多个 `TrustedDocument`

也就是：

```ts
Book --< BookTrustedDocument >-- TrustedDocument
```

这样才符合：

1. 文档先入系统
2. 再由某个 Book 选择它们
3. 不同 Book 可以基于同一批可信文档做不同编纂

## 8. Prisma / 实体层调整建议

### 8.1 保留现有实体

- `SourceAsset`
- `TrustedDocument`
- `TrustedDocumentFragment`
- `Entry`
- `ParagraphBlock`
- `ParagraphVersion`
- `EvidenceSet`

### 8.2 推荐新增字段

#### TrustedDocument

建议新增：

```ts
normalizedFormat        String?   // markdown / transcript_markdown
normalizedContent       String?
normalizedArtifactsJson Json?
normalizationVersion    String?
```

#### TrustedDocumentFragment

建议增强：

```ts
headingPath Json?
locatorRef  String?
artifactRefs Json?
```

### 8.3 推荐新增关系表

#### BookTrustedDocument

```ts
{
  id,
  book_id,
  trusted_document_id,
  order_index,
  selected_by,
  created_at
}
```

作用：

- 让 Book 从系统文档池中选择 trusted documents
- 支持后续文档级 rewrite 追踪

### 8.4 推荐新增可选实体

#### TrustedDocumentArtifact

```ts
{
  id,
  trusted_document_id,
  artifact_type, // csv/json/image/frame
  uri,
  mime_type,
  metadata,
  created_at
}
```

作用：

- 承载 csv / frame / image / json 等 sidecar 内容

## 9. Rewrite 阶段的标准动作

当 agent 更新一个 entry 时，应执行：

1. 读取当前 `Entry`
2. 读取当前 `ParagraphBlock[]`
3. 读取当前 paragraph 对应证据
4. 读取当前被选中的 `TrustedDocument` 标准化输入
5. 判断：
   - 新增 `ParagraphBlock`
   - 改写现有 `ParagraphBlock`
   - 保持不变

这意味着 `rewrite` 的输入天然应是：

```ts
{
  selectedTrustedDocuments: RewriteSourceView[],
  currentEntry: {
    title,
    content,
    paragraphBlocks: [...]
  }
}
```

## 10. 对 Admin 交互的影响

Admin / Books 页应采用下面的顺序：

1. 选择 Book
2. 显示该 Book 当前选择的 `TrustedDocument`
3. 可从系统中已有的 `TrustedDocument` 池中选择文档加入 Book
4. 对某个 TrustedDocument 单独触发 rewrite
5. 再查看其影响到的 entries

上传原始文件的入口不应位于 Book 页面，而应位于 Documents 页面。

## 11. 结论

推荐采用：

- `markdown` 作为主标准文本层
- `csv/json/image/frame` 作为 sidecar 结构层
- `Book` 从系统可信文档池中选择 `TrustedDocument`
- Rewrite 只读取标准化输入包，不再直接面向原始文件格式

这套设计能够同时满足：

1. Agent 可读性
2. 多格式兼容
3. 证据追溯
4. Book 级知识编纂工作流
