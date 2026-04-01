'use client';

import { useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  CheckSquare,
  FolderPlus,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  createBook,
  createRewriteJob,
  createTocNode,
  deleteTocNode,
  linkTrustedDocumentToBook,
  unlinkTrustedDocumentFromBook,
  updateTocNode,
  type BookSummary,
  type EntrySummary,
  type SourceAssetSummary,
  type TocNode,
  type TrustedDocumentSummary,
} from '../../lib/api';
import { cn } from '../../lib/utils';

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

export function BooksManager({
  books,
  selectedBookId,
  entries,
  toc,
  sourceAssets,
  trustedDocuments,
  linkedTrustedDocumentIds,
  onSelectBook,
  onRefresh,
}: {
  books: BookSummary[];
  selectedBookId: string | null;
  entries: EntrySummary[];
  toc: TocNode[];
  sourceAssets: SourceAssetSummary[];
  trustedDocuments: TrustedDocumentSummary[];
  linkedTrustedDocumentIds: string[];
  onSelectBook: (id: string) => void;
  onRefresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [bookName, setBookName] = useState('');
  const [bookDescription, setBookDescription] = useState('');
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [entryTitle, setEntryTitle] = useState('');
  const [entryContent, setEntryContent] = useState('');
  const [entryType, setEntryType] = useState<'folder' | 'section' | 'entry'>('entry');
  const [parentEntryId, setParentEntryId] = useState<string>('');
  const [orderIndex, setOrderIndex] = useState(0);
  const [busyDocumentId, setBusyDocumentId] = useState<string | null>(null);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);

  const selectedBook = books.find((book) => book.id === selectedBookId) ?? null;
  const selectedEntry = entries.find((entry) => entry.id === selectedEntryId) ?? null;
  const selectedNode = selectedEntryId ? findNodeById(toc, selectedEntryId) : null;
  const flatNodes = flattenToc(toc);
  const selectedNodeDescendants = selectedNode
    ? new Set(flattenToc(selectedNode.children).map((node) => node.id))
    : new Set<string>();
  const availableParents = flatNodes.filter(
    (node) => node.id !== selectedEntryId && !selectedNodeDescendants.has(node.id),
  );
  const approvedTrustedDocuments = trustedDocuments.filter(
    (document) => document.status === 'APPROVED' && document.isActive,
  );
  const linkedTrustedDocuments = approvedTrustedDocuments.filter((document) =>
    linkedTrustedDocumentIds.includes(document.id),
  );
  const selectedRewriteDocuments = linkedTrustedDocuments.filter((document) =>
    selectedDocumentIds.includes(document.id),
  );
  const unselectedLinkedDocuments = linkedTrustedDocuments.filter(
    (document) => !selectedDocumentIds.includes(document.id),
  );
  const availableRewriteDocuments = approvedTrustedDocuments.filter(
    (document) => !linkedTrustedDocumentIds.includes(document.id),
  );

  useEffect(() => {
    const flattened = flattenToc(toc);
    if (!selectedEntryId && flattened[0]) {
      const first = flattened[0];
      setSelectedEntryId(first.id);
      setEntryTitle(first.title);
      setEntryContent(first.content ?? '');
      setEntryType(first.entryType.toLowerCase() as 'folder' | 'section' | 'entry');
      setParentEntryId(first.parentEntryId ?? '');
      setOrderIndex(first.orderIndex);
      return;
    }

    if (!selectedEntry && selectedEntryId) {
      setSelectedEntryId(null);
      setEntryTitle('');
      setEntryContent('');
      setEntryType('entry');
      setParentEntryId('');
      setOrderIndex(0);
    }
  }, [entries, selectedEntry, selectedEntryId, toc]);

  useEffect(() => {
    const linkedDocumentIdSet = new Set(linkedTrustedDocumentIds);
    setSelectedDocumentIds((current) => {
      const next = current.filter((id) => linkedDocumentIdSet.has(id));
      return next.length === current.length ? current : next;
    });
  }, [linkedTrustedDocumentIds]);

  async function handleCreateBook(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bookName.trim()) return;
    setBusy(true);
    try {
      await createBook({
        name: bookName.trim(),
        description: bookDescription.trim() || undefined,
      });
      setBookName('');
      setBookDescription('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRunRewriteForDocument(trustedDocumentId: string) {
    if (!selectedBookId) return;
    setBusyDocumentId(trustedDocumentId);
    try {
      await createRewriteJob(selectedBookId, {
        trustedDocumentIds: [trustedDocumentId],
        includeNewEntries: true,
      });
      await onRefresh();
    } finally {
      setBusyDocumentId(null);
    }
  }

  async function handleRunRewriteForSelection() {
    if (!selectedBookId || selectedDocumentIds.length === 0) return;
    setBusy(true);
    try {
      await createRewriteJob(selectedBookId, {
        trustedDocumentIds: selectedDocumentIds,
        includeNewEntries: true,
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  function toggleDocumentSelection(trustedDocumentId: string, shouldSelect: boolean) {
    setSelectedDocumentIds((current) => {
      if (shouldSelect) {
        return current.includes(trustedDocumentId) ? current : [...current, trustedDocumentId];
      }

      return current.filter((id) => id !== trustedDocumentId);
    });
  }

  async function handleLinkDocument(trustedDocumentId: string) {
    if (!selectedBookId) return;
    setBusyDocumentId(trustedDocumentId);
    try {
      await linkTrustedDocumentToBook(selectedBookId, trustedDocumentId);
      await onRefresh();
    } finally {
      setBusyDocumentId(null);
    }
  }

  async function handleUnlinkDocument(trustedDocumentId: string) {
    if (!selectedBookId) return;
    setBusyDocumentId(trustedDocumentId);
    try {
      await unlinkTrustedDocumentFromBook(selectedBookId, trustedDocumentId);
      await onRefresh();
    } finally {
      setBusyDocumentId(null);
    }
  }

  async function handleSaveEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedBookId || !selectedEntryId) return;
    setBusy(true);
    try {
      await updateTocNode(selectedBookId, selectedEntryId, {
        parentEntryId: parentEntryId || null,
        title: entryTitle.trim() || undefined,
        content: entryContent,
        entryType,
        orderIndex,
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateEntry(kind: 'root' | 'child') {
    if (!selectedBookId) return;
    setBusy(true);
    try {
      const siblingOrder =
        kind === 'root'
          ? toc.length
          : findNodeById(toc, selectedEntryId ?? '')?.children.length ?? 0;

      await createTocNode(selectedBookId, {
        parentEntryId: kind === 'child' ? selectedEntryId ?? undefined : undefined,
        entryType: 'entry',
        title: kind === 'child' ? 'New Child Entry' : 'New Root Entry',
        content: '',
        orderIndex: siblingOrder,
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteEntry() {
    if (!selectedBookId || !selectedEntryId) return;
    setBusy(true);
    try {
      await deleteTocNode(selectedBookId, selectedEntryId);
      setSelectedEntryId(null);
      setEntryTitle('');
      setEntryContent('');
      setEntryType('entry');
      setParentEntryId('');
      setOrderIndex(0);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Books</h2>
          <p className="text-slate-500 mt-1">
            Books bind trusted documents first; entries are generated or updated from them.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleCreateBook}
        className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 grid gap-4 md:grid-cols-[1fr_1fr_auto]"
      >
        <input
          value={bookName}
          onChange={(event) => setBookName(event.target.value)}
          placeholder="Book name"
          className="px-3 py-2 rounded-lg border border-slate-300 outline-none focus:border-indigo-500"
        />
        <input
          value={bookDescription}
          onChange={(event) => setBookDescription(event.target.value)}
          placeholder="Description"
          className="px-3 py-2 rounded-lg border border-slate-300 outline-none focus:border-indigo-500"
        />
        <button
          type="submit"
          disabled={busy}
          className="flex items-center justify-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors text-sm font-medium shadow-sm disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          New Book
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-[320px_1fr] gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {books.map((book, index) => (
            <button
              key={book.id}
              onClick={() => onSelectBook(book.id)}
              className={cn(
                'w-full px-5 py-4 text-left flex items-center justify-between hover:bg-slate-50 transition-colors',
                index !== books.length - 1 && 'border-b border-slate-100',
                selectedBookId === book.id && 'bg-indigo-50',
              )}
            >
              <div>
                <div className="font-medium text-slate-900">{book.name}</div>
                <div className="text-sm text-slate-500 line-clamp-2">{book.description}</div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300" />
            </button>
          ))}
        </div>

        <div className="space-y-6">
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <div className="text-sm uppercase tracking-[0.18em] text-slate-400 font-semibold">
                Selected Book
              </div>
              <div className="text-lg font-semibold text-slate-900 mt-1">
                {selectedBook?.name ?? 'Choose a book'}
              </div>
              <p className="text-sm text-slate-500 mt-2">
                Start with trusted documents. Documents are ingested in the Documents page; here you choose which trusted documents to compile into entries.
              </p>
            </div>
            <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-4 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-slate-900">Rewrite selection</div>
                  <div className="text-sm text-slate-500 mt-1">
                    Books do not upload files. Choose approved trusted documents from the
                    system pool for this rewrite run.
                  </div>
                </div>
                <button
                  onClick={handleRunRewriteForSelection}
                  disabled={!selectedBookId || selectedDocumentIds.length === 0 || busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  <CheckSquare className="w-4 h-4" />
                  Rewrite Selected
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedRewriteDocuments.length === 0 ? (
                  <span className="text-sm text-slate-400">
                    No trusted documents selected yet.
                  </span>
                ) : (
                  selectedRewriteDocuments.map((document) => (
                    <button
                      key={document.id}
                      type="button"
                      onClick={() => toggleDocumentSelection(document.id, false)}
                      className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700"
                    >
                      <span>{document.title}</span>
                      <span className="text-indigo-400">×</span>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {linkedTrustedDocuments.length === 0 ? (
                <div className="px-5 py-8 text-sm text-slate-400">
                  No trusted documents linked to this book yet.
                </div>
              ) : (
                unselectedLinkedDocuments.concat(selectedRewriteDocuments).map((document) => {
                  const source = sourceAssets.find((asset) => asset.id === document.sourceAssetId);
                  const isSelected = selectedDocumentIds.includes(document.id);
                  return (
                    <div key={document.id} className="px-5 py-4 flex items-start justify-between gap-6">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-slate-900">{document.title}</span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {document.status}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {document.documentType}
                          </span>
                          {document.hasBeenUsed ? (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                              used
                            </span>
                          ) : (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                              unused
                            </span>
                          )}
                        </div>
                        <div className="mt-2 text-sm text-slate-500">
                          {source?.originalFilename ?? source?.originUri ?? 'No source metadata'}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={cn(
                              'rounded-full px-2 py-1 font-medium',
                              document.isReadyForRewrite
                                ? 'bg-indigo-100 text-indigo-700'
                                : 'bg-slate-100 text-slate-600',
                            )}
                          >
                            {document.isReadyForRewrite ? 'Rewrite ready' : 'Not ready'}
                          </span>
                          {document.pipelineStage ? (
                            <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-600">
                              {PIPELINE_STAGE_LABELS[document.pipelineStage] ?? document.pipelineStage}
                            </span>
                          ) : null}
                          <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-600">
                            {document.fragmentCount ?? 0} fragments
                          </span>
                        </div>
                        <div className="mt-2 flex items-center gap-4 text-xs text-slate-400 flex-wrap">
                          <span>{document.usedEntryCount ?? 0} cited entries</span>
                          <span>{document.usedParagraphCount ?? 0} paragraph bindings</span>
                          <span>
                            analysis:{' '}
                            <strong className="text-slate-600">
                              {document.latestAnalysisJobStatus ?? 'not-run'}
                            </strong>
                          </span>
                          <span>
                            rewrite:{' '}
                            <strong className="text-slate-600">
                              {document.latestRewriteJobStatus ?? 'not-run'}
                            </strong>
                          </span>
                          <span>{document.touchedEntryCount ?? 0} entries touched</span>
                        </div>
                        {document.generatedEntries?.length ? (
                          <div className="mt-3">
                            <div className="text-[11px] uppercase tracking-[0.12em] text-slate-400">
                              Generated entries
                            </div>
                            <div className="mt-2 flex flex-wrap gap-2">
                              {document.generatedEntries.slice(0, 6).map((entry) => (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-700"
                                  key={entry.id}
                                  title={
                                    entry.hasApprovedContent
                                      ? `${entry.approvedParagraphCount ?? 0} approved paragraphs`
                                      : `${entry.pendingParagraphCount ?? 0} pending paragraphs`
                                  }
                                >
                                  <BookOpen className="w-3 h-3" />
                                  {entry.title}
                                  {entry.pendingParagraphCount ? ` (${entry.pendingParagraphCount} pending)` : ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : null}
                        {document.updatedEntries?.length ? (
                          <div className="mt-3">
                            <div className="text-[11px] uppercase tracking-[0.12em] text-slate-400">
                              Updated entries
                            </div>
                            <div className="mt-2 flex flex-wrap gap-2">
                              {document.updatedEntries.slice(0, 6).map((entry) => (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs text-indigo-700"
                                  key={entry.id}
                                  title={
                                    entry.hasApprovedContent
                                      ? `${entry.approvedParagraphCount ?? 0} approved paragraphs`
                                      : `${entry.pendingParagraphCount ?? 0} pending paragraphs`
                                  }
                                >
                                  <BookOpen className="w-3 h-3" />
                                  {entry.title}
                                  {entry.pendingParagraphCount ? ` (${entry.pendingParagraphCount} pending)` : ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : null}
                        {document.relatedEntries?.length ? (
                          <div className="mt-3">
                            <div className="text-[11px] uppercase tracking-[0.12em] text-slate-400">
                              All touched entries
                            </div>
                            <div className="mt-2 flex flex-wrap gap-2">
                              {document.relatedEntries.slice(0, 6).map((entry) => (
                              <span
                                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600"
                                key={entry.id}
                                title={
                                  entry.hasApprovedContent
                                    ? `${entry.approvedParagraphCount ?? 0} approved paragraphs`
                                    : `${entry.pendingParagraphCount ?? 0} pending paragraphs`
                                }
                              >
                                <BookOpen className="w-3 h-3" />
                                {entry.title}
                                {entry.pendingParagraphCount ? ` (${entry.pendingParagraphCount} pending)` : ''}
                              </span>
                            ))}
                            </div>
                          </div>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleUnlinkDocument(document.id)}
                          disabled={busyDocumentId === document.id}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleDocumentSelection(document.id, !isSelected)}
                          className={cn(
                            'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium',
                            isSelected
                              ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                              : 'bg-white text-slate-700 border border-slate-300',
                          )}
                        >
                          <CheckSquare className="w-4 h-4" />
                          {isSelected ? 'Selected' : 'Select'}
                        </button>
                        <button
                          onClick={() => handleRunRewriteForDocument(document.id)}
                          disabled={busyDocumentId === document.id || !document.isActive}
                          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                        >
                          <Sparkles className="w-4 h-4" />
                          Rewrite This Doc
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <div className="text-sm uppercase tracking-[0.18em] text-slate-400 font-semibold">
                Document Pool
              </div>
              <div className="text-lg font-semibold text-slate-900 mt-1">
                Available trusted documents
              </div>
              <p className="text-sm text-slate-500 mt-2">
                Approved documents live in the system pool first. Link them to this book before
                running rewrite.
              </p>
            </div>

            <div className="divide-y divide-slate-100">
              {availableRewriteDocuments.length === 0 ? (
                <div className="px-5 py-8 text-sm text-slate-400">
                  No additional approved trusted documents are available in the pool.
                </div>
              ) : (
                availableRewriteDocuments.map((document) => {
                  const source = sourceAssets.find((asset) => asset.id === document.sourceAssetId);
                  return (
                    <div key={document.id} className="px-5 py-4 flex items-start justify-between gap-6">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-slate-900">{document.title}</span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {document.documentType}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                            pool
                          </span>
                        </div>
                        <div className="mt-2 text-sm text-slate-500">
                          {source?.originalFilename ?? source?.originUri ?? 'No source metadata'}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={cn(
                              'rounded-full px-2 py-1 font-medium',
                              document.isReadyForRewrite
                                ? 'bg-indigo-100 text-indigo-700'
                                : 'bg-slate-100 text-slate-600',
                            )}
                          >
                            {document.isReadyForRewrite ? 'Ready to link & rewrite' : 'Not ready yet'}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-600">
                            {document.fragmentCount ?? 0} fragments
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-600">
                            {PIPELINE_STAGE_LABELS[document.pipelineStage ?? ''] ?? document.pipelineStage ?? 'unknown'}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleLinkDocument(document.id)}
                        disabled={!selectedBookId || busyDocumentId === document.id}
                        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                      >
                        Link to Book
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <div className="text-sm uppercase tracking-[0.18em] text-slate-400 font-semibold">
                  Entry Structure
                </div>
                <div className="text-lg font-semibold text-slate-900 mt-1">Current entries</div>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-[1fr_22rem]">
              <div className="p-4">
                {toc.length === 0 ? (
                  <div className="px-5 py-10 text-sm text-slate-400">No entries yet.</div>
                ) : (
                  <ul className="space-y-2">
                    {toc.map((node) => (
                      <TreeNode
                        key={node.id}
                        node={node}
                        selectedEntryId={selectedEntryId}
                        onSelect={(selectedNode) => {
                          setSelectedEntryId(selectedNode.id);
                          setEntryTitle(selectedNode.title);
                          setEntryContent(selectedNode.content ?? '');
                          setEntryType(selectedNode.entryType.toLowerCase() as 'folder' | 'section' | 'entry');
                          setParentEntryId(selectedNode.parentEntryId ?? '');
                          setOrderIndex(selectedNode.orderIndex);
                        }}
                      />
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t xl:border-t-0 xl:border-l border-slate-200 bg-slate-50/70 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-900">
                    {selectedEntry ? 'Edit Entry' : 'Create Entries'}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleCreateEntry('root')}
                      disabled={!selectedBookId || busy}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Root
                    </button>
                    <button
                      onClick={() => handleCreateEntry('child')}
                      disabled={!selectedBookId || !selectedEntryId || busy}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 disabled:opacity-50"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      Child
                    </button>
                  </div>
                </div>

                {selectedEntry ? (
                  <form onSubmit={handleSaveEntry} className="space-y-3">
                    <input
                      value={entryTitle}
                      onChange={(event) => setEntryTitle(event.target.value)}
                      placeholder="Entry title"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:border-indigo-500"
                    />
                    <select
                      value={entryType}
                      onChange={(event) => setEntryType(event.target.value as 'folder' | 'section' | 'entry')}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:border-indigo-500 bg-white"
                    >
                      <option value="folder">Folder</option>
                      <option value="section">Section</option>
                      <option value="entry">Entry</option>
                    </select>
                    <select
                      value={parentEntryId}
                      onChange={(event) => setParentEntryId(event.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:border-indigo-500 bg-white"
                    >
                      <option value="">No parent (root)</option>
                      {availableParents.map((node) => (
                        <option key={node.id} value={node.id}>
                          {node.title}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      value={orderIndex}
                      onChange={(event) => setOrderIndex(Number(event.target.value || 0))}
                      placeholder="Order index"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:border-indigo-500"
                    />
                    <textarea
                      value={entryContent}
                      onChange={(event) => setEntryContent(event.target.value)}
                      placeholder="Summary / content"
                      rows={8}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 outline-none focus:border-indigo-500 resize-y"
                    />
                    <div className="flex items-center gap-3">
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                      >
                        <Save className="w-4 h-4" />
                        Save Entry
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteEntry}
                        disabled={busy}
                        className="inline-flex items-center gap-2 rounded-lg bg-slate-200 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="text-sm text-slate-400">
                    Select an entry to edit its title, type, or summary.
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function TreeNode({
  node,
  selectedEntryId,
  onSelect,
}: {
  node: TocNode;
  selectedEntryId: string | null;
  onSelect: (node: TocNode) => void;
}) {
  const selected = selectedEntryId === node.id;

  return (
    <li className="space-y-2">
      <button
        onClick={() => onSelect(node)}
        className={cn(
          'w-full px-4 py-3 rounded-xl border text-left transition-colors',
          selected
            ? 'border-indigo-300 bg-indigo-50'
            : 'border-slate-200 bg-white hover:bg-slate-50',
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-medium text-slate-800 truncate">{node.title}</div>
            <div className="mt-1 text-xs text-slate-500 flex items-center gap-2">
              <span>{node.entryType}</span>
              <span className="font-mono">{node.id.slice(0, 8)}</span>
            </div>
          </div>
          <div className="text-xs text-slate-400">{node.children.length} children</div>
        </div>
      </button>

      {node.children.length > 0 ? (
        <ul className="pl-4 border-l border-slate-200 space-y-2">
          {node.children.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              selectedEntryId={selectedEntryId}
              onSelect={onSelect}
            />
          ))}
        </ul>
      ) : null}
    </li>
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
