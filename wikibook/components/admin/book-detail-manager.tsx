'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  BookOpen,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  Edit3,
  FolderPlus,
  Link2,
  ExternalLink,
  Plus,
  RefreshCcw,
  Save,
  Sparkles,
  Wand2,
  Trash2,
  Unlink2,
  X,
  FileText,
} from 'lucide-react';
import {
  createRewriteJob,
  createTocNode,
  deleteTocNode,
  getBookToc,
  getBooks,
  getEntry,
  getEntries,
  getReviewTasks,
  getSourceAssets,
  getTrustedDocumentArtifactUrl,
  getTrustedDocuments,
  regenerateBookEntries,
  reorganizeBookStructure,
  linkTrustedDocumentToBook,
  previewUnlinkTrustedDocumentFromBook,
  unlinkTrustedDocumentFromBook,
  updateBook,
  updateTocNode,
  type BookSummary,
  type EntrySummary,
  type GenerateEntriesContentMode,
  type GenerateEntriesStructureMode,
  type ReviewTask,
  type SourceAssetSummary,
  type TocNode,
  type TrustedDocumentSummary,
  type TrustedDocumentUnlinkPreview,
} from '../../lib/api';
import { cn } from '../../lib/utils';
import { ReviewQueue } from './review-queue';
import { RichContent } from '../rich-content';

const PIPELINE_STAGE_LABELS: Record<string, string> = {
  pending_review: 'Pending review',
  needs_normalization: 'Needs normalization',
  approved_unanalyzed: 'Approved, not analyzed',
  analyzing: 'Analyzing',
  analysis_failed: 'Analysis failed',
  ready_for_rewrite: 'Ready for rewrite',
  rewriting: 'Rewriting',
  rewritten: 'Rewritten',
};

type DetailTab = 'entries' | 'documents' | 'review' | 'settings';
type EntryModalMode = 'create-root' | 'create-child' | 'edit';

export function BookDetailManager({
  bookId,
}: {
  bookId: string;
}) {
  const [busy, setBusy] = useState(false);
  const [busyDocumentId, setBusyDocumentId] = useState<string | null>(null);
  const [book, setBook] = useState<BookSummary | null>(null);
  const [entries, setEntries] = useState<EntrySummary[]>([]);
  const [toc, setToc] = useState<TocNode[]>([]);
  const [sourceAssets, setSourceAssets] = useState<SourceAssetSummary[]>([]);
  const [trustedDocuments, setTrustedDocuments] = useState<TrustedDocumentSummary[]>([]);
  const [linkedTrustedDocuments, setLinkedTrustedDocuments] = useState<TrustedDocumentSummary[]>([]);
  const [reviewTasks, setReviewTasks] = useState<ReviewTask[]>([]);
  const [tab, setTab] = useState<DetailTab>('entries');
  const [expandedEntryIds, setExpandedEntryIds] = useState<string[]>([]);
  const [entryDetails, setEntryDetails] = useState<Record<string, Awaited<ReturnType<typeof getEntry>>>>({});
  const [loadingEntryId, setLoadingEntryId] = useState<string | null>(null);
  const [entryModalMode, setEntryModalMode] = useState<EntryModalMode | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [entryTitle, setEntryTitle] = useState('');
  const [entryContent, setEntryContent] = useState('');
  const [entryType, setEntryType] = useState<'folder' | 'section' | 'entry'>('entry');
  const [parentEntryId, setParentEntryId] = useState<string>('');
  const [orderIndex, setOrderIndex] = useState(0);
  const [publishToReader, setPublishToReader] = useState(false);
  const [publishAsKnowledgeBase, setPublishAsKnowledgeBase] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [showRegenerateDialog, setShowRegenerateDialog] = useState(false);
  const [regenerateConfirmText, setRegenerateConfirmText] = useState('');
  const [showGenerateEntriesDialog, setShowGenerateEntriesDialog] = useState(false);
  const [generateDocumentId, setGenerateDocumentId] = useState<string | null>(null);
  const [showUnlinkDialog, setShowUnlinkDialog] = useState(false);
  const [unlinkTargetDocumentId, setUnlinkTargetDocumentId] = useState<string | null>(null);
  const [unlinkPreview, setUnlinkPreview] = useState<TrustedDocumentUnlinkPreview | null>(null);
  const [unlinkPreviewLoading, setUnlinkPreviewLoading] = useState(false);
  const [generateContentMode, setGenerateContentMode] =
    useState<GenerateEntriesContentMode>('knowledge_compile');
  const [generateStructureMode, setGenerateStructureMode] =
    useState<GenerateEntriesStructureMode>('ai_planned');

  useEffect(() => {
    void refresh();
  }, [bookId]);

  async function refresh() {
    const [booksResult, entriesResult, tocResult, sourceAssetResult, trustedResult, linkedResult, reviewResult] =
      await Promise.all([
        getBooks(),
        getEntries(bookId),
        getBookToc(bookId),
        getSourceAssets(),
        getTrustedDocuments(),
        getTrustedDocuments(bookId),
        getReviewTasks({
          bookId,
          status: 'pending',
          pageSize: 100,
        }),
      ]);

    const nextBook = booksResult.items.find((item) => item.id === bookId) ?? null;
    setBook(nextBook);
    setPublishToReader(Boolean(nextBook?.publishToReader));
    setPublishAsKnowledgeBase(Boolean(nextBook?.publishAsKnowledgeBase));
    setEntries(entriesResult.items);
    setToc(tocResult);
    setSourceAssets(sourceAssetResult.items);
    setTrustedDocuments(trustedResult.items);
    setLinkedTrustedDocuments(linkedResult.items);

    const bookEntryIds = new Set(entriesResult.items.map((entry) => entry.id));
    setReviewTasks(
      reviewResult.items.filter(
        (task) => task.bookId === bookId || (!!task.relatedEntryId && bookEntryIds.has(task.relatedEntryId)),
      ),
    );
  }

  const flatNodes = useMemo(() => flattenTocWithDepth(toc), [toc]);
  const approvedTrustedDocuments = trustedDocuments.filter(
    (document) =>
      document.status === 'APPROVED' &&
      document.isActive &&
      document.pipelineStage !== 'needs_normalization' &&
      document.pipelineStage !== 'pending_review' &&
      document.pipelineStage !== 'approved_unanalyzed' &&
      document.pipelineStage !== 'analyzing' &&
      document.pipelineStage !== 'analysis_failed' &&
      Boolean(document.isReadyForRewrite),
  );
  const linkedTrustedDocumentIds = new Set(linkedTrustedDocuments.map((document) => document.id));
  const availableRewriteDocuments = approvedTrustedDocuments.filter(
    (document) => !linkedTrustedDocumentIds.has(document.id),
  );
  const pendingReviewCount = useMemo(
    () => reviewTasks.filter((task) => task.status === 'pending').length,
    [reviewTasks],
  );
  const pendingTasksByEntryId = useMemo(() => {
    const map = new Map<string, number>();
    for (const task of reviewTasks) {
      if (task.status !== 'pending' || !task.relatedEntryId) continue;
      map.set(task.relatedEntryId, (map.get(task.relatedEntryId) ?? 0) + 1);
    }
    return map;
  }, [reviewTasks]);
  const editingNode = editingEntryId ? findNodeById(toc, editingEntryId) : null;
  const editingNodeDescendants = editingNode
    ? new Set(flattenToc(editingNode.children).map((node) => node.id))
    : new Set<string>();
  const availableParents = flatNodes.filter(
    (node) => node.id !== editingEntryId && !editingNodeDescendants.has(node.id),
  );
  const activeGenerateDocument = generateDocumentId
    ? linkedTrustedDocuments.find((document) => document.id === generateDocumentId) ?? null
    : null;

  const interactionLocked = busy || settingsBusy || Boolean(book?.taskLocked);

  function openCreateRootModal() {
    setEntryModalMode('create-root');
    setEditingEntryId(null);
    setEntryTitle('');
    setEntryContent('');
    setEntryType('entry');
    setParentEntryId('');
    setOrderIndex(toc.length);
  }

  function openCreateChildModal(node: TocNode) {
    setEntryModalMode('create-child');
    setEditingEntryId(node.id);
    setEntryTitle('');
    setEntryContent('');
    setEntryType('entry');
    setParentEntryId(node.id);
    setOrderIndex(node.children.length);
  }

  function openEditModal(node: TocNode) {
    setEntryModalMode('edit');
    setEditingEntryId(node.id);
    setEntryTitle(node.title);
    setEntryContent(node.content ?? '');
    setEntryType(node.entryType.toLowerCase() as 'folder' | 'section' | 'entry');
    setParentEntryId(node.parentEntryId ?? '');
    setOrderIndex(node.orderIndex);
  }

  function closeModal() {
    setEntryModalMode(null);
    setEditingEntryId(null);
    setEntryTitle('');
    setEntryContent('');
    setEntryType('entry');
    setParentEntryId('');
    setOrderIndex(0);
  }

  function openGenerateEntriesDialog(trustedDocumentId: string) {
    setGenerateDocumentId(trustedDocumentId);
    setGenerateContentMode('knowledge_compile');
    setGenerateStructureMode('ai_planned');
    setShowGenerateEntriesDialog(true);
  }

  function closeGenerateEntriesDialog() {
    setShowGenerateEntriesDialog(false);
    setGenerateDocumentId(null);
    setGenerateContentMode('knowledge_compile');
    setGenerateStructureMode('ai_planned');
  }

  function openUnlinkDialog(trustedDocumentId: string) {
    setUnlinkTargetDocumentId(trustedDocumentId);
    setShowUnlinkDialog(true);
    setUnlinkPreview(null);
    setUnlinkPreviewLoading(true);
    void previewUnlinkTrustedDocumentFromBook(bookId, trustedDocumentId)
      .then((preview) => {
        setUnlinkPreview(preview);
      })
      .finally(() => {
        setUnlinkPreviewLoading(false);
      });
  }

  function closeUnlinkDialog() {
    setShowUnlinkDialog(false);
    setUnlinkTargetDocumentId(null);
    setUnlinkPreview(null);
    setUnlinkPreviewLoading(false);
  }

  async function handleConfirmGenerateEntries() {
    if (!generateDocumentId) {
      return;
    }

    setBusyDocumentId(generateDocumentId);
    try {
      await createRewriteJob(bookId, {
        trustedDocumentIds: [generateDocumentId],
        includeNewEntries: true,
        contentMode: generateContentMode,
        structureMode: generateStructureMode,
      });
      await refresh();
      closeGenerateEntriesDialog();
      setTab('review');
    } finally {
      setBusyDocumentId(null);
    }
  }

  async function handleRegenerateAllEntries() {
    setBusy(true);
    try {
      await regenerateBookEntries(bookId);
      await refresh();
      setShowRegenerateDialog(false);
      setRegenerateConfirmText('');
      setTab('review');
    } finally {
      setBusy(false);
    }
  }

  async function handleLinkDocument(trustedDocumentId: string) {
    setBusyDocumentId(trustedDocumentId);
    try {
      await linkTrustedDocumentToBook(bookId, trustedDocumentId);
      await refresh();
    } finally {
      setBusyDocumentId(null);
    }
  }

  async function handleUnlinkDocument(trustedDocumentId: string) {
    setBusyDocumentId(trustedDocumentId);
    try {
      await unlinkTrustedDocumentFromBook(bookId, trustedDocumentId);
      await refresh();
      closeUnlinkDialog();
    } finally {
      setBusyDocumentId(null);
    }
  }

  async function handleSaveBookSettings() {
    setSettingsBusy(true);
    try {
      const updated = await updateBook(bookId, {
        publishToReader,
        publishAsKnowledgeBase,
      });
      setBook(updated);
      await refresh();
    } finally {
      setSettingsBusy(false);
    }
  }

  async function handleSaveEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      if (entryModalMode === 'edit' && editingEntryId) {
        await updateTocNode(bookId, editingEntryId, {
          parentEntryId: parentEntryId || null,
          title: entryTitle.trim() || undefined,
          content: entryContent,
          entryType,
          orderIndex,
        });
      } else {
        await createTocNode(bookId, {
          parentEntryId: parentEntryId || undefined,
          entryType,
          title: entryTitle.trim() || 'New Entry',
          content: entryContent,
          orderIndex,
        });
      }
      await refresh();
      closeModal();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteEntry() {
    if (!editingEntryId) return;
    setBusy(true);
    try {
      await deleteTocNode(bookId, editingEntryId);
      await refresh();
      closeModal();
    } finally {
      setBusy(false);
    }
  }

  function toggleEntryExpanded(entryId: string) {
    setExpandedEntryIds((current) => {
      const nextExpanded = current.includes(entryId)
        ? current.filter((id) => id !== entryId)
        : [...current, entryId];
      return nextExpanded;
    });
    if (!entryDetails[entryId]) {
      void loadEntryDetail(entryId);
    }
  }

  async function loadEntryDetail(entryId: string) {
    try {
      setLoadingEntryId(entryId);
      const detail = await getEntry(entryId);
      setEntryDetails((current) => ({ ...current, [entryId]: detail }));
    } finally {
      setLoadingEntryId(null);
    }
  }

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8">
      <Link
        href="/admin"
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-700"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Books
      </Link>

      <div className="flex items-start gap-5">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
          <BookOpen className="w-7 h-7" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{book?.name ?? 'Book'}</h2>
          <p className="mt-2 text-lg text-slate-500">{book?.description || 'No description yet.'}</p>
        </div>
      </div>

      {book?.taskLocked ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-semibold">Task in progress</div>
              <div className="mt-1">
                {book.taskLockReason ?? 'Rewrite jobs are running. Avoid changing structure until they finish.'}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="border-b border-slate-200">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => setTab('entries')}
            className={cn(
              'border-b-2 px-2 pb-4 text-sm font-semibold transition-colors',
              tab === 'entries'
                ? 'border-indigo-500 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700',
            )}
          >
            Entries
          </button>
          <button
            type="button"
            onClick={() => setTab('documents')}
            className={cn(
              'border-b-2 px-2 pb-4 text-sm font-semibold transition-colors',
              tab === 'documents'
                ? 'border-indigo-500 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700',
            )}
          >
            Documents
          </button>
          <button
            type="button"
            onClick={() => setTab('review')}
            className={cn(
              'border-b-2 px-2 pb-4 text-sm font-semibold transition-colors',
              tab === 'review'
                ? 'border-indigo-500 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700',
            )}
          >
            Review Queue
            {pendingReviewCount ? (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                {pendingReviewCount}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={cn(
              'border-b-2 px-2 pb-4 text-sm font-semibold transition-colors',
              tab === 'settings'
                ? 'border-indigo-500 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700',
            )}
          >
            Settings
          </button>
        </div>
      </div>

      {tab === 'entries' ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-xl font-semibold text-slate-900">Entries</h3>
              <p className="mt-1 text-sm text-slate-500">Manage the current table of contents and entry structure.</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={async () => {
                  setBusy(true);
                  try {
                    await reorganizeBookStructure(bookId);
                    await refresh();
                    setTab('review');
                  } finally {
                    setBusy(false);
                  }
                }}
                disabled={interactionLocked}
                className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-700 disabled:opacity-50"
              >
                <Wand2 className="w-4 h-4" />
                Reorganize Structure
              </button>
              <button
                type="button"
                onClick={openCreateRootModal}
                disabled={interactionLocked}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white"
              >
                <Plus className="w-4 h-4" />
                Add New Entry
              </button>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="divide-y divide-slate-100">
              {flatNodes.length === 0 ? (
                <div className="px-5 py-8 text-sm text-slate-400">No entries yet.</div>
              ) : (
                flatNodes.map((node) => {
                  const isExpanded = expandedEntryIds.includes(node.id);
                  const pendingCount = pendingTasksByEntryId.get(node.id) ?? 0;
                  const paragraphCount = countParagraphs(entries, node.id);
                  const pendingParagraphCount = countPendingParagraphs(entries, node.id);
                  const entryDetail = entryDetails[node.id];
                  return (
                    <div key={node.id}>
                      <div
                        className="flex items-center justify-between gap-4 px-5 py-4"
                        style={{ paddingLeft: `${20 + node.depth * 24}px` }}
                      >
                        <div className="min-w-0 flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => toggleEntryExpanded(node.id)}
                            className="rounded-md border border-slate-200 bg-white p-1 text-slate-400 hover:text-slate-600"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900">{node.title}</div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                                {node.entryType}
                              </span>
                              <span>{paragraphCount} published blocks</span>
                              {pendingParagraphCount ? (
                                <span>{pendingParagraphCount} pending blocks</span>
                              ) : null}
                              {node.children.length ? <span>{node.children.length} children</span> : null}
                              {pendingCount ? (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-700">
                                  {pendingCount} pending review
                                </span>
                              ) : (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700">
                                  No pending review
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openCreateChildModal(node)}
                            disabled={interactionLocked}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                          >
                            <FolderPlus className="w-3.5 h-3.5" />
                            Add Child
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(node)}
                            disabled={interactionLocked}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                        </div>
                      </div>
                      {isExpanded ? (
                        <div
                          className="border-t border-slate-100 bg-slate-50/70 px-5 py-4 text-sm text-slate-600"
                          style={{ paddingLeft: `${56 + node.depth * 24}px` }}
                        >
                          <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-start">
                            <div>
                              <div className="text-xs uppercase tracking-[0.14em] text-slate-400">
                                Summary
                              </div>
                              <div className="mt-2 text-slate-600">
                                {node.content?.trim() ? (
                                  <RichContent content={node.content} className="prose-sm" />
                                ) : (
                                  'No summary yet.'
                                )}
                              </div>
                            </div>
                            <div className="text-xs text-slate-400 md:text-right">
                              <div>Order {node.orderIndex}</div>
                              <div className="mt-1 font-mono">{node.id.slice(0, 8)}</div>
                            </div>
                          </div>
                          <div className="mt-5">
                            <div className="text-xs uppercase tracking-[0.14em] text-slate-400">
                              Paragraph Blocks
                            </div>
                            {loadingEntryId === node.id && !entryDetail ? (
                              <div className="mt-3 text-sm text-slate-400">Loading paragraphs...</div>
                            ) : entryDetail?.paragraphs.length ? (
                              <div className="mt-3 space-y-3">
                                {entryDetail.paragraphs.map((paragraph, index) => (
                                  <div
                                    key={paragraph.versionId}
                                    className="rounded-xl border border-slate-200 bg-white px-4 py-4"
                                  >
                                    <div className="flex items-center justify-between gap-3">
                                      <div className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                                        Paragraph {index + 1}
                                      </div>
                                      <div className="text-xs text-slate-400">
                                        {paragraph.blockType.toLowerCase()}
                                      </div>
                                    </div>
                                    <div className="mt-3 text-slate-700">
                                      {paragraph.blockType === 'IMAGE' ? (
                                        <AdminImageBlock content={paragraph.content} />
                                      ) : (
                                        <RichContent content={paragraph.content} className="prose-sm" />
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="mt-3 text-sm text-slate-400">No published paragraph blocks yet.</div>
                            )}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      ) : null}

      {tab === 'documents' ? (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <div className="text-lg font-semibold text-slate-900">Linked Trusted Documents</div>
            </div>
            <div className="overflow-x-auto">
              {linkedTrustedDocuments.length === 0 ? (
                <div className="px-5 py-8 text-sm text-slate-400">No trusted documents linked to this book yet.</div>
              ) : (
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                    <tr>
                      <th className="px-4 py-3 text-left">Document</th>
                      <th className="px-4 py-3 text-left">Stage</th>
                      <th className="px-4 py-3 text-left">Generation</th>
                      <th className="px-4 py-3 text-left">Usage</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                {linkedTrustedDocuments.map((document) => {
                  const source = sourceAssets.find((asset) => asset.id === document.sourceAssetId);
                  const canGenerateEntries =
                    !document.generatedEntryCount && !document.touchedEntryCount;
                  const canRetryGenerate = document.latestRewriteJobStatus === 'FAILED';
                  return (
                    <tr key={document.id} className="align-top">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{document.title}</div>
                        <div className="mt-1 text-xs text-slate-500">
                          {source?.originalFilename ?? source?.originUri ?? 'No source metadata'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {document.pipelineStage
                          ? PIPELINE_STAGE_LABELS[document.pipelineStage] ?? document.pipelineStage
                          : '-'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {document.latestRewriteStrategyLabel ?? '-'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {(document.generatedEntryCount ?? 0)} generated · {(document.touchedEntryCount ?? 0)} touched
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <Link
                            href={`/documents/${document.id}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700"
                            title="View trusted document"
                          >
                            <FileText className="h-4 w-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => openUnlinkDialog(document.id)}
                            disabled={busyDocumentId === document.id || interactionLocked}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 disabled:opacity-50"
                            title="Remove from book"
                          >
                            <Unlink2 className="h-4 w-4" />
                          </button>
                          {canGenerateEntries || canRetryGenerate ? (
                            <button
                              onClick={() => openGenerateEntriesDialog(document.id)}
                              disabled={busyDocumentId === document.id || !document.isActive || interactionLocked}
                              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                            >
                              <Sparkles className="w-4 h-4" />
                              {canRetryGenerate ? 'Retry Generate' : 'Generate Entries'}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <div className="text-lg font-semibold text-slate-900">Document Pool</div>
              <p className="mt-1 text-sm text-slate-500">Approved trusted documents can be linked into this book.</p>
            </div>
            <div className="overflow-x-auto">
              {availableRewriteDocuments.length === 0 ? (
                <div className="px-5 py-8 text-sm text-slate-400">No additional approved trusted documents are available.</div>
              ) : (
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                    <tr>
                      <th className="px-4 py-3 text-left">Document</th>
                      <th className="px-4 py-3 text-left">Stage</th>
                      <th className="px-4 py-3 text-left">Generation</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                {availableRewriteDocuments.map((document) => (
                    <tr key={document.id} className="align-top">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{document.title}</div>
                        <div className="mt-1 text-xs text-slate-500">
                          {document.fragmentCount ?? 0} fragments
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {document.pipelineStage
                          ? PIPELINE_STAGE_LABELS[document.pipelineStage] ?? document.pipelineStage
                          : '-'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {document.latestRewriteStrategyLabel ?? '-'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <Link
                            href={`/documents/${document.id}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700"
                            title="View trusted document"
                          >
                            <FileText className="h-4 w-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleLinkDocument(document.id)}
                            disabled={busyDocumentId === document.id || interactionLocked}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white disabled:opacity-50"
                            title="Link to book"
                          >
                            <Link2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-rose-200 bg-rose-50/70 p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-rose-900">Danger Zone</div>
                <div className="mt-1 text-sm text-rose-700">
                  Regenerate all entries from linked documents. This may change titles, hierarchy, and existing generated structure.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRegenerateDialog(true)}
                disabled={linkedTrustedDocuments.length === 0 || interactionLocked}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 py-2.5 text-sm font-medium text-rose-700 disabled:opacity-50"
              >
                <RefreshCcw className="h-4 w-4" />
                Regenerate Entries
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {tab === 'review' ? (
        <div className="space-y-4">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">Review Queue</h3>
            <p className="mt-1 text-sm text-slate-500">Review rewrite candidates for this book only.</p>
          </div>
          <ReviewQueue tasks={reviewTasks} onChange={refresh} />
        </div>
      ) : null}

      {tab === 'settings' ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Book Settings</h3>
              <p className="mt-1 text-sm text-slate-500">
                Control whether this book is visible in Reader and whether it is published as a queryable knowledge base.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSaveBookSettings}
              disabled={settingsBusy}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {settingsBusy ? 'Saving...' : 'Save Settings'}
            </button>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <input
                type="checkbox"
                checked={publishToReader}
                onChange={(event) => setPublishToReader(event.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <div>
                <div className="text-sm font-medium text-slate-900">Publish to Reader</div>
                <div className="mt-1 text-sm text-slate-500">
                  Show this book in the reader-side knowledge interface.
                </div>
              </div>
            </label>
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <input
                type="checkbox"
                checked={publishAsKnowledgeBase}
                onChange={(event) => setPublishAsKnowledgeBase(event.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <div>
                <div className="text-sm font-medium text-slate-900">Publish as Knowledge Base</div>
                <div className="mt-1 text-sm text-slate-500">
                  Expose this book to external query services and future MCP or API integrations.
                </div>
              </div>
            </label>
          </div>

          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4">
            <div className="text-sm font-medium text-slate-900">Knowledge Base Access</div>
            <div className="mt-2 text-sm text-slate-500">
              {publishAsKnowledgeBase
                ? 'This book will be exposed through the read-only knowledge base APIs and the preview page below.'
                : 'Enable “Publish as Knowledge Base” and save to expose this book through the read-only knowledge base APIs.'}
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href={`/knowledge-bases/${bookId}`}
                className={cn(
                  'inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium',
                  publishAsKnowledgeBase
                    ? 'bg-indigo-600 text-white'
                    : 'cursor-not-allowed bg-slate-200 text-slate-400',
                )}
                aria-disabled={!publishAsKnowledgeBase}
                onClick={(event) => {
                  if (!publishAsKnowledgeBase) {
                    event.preventDefault();
                  }
                }}
              >
                <ExternalLink className="h-4 w-4" />
                Open Preview
              </Link>
              <a
                href={`http://localhost:3000/api/knowledge-bases/${bookId}`}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  'inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium',
                  publishAsKnowledgeBase
                    ? 'border-slate-300 bg-white text-slate-700'
                    : 'pointer-events-none border-slate-200 bg-slate-100 text-slate-400',
                )}
              >
                <Link2 className="h-4 w-4" />
                Open API
              </a>
            </div>
          </div>
        </section>
      ) : null}

      {entryModalMode ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-6">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <div className="text-lg font-semibold text-slate-900">
                  {entryModalMode === 'edit'
                    ? 'Edit Entry'
                    : entryModalMode === 'create-child'
                      ? 'Add Child Entry'
                      : 'Add New Entry'}
                </div>
                <div className="mt-1 text-sm text-slate-500">
                  Update the entry metadata and summary.
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg border border-slate-300 p-2 text-slate-500 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="space-y-4 px-6 py-5">
              <input
                value={entryTitle}
                onChange={(event) => setEntryTitle(event.target.value)}
                placeholder="Entry title"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500"
              />
              <div className="grid gap-4 md:grid-cols-2">
                <select
                  value={entryType}
                  onChange={(event) => setEntryType(event.target.value as 'folder' | 'section' | 'entry')}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500 bg-white"
                >
                  <option value="folder">Folder</option>
                  <option value="section">Section</option>
                  <option value="entry">Entry</option>
                </select>
                <input
                  type="number"
                  value={orderIndex}
                  onChange={(event) => setOrderIndex(Number(event.target.value || 0))}
                  placeholder="Order index"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500"
                />
              </div>
              <select
                value={parentEntryId}
                onChange={(event) => setParentEntryId(event.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500 bg-white"
              >
                <option value="">No parent (root)</option>
                {availableParents.map((node) => (
                  <option key={node.id} value={node.id}>
                    {node.title}
                  </option>
                ))}
              </select>
              <textarea
                value={entryContent}
                onChange={(event) => setEntryContent(event.target.value)}
                placeholder="Summary / content"
                rows={8}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500 resize-y"
              />
              <div className="flex items-center justify-between gap-3 pt-2">
                <div>
                  {entryModalMode === 'edit' ? (
                    <button
                      type="button"
                      onClick={handleDeleteEntry}
                      disabled={busy}
                      className="inline-flex items-center gap-2 rounded-xl bg-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete
                    </button>
                  ) : null}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    {entryModalMode === 'edit' ? 'Save Entry' : 'Create Entry'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {showGenerateEntriesDialog ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-6">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <div className="text-lg font-semibold text-slate-900">Generate Entries</div>
                <div className="mt-1 text-sm text-slate-500">
                  选择内容整理方式和目录生成方式。
                  {activeGenerateDocument ? ` 当前文档：${activeGenerateDocument.title}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={closeGenerateEntriesDialog}
                className="rounded-lg border border-slate-300 p-2 text-slate-500 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-6 px-6 py-5">
              <section className="space-y-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">内容整理方式</div>
                  <div className="mt-1 text-sm text-slate-500">
                    选择是否进行知识化改写，或尽量保留原文表达。
                  </div>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      setGenerateContentMode('knowledge_compile');
                      setGenerateStructureMode((current) =>
                        current === 'single_entry' ? 'ai_planned' : current,
                      );
                    }}
                    className={cn(
                      'rounded-2xl border px-4 py-4 text-left transition-colors',
                      generateContentMode === 'knowledge_compile'
                        ? 'border-indigo-500 bg-indigo-50'
                        : 'border-slate-200 bg-white hover:border-slate-300',
                    )}
                  >
                    <div className="text-sm font-semibold text-slate-900">知识编纂</div>
                    <div className="mt-1 text-sm text-slate-500">
                      AI 会重组和改写内容，生成更适合知识库阅读的词条。
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGenerateContentMode('source_preserving');
                      setGenerateStructureMode((current) =>
                        current === 'ai_planned' ? 'source_headings' : current,
                      );
                    }}
                    className={cn(
                      'rounded-2xl border px-4 py-4 text-left transition-colors',
                      generateContentMode === 'source_preserving'
                        ? 'border-indigo-500 bg-indigo-50'
                        : 'border-slate-200 bg-white hover:border-slate-300',
                    )}
                  >
                    <div className="text-sm font-semibold text-slate-900">原文整理</div>
                    <div className="mt-1 text-sm text-slate-500">
                      尽量保留原文表达，只做结构整理、格式规范和内容分段。
                    </div>
                  </button>
                </div>
              </section>

              <section className="space-y-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">目录生成方式</div>
                  <div className="mt-1 text-sm text-slate-500">
                    选择 entry 的拆分策略。不同策略会影响 entry 数量、标题和正文组织方式。
                  </div>
                </div>
                <div className="grid gap-3">
                  {generateContentMode === 'knowledge_compile' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setGenerateStructureMode('ai_planned')}
                        className={cn(
                          'rounded-2xl border px-4 py-4 text-left transition-colors',
                          generateStructureMode === 'ai_planned'
                            ? 'border-indigo-500 bg-indigo-50'
                            : 'border-slate-200 bg-white hover:border-slate-300',
                        )}
                      >
                        <div className="text-sm font-semibold text-slate-900">智能拆分</div>
                        <div className="mt-1 text-sm text-slate-500">
                          由 AI 判断应拆成几个 entries，并生成标题与摘要。
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setGenerateStructureMode('source_headings')}
                        className={cn(
                          'rounded-2xl border px-4 py-4 text-left transition-colors',
                          generateStructureMode === 'source_headings'
                            ? 'border-indigo-500 bg-indigo-50'
                            : 'border-slate-200 bg-white hover:border-slate-300',
                        )}
                      >
                        <div className="text-sm font-semibold text-slate-900">按原文标题拆分</div>
                        <div className="mt-1 text-sm text-slate-500">
                          以原文一二三级标题为基础生成 entries，再进行知识化改写。
                        </div>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setGenerateStructureMode('source_headings')}
                        className={cn(
                          'rounded-2xl border px-4 py-4 text-left transition-colors',
                          generateStructureMode === 'source_headings'
                            ? 'border-indigo-500 bg-indigo-50'
                            : 'border-slate-200 bg-white hover:border-slate-300',
                        )}
                      >
                        <div className="text-sm font-semibold text-slate-900">按原文标题拆分</div>
                        <div className="mt-1 text-sm text-slate-500">
                          以原文标题生成 entries，正文尽量保留原文表达，只做格式整理。
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setGenerateStructureMode('single_entry')}
                        className={cn(
                          'rounded-2xl border px-4 py-4 text-left transition-colors',
                          generateStructureMode === 'single_entry'
                            ? 'border-indigo-500 bg-indigo-50'
                            : 'border-slate-200 bg-white hover:border-slate-300',
                        )}
                      >
                        <div className="text-sm font-semibold text-slate-900">单篇导入</div>
                        <div className="mt-1 text-sm text-slate-500">
                          整篇文档生成一个 entry，尽量保留原文结构与表达。
                        </div>
                      </button>
                    </>
                  )}
                </div>
              </section>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={closeGenerateEntriesDialog}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmGenerateEntries}
                disabled={!generateDocumentId || interactionLocked || busyDocumentId === generateDocumentId}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {busyDocumentId === generateDocumentId ? 'Queueing...' : 'Generate'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showRegenerateDialog ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-6">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="border-b border-slate-200 px-6 py-4">
              <div className="text-lg font-semibold text-slate-900">Regenerate All Entries</div>
              <div className="mt-1 text-sm text-slate-500">
                This will queue regeneration for each linked trusted document. Entry titles and structure may change.
              </div>
            </div>
            <div className="space-y-4 px-6 py-5">
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                Type <span className="font-semibold">Regenerate</span> to confirm.
              </div>
              <input
                value={regenerateConfirmText}
                onChange={(event) => setRegenerateConfirmText(event.target.value)}
                placeholder="Regenerate"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-rose-400"
              />
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={() => {
                  setShowRegenerateDialog(false);
                  setRegenerateConfirmText('');
                }}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRegenerateAllEntries}
                disabled={regenerateConfirmText !== 'Regenerate' || interactionLocked}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
              >
                <RefreshCcw className="h-4 w-4" />
                {busy ? 'Queueing...' : 'Confirm Regenerate'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showUnlinkDialog && unlinkTargetDocumentId ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-6">
          <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="border-b border-slate-200 px-6 py-4">
              <div className="text-lg font-semibold text-slate-900">Remove Document from Book</div>
              <div className="mt-1 text-sm text-slate-500">
                解除绑定后，会同步清理这本书中仅依赖该文档生成的内容。
              </div>
            </div>
            <div className="space-y-3 overflow-y-auto px-6 py-5 text-sm text-slate-600">
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">
                <div className="font-medium">将执行以下操作：</div>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>如果某个 entry 只来自这份文档，将直接删除该 entry 及其 paragraph blocks。</li>
                  <li>如果某个 entry 同时来自多份文档，会保留 entry 本身。</li>
                  <li>其中只来自当前文档的 paragraph block 会被删除。</li>
                  <li>同时引用多份文档的 paragraph block 会移除当前出处，并重新进入待审核。</li>
                </ul>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <div className="text-sm font-medium text-slate-900">预计影响</div>
                {unlinkPreviewLoading ? (
                  <div className="mt-2 text-sm text-slate-500">Calculating impact...</div>
                ) : unlinkPreview ? (
                  <div className="mt-3 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-slate-200 bg-white px-3 py-3">
                        <div className="text-xs uppercase tracking-[0.12em] text-slate-400">Delete Entries</div>
                        <div className="mt-1 text-lg font-semibold text-slate-900">
                          {unlinkPreview.deletedEntryCount}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white px-3 py-3">
                        <div className="text-xs uppercase tracking-[0.12em] text-slate-400">Delete Blocks</div>
                        <div className="mt-1 text-lg font-semibold text-slate-900">
                          {unlinkPreview.deletedBlockCount}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white px-3 py-3">
                        <div className="text-xs uppercase tracking-[0.12em] text-slate-400">Re-review Blocks</div>
                        <div className="mt-1 text-lg font-semibold text-slate-900">
                          {unlinkPreview.reauditBlockCount}
                        </div>
                      </div>
                    </div>
                    <div className="max-h-72 overflow-auto rounded-xl border border-slate-200 bg-white">
                      <table className="min-w-full divide-y divide-slate-200 text-sm">
                        <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                          <tr>
                            <th className="px-4 py-3 text-left">Entry</th>
                            <th className="px-4 py-3 text-left">Delete Entry</th>
                            <th className="px-4 py-3 text-right">Delete Blocks</th>
                            <th className="px-4 py-3 text-right">Re-review Blocks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {unlinkPreview.entryImpacts.length ? (
                            unlinkPreview.entryImpacts.map((impact) => (
                              <tr key={impact.entryId}>
                                <td className="px-4 py-3 font-medium text-slate-900">{impact.entryTitle}</td>
                                <td className="px-4 py-3 text-slate-600">
                                  {impact.deletedEntry ? 'Yes' : 'No'}
                                </td>
                                <td className="px-4 py-3 text-right text-slate-700">
                                  {impact.deletedBlockCount}
                                </td>
                                <td className="px-4 py-3 text-right text-slate-700">
                                  {impact.reauditBlockCount}
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={4} className="px-4 py-6 text-center text-sm text-slate-400">
                                No entry impact detected.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 text-sm text-slate-500">No impact preview available.</div>
                )}
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={closeUnlinkDialog}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleUnlinkDocument(unlinkTargetDocumentId)}
                disabled={busyDocumentId === unlinkTargetDocumentId || interactionLocked}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
              >
                <Unlink2 className="h-4 w-4" />
                {busyDocumentId === unlinkTargetDocumentId ? 'Removing...' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function flattenToc(nodes: TocNode[]): TocNode[] {
  const output: TocNode[] = [];
  for (const node of nodes) {
    output.push(node);
    output.push(...flattenToc(node.children));
  }
  return output;
}

function flattenTocWithDepth(
  nodes: TocNode[],
  depth = 0,
): Array<TocNode & { depth: number }> {
  const output: Array<TocNode & { depth: number }> = [];
  for (const node of nodes) {
    output.push({ ...node, depth });
    output.push(...flattenTocWithDepth(node.children, depth + 1));
  }
  return output;
}

function findNodeById(nodes: TocNode[], id: string): TocNode | null {
  for (const node of nodes) {
    if (node.id === id) {
      return node;
    }
    const nested = findNodeById(node.children, id);
    if (nested) {
      return nested;
    }
  }
  return null;
}

function countParagraphs(entries: EntrySummary[], entryId: string) {
  return entries.find((entry) => entry.id === entryId)?.paragraphCount ?? 0;
}

function countPendingParagraphs(entries: EntrySummary[], entryId: string) {
  return entries.find((entry) => entry.id === entryId)?.pendingParagraphCount ?? 0;
}

function AdminImageBlock({ content }: { content: string }) {
  try {
    const parsed = JSON.parse(content) as {
      trustedDocumentId?: string;
      artifactId?: string;
      alt?: string;
      caption?: string | null;
    };

    if (!parsed.trustedDocumentId || !parsed.artifactId) {
      return <div className="text-sm text-slate-400">Invalid image block.</div>;
    }

    return (
      <figure className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
        <img
          src={getTrustedDocumentArtifactUrl(parsed.trustedDocumentId, parsed.artifactId)}
          alt={parsed.alt ?? 'Document image'}
          className="w-full rounded-xl border border-slate-200 bg-white"
        />
        {parsed.caption ? (
          <figcaption className="mt-3 text-sm text-slate-500">{parsed.caption}</figcaption>
        ) : null}
      </figure>
    );
  } catch {
    return <div className="text-sm text-slate-400">Invalid image block.</div>;
  }
}
