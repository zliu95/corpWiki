# Knowledge Compiler 数据库表结构草案

## 1. 设计原则

本草案基于以下前提：

- 数据库使用 `PostgreSQL`
- 向量检索使用 `pgvector`
- 主业务对象优先采用关系模型，不把核心结构埋进 JSON
- 审核、版本、引用必须可追溯
- MVP 先支持文本类文档，兼容后续网页快照、多模态扩展

命名建议：

- 表名使用复数下划线风格，例如 `entries`
- 主键统一使用 `uuid`
- 时间字段统一使用 `timestamptz`
- 状态字段优先使用 `varchar` + 应用层枚举；若团队偏好更强约束，可迁移为 PostgreSQL enum

## 2. 表关系总览

核心关系可概括为：

1. `books` 管理知识集合
2. `book_nodes` 管理目录树
3. `entries` 管理词条主体
4. `entry_title_revisions` 管理标题版本
5. `paragraph_blocks` 管理稳定段落身份
6. `paragraph_versions` 管理段落历史版本
7. `trusted_documents` 与 `trusted_document_fragments` 管理可信文档和可引用片段
8. `evidence_sets`、`evidence_set_fragments`、`paragraph_evidence_bindings` 管理引用关系
9. `source_assets`、`analysis_jobs`、`rewrite_jobs`、`review_tasks` 管理输入和流程任务

## 3. 基础表

## 3.1 users

MVP 可先保留最小字段，后续接入统一认证系统时扩展。

```sql
create table users (
  id uuid primary key,
  email varchar(255) not null,
  display_name varchar(100) not null,
  role varchar(32) not null default 'viewer',
  status varchar(32) not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

约束与索引：

- `unique (email)`
- index: `(role)`

## 3.2 books

```sql
create table books (
  id uuid primary key,
  name varchar(255) not null,
  description text,
  status varchar(32) not null default 'active',
  created_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

索引：

- index: `(created_by)`
- index: `(status)`

说明：

- `books` 是内容命名空间，`entries` 不跨 `book` 复用。

## 4. 目录与词条

## 4.1 book_nodes

用于表达目录树、分组节点、空章节以及词条引用节点。

```sql
create table book_nodes (
  id uuid primary key,
  book_id uuid not null references books(id) on delete cascade,
  parent_id uuid references book_nodes(id) on delete cascade,
  node_type varchar(32) not null,
  title varchar(255) not null,
  entry_id uuid references entries(id),
  order_index integer not null,
  is_visible boolean not null default true,
  created_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

建议约束：

- `check (node_type in ('group', 'section', 'entry_ref', 'placeholder'))`
- `check ((node_type = 'entry_ref' and entry_id is not null) or (node_type <> 'entry_ref' and entry_id is null))`

索引：

- index: `(book_id, parent_id, order_index)`
- index: `(entry_id)`

说明：

- 该表引用 `entries`，创建顺序上需在迁移中先建 `entries` 再补外键，或拆为两步迁移。

## 4.2 entries

```sql
create table entries (
  id uuid primary key,
  book_id uuid not null references books(id) on delete cascade,
  slug varchar(255),
  status varchar(32) not null default 'active',
  latest_approved_title_revision_id uuid,
  created_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

建议约束：

- `check (status in ('active', 'archived', 'deleted'))`

索引：

- index: `(book_id)`
- unique partial index: `(book_id, slug)` where `slug is not null`
- index: `(latest_approved_title_revision_id)`

说明：

- `latest_approved_title_revision_id` 用于快速读取词条当前标题。
- 不在数据库层强制标题唯一，因为标题唯一性受目录父节点影响，应由应用层校验。

## 4.3 entry_title_revisions

```sql
create table entry_title_revisions (
  id uuid primary key,
  entry_id uuid not null references entries(id) on delete cascade,
  title varchar(255) not null,
  status varchar(32) not null default 'draft',
  review_comment text,
  created_by uuid not null references users(id),
  reviewed_by uuid references users(id),
  source_rewrite_job_id uuid references rewrite_jobs(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  archived_at timestamptz
);
```

建议约束：

- `check (status in ('draft', 'pending_review', 'approved', 'archived', 'rejected'))`

索引：

- index: `(entry_id, status, created_at desc)`
- index: `(source_rewrite_job_id)`

说明：

- 标题审核与段落审核分离。
- 新标题通过后，旧的 approved 标题应转为 archived。

## 5. 段落模型

## 5.1 paragraph_blocks

稳定段落对象，表示“段落位”。

```sql
create table paragraph_blocks (
  id uuid primary key,
  entry_id uuid not null references entries(id) on delete cascade,
  block_type varchar(32) not null default 'paragraph',
  status varchar(32) not null default 'active',
  order_index integer not null,
  latest_approved_version_id uuid,
  created_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

建议约束：

- `check (block_type in ('paragraph', 'note', 'quote', 'warning'))`
- `check (status in ('active', 'archived', 'deleted'))`

索引：

- index: `(entry_id, order_index)`
- index: `(latest_approved_version_id)`

## 5.2 paragraph_versions

```sql
create table paragraph_versions (
  id uuid primary key,
  paragraph_block_id uuid not null references paragraph_blocks(id) on delete cascade,
  content text not null,
  status varchar(32) not null default 'draft',
  change_type varchar(32) not null,
  review_comment text,
  created_by uuid not null references users(id),
  reviewed_by uuid references users(id),
  source_rewrite_job_id uuid references rewrite_jobs(id),
  previous_version_id uuid references paragraph_versions(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  archived_at timestamptz
);
```

建议约束：

- `check (status in ('draft', 'pending_review', 'approved', 'archived', 'rejected'))`
- `check (change_type in ('insert', 'rewrite', 'reorder'))`

索引：

- index: `(paragraph_block_id, status, created_at desc)`
- index: `(source_rewrite_job_id)`
- index: `(previous_version_id)`

说明：

- `previous_version_id` 用于追踪版本链。
- 同一 `paragraph_block` 在任意时刻只应有一个 approved 版本，建议由事务和应用层保证。

推荐补充唯一索引：

```sql
create unique index uq_paragraph_versions_one_approved
on paragraph_versions (paragraph_block_id)
where status = 'approved';
```

## 6. 文档与可信文档

## 6.1 source_assets

```sql
create table source_assets (
  id uuid primary key,
  book_id uuid not null references books(id) on delete cascade,
  asset_type varchar(32) not null,
  origin_uri text,
  file_path text,
  original_filename varchar(255),
  mime_type varchar(128),
  checksum varchar(128),
  status varchar(32) not null default 'uploaded',
  uploaded_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

建议约束：

- `check (asset_type in ('pdf', 'doc', 'docx', 'txt', 'web', 'image', 'audio', 'video'))`
- `check (status in ('uploaded', 'processed', 'failed', 'disabled'))`

索引：

- index: `(book_id, created_at desc)`
- index: `(checksum)`
- index: `(asset_type, status)`

## 6.2 trusted_documents

```sql
create table trusted_documents (
  id uuid primary key,
  book_id uuid not null references books(id) on delete cascade,
  source_asset_id uuid not null references source_assets(id),
  document_type varchar(32) not null,
  title varchar(255) not null,
  content_text text,
  status varchar(32) not null default 'draft',
  is_active boolean not null default false,
  approved_by uuid references users(id),
  approved_at timestamptz,
  disabled_by uuid references users(id),
  disabled_at timestamptz,
  created_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

建议约束：

- `check (document_type in ('pdf', 'doc', 'docx', 'txt', 'web_snapshot', 'ocr_text', 'transcript'))`
- `check (status in ('draft', 'pending_review', 'approved', 'disabled'))`

索引：

- index: `(book_id, status, is_active)`
- index: `(source_asset_id)`

说明：

- MVP 可先用 `content_text` 存储可信文档纯文本。
- 文件与快照原件仍放对象存储或文件系统。

## 6.3 trusted_document_fragments

可引用的文档片段，也是 embedding 检索的主要单位。

```sql
create table trusted_document_fragments (
  id uuid primary key,
  trusted_document_id uuid not null references trusted_documents(id) on delete cascade,
  fragment_type varchar(32) not null default 'text',
  content text not null,
  summary text,
  locator jsonb not null,
  token_count integer,
  embedding vector(1536),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

建议约束：

- `check (fragment_type in ('text', 'table', 'diagram', 'transcript'))`

索引：

- index: `(trusted_document_id)`
- gin index: `(locator)`

向量索引示例：

```sql
create index idx_trusted_document_fragments_embedding
on trusted_document_fragments
using ivfflat (embedding vector_cosine_ops)
with (lists = 100);
```

说明：

- `locator` 保留页码、章节、DOM 路径、时间戳等结构信息。
- 若未来片段量增大，可增加单独的 `fragment_hash`、`language`、`metadata` 字段。

## 7. 引用模型

## 7.1 evidence_sets

```sql
create table evidence_sets (
  id uuid primary key,
  name varchar(255),
  explanation text,
  confidence numeric(5,4),
  created_by uuid not null references users(id),
  created_at timestamptz not null default now()
);
```

索引：

- index: `(created_at desc)`

## 7.2 evidence_set_fragments

`EvidenceSet` 与可信片段的多对多关系。

```sql
create table evidence_set_fragments (
  id uuid primary key,
  evidence_set_id uuid not null references evidence_sets(id) on delete cascade,
  trusted_document_fragment_id uuid not null references trusted_document_fragments(id) on delete restrict,
  order_index integer not null default 0,
  created_at timestamptz not null default now()
);
```

约束与索引：

- `unique (evidence_set_id, trusted_document_fragment_id)`
- index: `(trusted_document_fragment_id)`

## 7.3 paragraph_evidence_bindings

段落版本与证据集合的关系。

```sql
create table paragraph_evidence_bindings (
  id uuid primary key,
  paragraph_version_id uuid not null references paragraph_versions(id) on delete cascade,
  evidence_set_id uuid not null references evidence_sets(id) on delete restrict,
  binding_type varchar(32) not null default 'new',
  created_at timestamptz not null default now()
);
```

建议约束：

- `check (binding_type in ('inherited', 'new', 'mixed'))`

约束与索引：

- `unique (paragraph_version_id, evidence_set_id)`
- index: `(evidence_set_id)`

说明：

- 继承旧引用时也必须显式落库，不能仅靠业务逻辑推断。

## 8. 任务与审核

## 8.1 analysis_jobs

```sql
create table analysis_jobs (
  id uuid primary key,
  book_id uuid not null references books(id) on delete cascade,
  status varchar(32) not null default 'pending',
  error text,
  payload jsonb,
  triggered_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
```

建议约束：

- `check (status in ('pending', 'running', 'completed', 'failed', 'cancelled'))`

索引：

- index: `(book_id, status, created_at desc)`

## 8.2 rewrite_jobs

```sql
create table rewrite_jobs (
  id uuid primary key,
  book_id uuid not null references books(id) on delete cascade,
  scope jsonb,
  status varchar(32) not null default 'pending',
  error text,
  payload jsonb,
  triggered_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
```

建议约束：

- `check (status in ('pending', 'running', 'completed', 'failed', 'cancelled'))`

索引：

- index: `(book_id, status, created_at desc)`

说明：

- `scope` 可表示本次重写针对的文档集、entry 集或目录节点范围。

## 8.3 review_tasks

```sql
create table review_tasks (
  id uuid primary key,
  book_id uuid not null references books(id) on delete cascade,
  target_type varchar(32) not null,
  target_id uuid not null,
  status varchar(32) not null default 'pending',
  decision varchar(32),
  comment text,
  reviewer_id uuid references users(id),
  created_by uuid not null references users(id),
  source_rewrite_job_id uuid references rewrite_jobs(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
```

建议约束：

- `check (target_type in ('entry_title_revision', 'paragraph_version', 'trusted_document'))`
- `check (status in ('pending', 'approved', 'rejected'))`
- `check (decision in ('approve', 'reject') or decision is null)`

索引：

- index: `(book_id, status, created_at desc)`
- index: `(target_type, target_id)`
- index: `(source_rewrite_job_id)`

说明：

- 这里使用多态关联，便于审核对象扩展。
- 若后续需要更强外键约束，可拆为多张审核表。

## 9. 推荐补充表

以下表不是 MVP 必须，但强烈建议预留。

## 9.1 audit_logs

用于审计 reject 内容、审核动作、禁用文档等关键操作。

```sql
create table audit_logs (
  id uuid primary key,
  actor_id uuid references users(id),
  action varchar(64) not null,
  target_type varchar(32) not null,
  target_id uuid not null,
  payload jsonb,
  created_at timestamptz not null default now()
);
```

索引：

- index: `(target_type, target_id, created_at desc)`
- index: `(actor_id, created_at desc)`

## 9.2 job_runs

用于追踪 BullMQ 或队列执行明细。

```sql
create table job_runs (
  id uuid primary key,
  job_type varchar(32) not null,
  business_job_id uuid not null,
  queue_job_id varchar(128),
  status varchar(32) not null,
  message text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
```

## 10. 关键一致性规则

这些规则建议在服务层事务中强制保证：

1. 批准新的 `entry_title_revision` 时：
   - 旧的 approved 标题转 archived
   - `entries.latest_approved_title_revision_id` 更新为新版本

2. 批准新的 `paragraph_version` 时：
   - 旧的 approved 段落版本转 archived
   - `paragraph_blocks.latest_approved_version_id` 更新为新版本

3. reject 的标题或段落版本：
   - 状态改为 `rejected`
   - 生成 `audit_logs`
   - 不写入当前生效指针

4. 禁用 `trusted_document` 时：
   - `status = 'disabled'`
   - `is_active = false`
   - 历史引用不删除

## 11. 首批迁移建议

如果按 MVP 开发，建议按下面顺序建表：

1. `users`
2. `books`
3. `entries`
4. `entry_title_revisions`
5. `paragraph_blocks`
6. `paragraph_versions`
7. `source_assets`
8. `trusted_documents`
9. `trusted_document_fragments`
10. `evidence_sets`
11. `evidence_set_fragments`
12. `paragraph_evidence_bindings`
13. `analysis_jobs`
14. `rewrite_jobs`
15. `review_tasks`
16. `book_nodes`
17. `audit_logs`

说明：

- `book_nodes` 引用 `entries`，放到后面建更简单。
- `entry_title_revisions`、`paragraph_versions` 若要引用 `rewrite_jobs`，可以先允许为空，再在第二轮迁移补外键约束。

## 12. 当前最重要的数据库实现建议

1. 不要把目录结构、词条正文、证据引用混在一张大表里。
2. 不要把段落历史直接覆盖更新，必须保留版本记录。
3. 不要把引用片段仅存在 JSON 文本里，至少保留关系表。
4. 不要把审核任务直接等同于版本对象，审核是流程对象，版本是内容对象。
5. 向量检索先放 `trusted_document_fragments`，不要第一版就对词条正文建向量。

## 13. 下一步建议

基于本数据库草案，下一步最合适补两份内容：

1. Prisma schema 草案
2. NestJS module 与 API DTO 草案
