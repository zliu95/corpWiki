export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  process.env.API_BASE_URL ??
  'http://localhost:3000/api';

type FetchOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
};

export async function apiFetch<T>(
  path: string,
  options: FetchOptions = {},
): Promise<T> {
  const isFormData = options.body instanceof FormData;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      'x-user-id': '00000000-0000-0000-0000-000000000001',
      'x-user-role': 'editor',
      ...options.headers,
    },
    body: isFormData
      ? (options.body as FormData)
      : options.body
        ? JSON.stringify(options.body)
        : undefined,
    cache: 'no-store',
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`API ${response.status}: ${message}`);
  }

  return response.json() as Promise<T>;
}

export type PageResult<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};

export type BookSummary = {
  id: string;
  name: string;
  description?: string | null;
  status: string;
  publishToReader?: boolean;
  publishAsKnowledgeBase?: boolean;
  taskLocked?: boolean;
  taskLockReason?: string | null;
  activeRewriteJobCount?: number;
  createdAt: string;
  updatedAt: string;
};

export type KnowledgeBaseSummary = {
  id: string;
  name: string;
  description?: string | null;
  updatedAt: string;
  entryCount: number;
};

export type TocNode = {
  id: string;
  parentEntryId: string | null;
  entryType: 'FOLDER' | 'SECTION' | 'ENTRY';
  title: string;
  content?: string | null;
  orderIndex: number;
  children: TocNode[];
};

export type EntrySummary = {
  id: string;
  parentEntryId?: string | null;
  entryType?: 'FOLDER' | 'SECTION' | 'ENTRY';
  content?: string | null;
  title: string;
  status: string;
  paragraphCount: number;
  pendingParagraphCount?: number;
  childCount?: number;
  updatedAt: string;
};

export type EntryDetail = {
  id: string;
  bookId: string;
  parentEntryId?: string | null;
  entryType?: 'FOLDER' | 'SECTION' | 'ENTRY';
  content?: string | null;
  title: string;
  status: string;
  paragraphs: Array<{
    blockId: string;
    versionId: string;
    orderIndex: number;
    blockType: string;
    content: string;
    evidenceSetIds: string[];
    updatedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
};

export type EntryReview = {
  entryId: string;
  parentEntryId?: string | null;
  entryType?: 'FOLDER' | 'SECTION' | 'ENTRY';
  currentTitle: string;
  pendingTitleRevisions: Array<{
    id: string;
    title: string;
    status: string;
    createdAt: string;
    reviewedAt?: string | null;
  }>;
  currentParagraphs: Array<{
    blockId: string;
    currentVersionId?: string | null;
    orderIndex: number;
    content?: string | null;
  }>;
  pendingParagraphVersions: Array<{
    versionId: string;
    blockId: string;
    changeType: string;
    content: string;
    inheritedEvidenceSetIds: string[];
    newEvidenceSetIds: string[];
    createdAt: string;
  }>;
};

export type EvidenceBundle = {
  paragraphVersionId: string;
  evidenceSets: Array<{
    id: string;
    bindingType: string;
    name?: string | null;
    explanation?: string | null;
    confidence?: string | null;
    fragments: Array<{
      fragmentId: string;
      trustedDocumentId: string;
      trustedDocumentTitle: string;
      content: string;
      locator: Record<string, unknown>;
      locatorRef?: string | null;
      headingPath?: unknown;
      artifactRefs?: unknown;
    }>;
  }>;
};

export type FragmentSearchResult = {
  query: string;
  items: Array<{
    fragmentId: string;
    trustedDocumentId: string;
    trustedDocumentTitle: string;
    content: string;
    locator: Record<string, unknown>;
    similarity: number;
    relatedEntryId: string | null;
    relatedEntryTitle: string | null;
    relatedParagraphVersionId: string | null;
  }>;
};

export type QaResult = {
  question: string;
  answer: string;
  items: Array<{
    entryId: string;
    entryTitle: string;
    paragraphBlockId: string;
    paragraphVersionId: string;
    orderIndex: number;
    content: string;
    evidenceSetIds: string[];
    score: number;
  }>;
  supportingFragments: Array<{
    fragmentId: string;
    trustedDocumentId: string;
    trustedDocumentTitle: string;
    content: string;
    locator: Record<string, unknown>;
    similarity: number;
  }>;
};

export type SourceAssetSummary = {
  id: string;
  assetType: string;
  originUri?: string | null;
  originalFilename?: string | null;
  mimeType?: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
};

export type ModelConnectionTestInput = {
  modelType: 'document' | 'image' | 'audio';
  provider: 'openai' | 'gemini' | 'deepseek' | 'doubao';
  baseUrl?: string;
  apiKey?: string;
  model?: string;
};

export type ModelConnectionTestResult = {
  ok: boolean;
  provider: string;
  modelType: string;
  model?: string | null;
  endpoint?: string | null;
  latencyMs: number;
  message: string;
  responsePreview?: string;
};

export type SettingsTrustedSource = {
  id: string;
  name: string;
  type: string;
  url: string;
};

export type SettingsProviderConfig = {
  provider: 'openai' | 'gemini' | 'deepseek' | 'doubao';
  label: string;
  baseUrl: string;
  apiKey: string;
  model: string;
};

export type SettingsDashboard = {
  trustedSources: SettingsTrustedSource[];
  modelProfiles: {
    document: SettingsProviderConfig[];
    image: SettingsProviderConfig[];
    audio: SettingsProviderConfig[];
  };
  selectedProviders: {
    document: 'openai' | 'gemini' | 'deepseek' | 'doubao';
    image: 'openai' | 'gemini' | 'deepseek' | 'doubao';
    audio: 'openai' | 'gemini' | 'deepseek' | 'doubao';
  };
  roleRows: Array<{
    role: string;
    users: number;
    permissions: string;
  }>;
  accessTokens: Array<{
    id: string;
    name: string;
    tokenPreview: string;
    scopes: string[];
    allowedBookIds: string[];
    status: 'ACTIVE' | 'REVOKED';
    createdAt: string;
    lastUsedAt?: string | null;
  }>;
};

export type TrustedDocumentSummary = {
  id: string;
  sourceAssetId: string;
  documentType: string;
  title: string;
  status: string;
  isActive: boolean;
  normalizedFormat?: string | null;
  normalizedContentPreview?: string | null;
  hasNormalizedContent?: boolean;
  normalizationVersion?: string | null;
  fragmentCount?: number;
  isAnalyzed?: boolean;
  isReadyForRewrite?: boolean;
  pipelineStage?: string;
  linkedBookCount?: number;
  linkedBooks?: Array<{
    id: string;
    name: string;
    linkedAt: string;
  }>;
  isLinkedToBook?: boolean;
  hasBeenUsed?: boolean;
  usedEntryCount?: number;
  usedParagraphCount?: number;
  generatedEntryCount?: number;
  touchedEntryCount?: number;
  generatedEntries?: Array<{
    id: string;
    title: string;
    approvedParagraphCount?: number;
    pendingParagraphCount?: number;
    hasApprovedContent?: boolean;
  }>;
  updatedEntries?: Array<{
    id: string;
    title: string;
    approvedParagraphCount?: number;
    pendingParagraphCount?: number;
    hasApprovedContent?: boolean;
  }>;
  latestAnalysisJobId?: string | null;
  latestAnalysisJobStatus?: string | null;
  latestAnalysisAt?: string | null;
  latestRewriteJobId?: string | null;
  latestRewriteJobStatus?: string | null;
  latestRewriteAt?: string | null;
  latestRewriteStrategyLabel?: string | null;
  relatedEntries?: Array<{
    id: string;
    title: string;
    approvedParagraphCount?: number;
    pendingParagraphCount?: number;
    hasApprovedContent?: boolean;
  }>;
  approvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TrustedDocumentDetail = {
  id: string;
  sourceAssetId: string;
  documentType: string;
  title: string;
  status: string;
  isActive: boolean;
  contentText?: string | null;
  normalizedFormat?: string | null;
  normalizedContent?: string | null;
  normalizedArtifacts?: Record<string, unknown> | unknown[] | null;
  normalizationVersion?: string | null;
  hasNormalizedContent?: boolean;
  fragmentCount?: number;
  isAnalyzed?: boolean;
  isReadyForRewrite?: boolean;
  pipelineStage?: string;
  approvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  usedEntryCount?: number;
  usedParagraphCount?: number;
  generatedEntryCount?: number;
  touchedEntryCount?: number;
  generatedEntries?: Array<{
    id: string;
    title: string;
    approvedParagraphCount?: number;
    pendingParagraphCount?: number;
    hasApprovedContent?: boolean;
  }>;
  updatedEntries?: Array<{
    id: string;
    title: string;
    approvedParagraphCount?: number;
    pendingParagraphCount?: number;
    hasApprovedContent?: boolean;
  }>;
  sourceAsset: {
    id: string;
    assetType: string;
    originUri?: string | null;
    originalFilename?: string | null;
    mimeType?: string | null;
    status: string;
    createdAt: string;
    updatedAt: string;
  };
  linkedBooks: Array<{
    id: string;
    name: string;
    linkedAt: string;
  }>;
  relatedEntries: Array<{
    id: string;
    title: string;
    approvedParagraphCount?: number;
    pendingParagraphCount?: number;
    hasApprovedContent?: boolean;
  }>;
  latestAnalysisJobs: Array<{
    id: string;
    status: string;
    createdAt: string;
    finishedAt?: string | null;
  }>;
  latestRewriteJobs: Array<{
    id: string;
    status: string;
    createdAt: string;
    finishedAt?: string | null;
  }>;
  artifacts: Array<{
    id: string;
    artifactKey: string;
    artifactType: string;
    uri: string;
    description?: string | null;
    interpretationStatus: string;
    interpretationText?: string | null;
    interpretationJson?: Record<string, unknown> | unknown[] | null;
    interpretedAt?: string | null;
    metadata?: Record<string, unknown> | unknown[] | null;
  }>;
  sourceBlocks: Array<{
    id: string;
    orderIndex: number;
    blockType: string;
    contentFormat: string;
    content?: string | null;
    summary?: string | null;
    headingPath?: unknown;
    locatorRef?: string | null;
    artifactRefs?: unknown;
    locator: Record<string, unknown>;
    tokenCount?: number | null;
    createdAt: string;
  }>;
  fragments: Array<{
    id: string;
    content: string;
    summary?: string | null;
    headingPath?: unknown;
    locatorRef?: string | null;
    artifactRefs?: unknown;
    locator: Record<string, unknown>;
    tokenCount?: number | null;
    createdAt: string;
  }>;
};

export type AnalysisJobSummary = {
  id: string;
  status: string;
  error?: string | null;
  payload?: Record<string, unknown> | null;
  triggeredById: string;
  createdAt: string;
  startedAt?: string | null;
  finishedAt?: string | null;
};

export type RewriteJobSummary = {
  id: string;
  bookId: string;
  book?: {
    id: string;
    name: string;
  };
  scope?: Record<string, unknown> | null;
  status: string;
  error?: string | null;
  payload?: Record<string, unknown> | null;
  triggeredById: string;
  createdAt: string;
  startedAt?: string | null;
  finishedAt?: string | null;
};

export type ArtifactInterpretationJobSummary = {
  id: string;
  trustedDocumentId: string;
  trustedDocument?: {
    id: string;
    title: string;
  };
  artifactId: string;
  artifact?: {
    id: string;
    artifactKey: string;
    artifactType: string;
    description?: string | null;
  };
  status: string;
  error?: string | null;
  payload?: Record<string, unknown> | null;
  triggeredById: string;
  createdAt: string;
  startedAt?: string | null;
  finishedAt?: string | null;
};

export type ReviewTask = {
  id: string;
  targetType: 'entry_title_revision' | 'paragraph_version' | 'trusted_document';
  targetId: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  bookId: string | null;
  relatedEntryId?: string | null;
  targetLabel?: string | null;
};

export type GenerateEntriesContentMode = 'knowledge_compile' | 'source_preserving';
export type GenerateEntriesStructureMode = 'ai_planned' | 'source_headings' | 'single_entry';

export async function getBooks() {
  return apiFetch<PageResult<BookSummary>>('/books');
}

export async function createBook(input: { name: string; description?: string }) {
  return apiFetch<BookSummary>('/books', { method: 'POST', body: input });
}

export async function updateBook(
  bookId: string,
  input: {
    name?: string;
    description?: string | null;
    publishToReader?: boolean;
    publishAsKnowledgeBase?: boolean;
  },
) {
  return apiFetch<BookSummary>(`/books/${bookId}`, {
    method: 'PATCH',
    body: input,
  });
}

export async function getKnowledgeBases() {
  return apiFetch<PageResult<KnowledgeBaseSummary>>('/knowledge-bases');
}

export async function getKnowledgeBase(bookId: string) {
  return apiFetch<{
    id: string;
    name: string;
    description?: string | null;
    updatedAt: string;
    publishToReader?: boolean;
    publishAsKnowledgeBase?: boolean;
  }>(`/knowledge-bases/${bookId}`);
}

export async function getKnowledgeBaseToc(bookId: string) {
  return apiFetch<TocNode[]>(`/knowledge-bases/${bookId}/toc`);
}

export async function getKnowledgeBaseEntries(bookId: string) {
  return apiFetch<PageResult<EntrySummary>>(`/knowledge-bases/${bookId}/entries`);
}

export async function getKnowledgeBaseEntry(bookId: string, entryId: string) {
  return apiFetch<EntryDetail>(`/knowledge-bases/${bookId}/entries/${entryId}`);
}

export async function deleteBook(bookId: string) {
  return apiFetch<{ id: string }>(`/books/${bookId}`, { method: 'DELETE' });
}

export async function getBookToc(bookId: string) {
  return apiFetch<TocNode[]>(`/books/${bookId}/toc`);
}

export async function createTocNode(
  bookId: string,
  input: {
    parentEntryId?: string;
    entryType: 'folder' | 'section' | 'entry';
    title: string;
    content?: string;
    orderIndex: number;
  },
) {
  return apiFetch<TocNode>(`/books/${bookId}/toc/nodes`, {
    method: 'POST',
    body: input,
  });
}

export async function updateTocNode(
  bookId: string,
  nodeId: string,
  input: {
    parentEntryId?: string | null;
    entryType?: 'folder' | 'section' | 'entry';
    title?: string;
    content?: string | null;
    orderIndex?: number;
  },
) {
  return apiFetch<TocNode>(`/books/${bookId}/toc/nodes/${nodeId}`, {
    method: 'PATCH',
    body: input,
  });
}

export async function deleteTocNode(bookId: string, nodeId: string) {
  return apiFetch<{ id: string }>(`/books/${bookId}/toc/nodes/${nodeId}`, {
    method: 'DELETE',
  });
}

export async function getEntries(bookId: string) {
  return apiFetch<PageResult<EntrySummary>>(`/books/${bookId}/entries`);
}

export async function getEntry(entryId: string) {
  return apiFetch<EntryDetail>(`/entries/${entryId}`);
}

export async function getEntryReview(entryId: string) {
  return apiFetch<EntryReview>(`/entries/${entryId}/review`);
}

export async function getParagraphEvidence(versionId: string) {
  return apiFetch<EvidenceBundle>(`/paragraph-versions/${versionId}/evidence`);
}

export async function searchFragments(query: string, bookId?: string) {
  const params = new URLSearchParams({ query });
  const path = bookId
    ? `/books/${bookId}/search/fragments?${params.toString()}`
    : `/search/fragments?${params.toString()}`;

  return apiFetch<FragmentSearchResult>(path);
}

export async function askQuestion(question: string, bookId?: string) {
  const params = new URLSearchParams({ question });
  const path = bookId
    ? `/books/${bookId}/qa?${params.toString()}`
    : `/qa?${params.toString()}`;

  return apiFetch<QaResult>(path);
}

export async function getSourceAssets() {
  return apiFetch<PageResult<SourceAssetSummary>>('/source-assets');
}

export async function testModelConnection(input: ModelConnectionTestInput) {
  return apiFetch<ModelConnectionTestResult>('/settings/model-connections/test', {
    method: 'POST',
    body: input,
  });
}

export async function getSettingsDashboard() {
  return apiFetch<SettingsDashboard>('/settings');
}

export async function createTrustedSource(input: { name: string; url: string }) {
  return apiFetch<SettingsTrustedSource[]>('/settings/trusted-sources', {
    method: 'POST',
    body: input,
  });
}

export async function deleteTrustedSource(id: string) {
  return apiFetch<SettingsTrustedSource[]>(`/settings/trusted-sources/${id}`, {
    method: 'DELETE',
  });
}

export async function saveModelConfig(input: {
  modelType: 'document' | 'image' | 'audio';
  provider: 'openai' | 'gemini' | 'deepseek' | 'doubao';
  label: string;
  baseUrl: string;
  apiKey?: string;
  model: string;
}) {
  return apiFetch<SettingsDashboard['modelProfiles']>('/settings/model-configs', {
    method: 'PUT',
    body: input,
  });
}

export async function selectActiveModel(input: {
  modelType: 'document' | 'image' | 'audio';
  provider: 'openai' | 'gemini' | 'deepseek' | 'doubao';
}) {
  return apiFetch<SettingsDashboard['selectedProviders']>('/settings/model-configs/select', {
    method: 'POST',
    body: input,
  });
}

export async function updateRoleRows(items: SettingsDashboard['roleRows']) {
  return apiFetch<SettingsDashboard['roleRows']>('/settings/role-rows', {
    method: 'PUT',
    body: { items },
  });
}

export async function createAccessToken(input: {
  name: string;
  scopes: string[];
  allowedBookIds?: string[];
}) {
  return apiFetch<{
    items: SettingsDashboard['accessTokens'];
    createdToken: string;
    createdRecord: SettingsDashboard['accessTokens'][number];
  }>('/settings/access-tokens', {
    method: 'POST',
    body: input,
  });
}

export async function updateAccessToken(
  id: string,
  input: {
    name?: string;
    scopes?: string[];
    allowedBookIds?: string[];
    status?: 'ACTIVE' | 'REVOKED';
  },
) {
  return apiFetch<SettingsDashboard['accessTokens']>(`/settings/access-tokens/${id}`, {
    method: 'PUT',
    body: input,
  });
}

export async function revokeAccessToken(id: string) {
  return apiFetch<SettingsDashboard['accessTokens']>(`/settings/access-tokens/${id}`, {
    method: 'DELETE',
  });
}

export async function getTrustedDocuments(bookId?: string) {
  return apiFetch<PageResult<TrustedDocumentSummary>>(
    bookId ? `/books/${bookId}/trusted-documents` : '/trusted-documents',
  );
}

export async function getTrustedDocument(id: string) {
  return apiFetch<TrustedDocumentDetail>(`/trusted-documents/${id}`);
}

export async function deleteTrustedDocument(id: string) {
  return apiFetch<{ id: string }>(`/trusted-documents/${id}`, {
    method: 'DELETE',
  });
}

export function getTrustedDocumentArtifactUrl(trustedDocumentId: string, artifactId: string) {
  return `${API_BASE_URL}/trusted-documents/${trustedDocumentId}/artifacts/${artifactId}`;
}

export async function getAnalysisJobs() {
  return apiFetch<PageResult<AnalysisJobSummary>>('/analysis-jobs');
}

export async function getRewriteJobs(bookId: string) {
  return apiFetch<PageResult<RewriteJobSummary>>(`/books/${bookId}/rewrite-jobs`);
}

export async function getAllRewriteJobs() {
  return apiFetch<PageResult<RewriteJobSummary>>('/rewrite-jobs');
}

export async function getArtifactInterpretationJobs() {
  return apiFetch<PageResult<ArtifactInterpretationJobSummary>>('/artifact-jobs');
}

export async function getReviewTasks(options?: {
  bookId?: string;
  status?: 'pending' | 'approved' | 'rejected';
  targetType?: 'entry_title_revision' | 'paragraph_version' | 'trusted_document';
  page?: number;
  pageSize?: number;
}) {
  const params = new URLSearchParams();
  if (options?.bookId) params.set('bookId', options.bookId);
  if (options?.status) params.set('status', options.status);
  if (options?.targetType) params.set('targetType', options.targetType);
  params.set('page', String(options?.page ?? 1));
  params.set('pageSize', String(options?.pageSize ?? 100));

  const result = await apiFetch<PageResult<{
    id: string;
    targetType: string;
    targetId: string;
    status: string;
    createdAt: string;
    bookId: string | null;
    relatedEntryId?: string | null;
    targetLabel?: string | null;
  }>>(`/review-tasks?${params.toString()}`);

  return {
    ...result,
    items: result.items.map((task) => ({
      ...task,
      targetType: task.targetType.toLowerCase() as ReviewTask['targetType'],
      status: task.status.toLowerCase() as ReviewTask['status'],
    })),
  };
}

export async function createSourceAsset(
  input: { file: File; originUri?: string },
) {
  const body = new FormData();
  body.set('file', input.file);
  if (input.originUri) {
    body.set('originUri', input.originUri);
  }
  return apiFetch<SourceAssetSummary>('/source-assets', {
    method: 'POST',
    body,
  });
}

export async function createTrustedDocument(
  sourceAssetId: string,
  input: { title: string; documentType?: string },
) {
  return apiFetch<TrustedDocumentSummary>(
    `/source-assets/${sourceAssetId}/trusted-documents`,
    { method: 'POST', body: input },
  );
}

export async function approveTrustedDocument(id: string, comment?: string) {
  return apiFetch(`/trusted-documents/${id}/approve`, {
    method: 'POST',
    body: { comment },
  });
}

export async function rejectTrustedDocument(id: string, comment?: string) {
  return apiFetch(`/trusted-documents/${id}/reject`, {
    method: 'POST',
    body: { comment },
  });
}

export async function createAnalysisJob(trustedDocumentIds: string[]) {
  return apiFetch<AnalysisJobSummary>('/analysis-jobs', {
    method: 'POST',
    body: { trustedDocumentIds },
  });
}

export async function linkTrustedDocumentToBook(bookId: string, trustedDocumentId: string) {
  return apiFetch<{ id: string }>(`/books/${bookId}/trusted-documents/${trustedDocumentId}/link`, {
    method: 'POST',
  });
}

export type TrustedDocumentUnlinkPreview = {
  trustedDocumentId: string;
  bookId: string;
  deletedEntryCount: number;
  deletedBlockCount: number;
  reauditBlockCount: number;
  entryImpacts: Array<{
    entryId: string;
    entryTitle: string;
    deletedEntry: boolean;
    deletedBlockCount: number;
    reauditBlockCount: number;
  }>;
};

export async function previewUnlinkTrustedDocumentFromBook(
  bookId: string,
  trustedDocumentId: string,
) {
  return apiFetch<TrustedDocumentUnlinkPreview>(
    `/books/${bookId}/trusted-documents/${trustedDocumentId}/unlink-preview`,
  );
}

export async function unlinkTrustedDocumentFromBook(bookId: string, trustedDocumentId: string) {
  return apiFetch<{ trustedDocumentId: string; bookId: string }>(
    `/books/${bookId}/trusted-documents/${trustedDocumentId}/link`,
    {
      method: 'DELETE',
    },
  );
}

export async function createRewriteJob(
  bookId: string,
  options?: {
    trustedDocumentIds?: string[];
    entryIds?: string[];
    includeNewEntries?: boolean;
    contentMode?: GenerateEntriesContentMode;
    structureMode?: GenerateEntriesStructureMode;
  },
) {
  return apiFetch<RewriteJobSummary>(`/books/${bookId}/rewrite-jobs`, {
    method: 'POST',
    body: {
      trustedDocumentIds: options?.trustedDocumentIds,
      entryIds: options?.entryIds,
      includeNewEntries: options?.includeNewEntries ?? true,
      contentMode: options?.contentMode ?? 'knowledge_compile',
      structureMode: options?.structureMode ?? 'ai_planned',
    },
  });
}

export async function reorganizeBookStructure(bookId: string) {
  return apiFetch<RewriteJobSummary>(`/books/${bookId}/restructure`, {
    method: 'POST',
  });
}

export async function regenerateBookEntries(bookId: string) {
  return apiFetch<{
    bookId: string;
    clearedParagraphBlocks: boolean;
    queuedJobs: string[];
    trustedDocumentCount: number;
  }>(`/books/${bookId}/regenerate`, {
    method: 'POST',
  });
}

export async function approveEntryTitleRevision(id: string, comment?: string) {
  return apiFetch(`/entry-title-revisions/${id}/approve`, {
    method: 'POST',
    body: { comment },
  });
}

export async function rejectEntryTitleRevision(id: string, comment?: string) {
  return apiFetch(`/entry-title-revisions/${id}/reject`, {
    method: 'POST',
    body: { comment },
  });
}

export async function approveParagraphVersion(id: string, comment?: string) {
  return apiFetch(`/paragraph-versions/${id}/approve`, {
    method: 'POST',
    body: { comment },
  });
}

export async function rejectParagraphVersion(id: string, comment?: string) {
  return apiFetch(`/paragraph-versions/${id}/reject`, {
    method: 'POST',
    body: { comment },
  });
}
