'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Braces,
  CheckCircle,
  File,
  FileText,
  List,
  Plus,
  ScanText,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  approveTrustedDocument,
  createAnalysisJob,
  createSourceAsset,
  createTrustedDocument,
  deleteTrustedDocument,
  getTrustedDocument,
  getTrustedDocumentArtifactUrl,
  rejectTrustedDocument,
  type AnalysisJobSummary,
  type SourceAssetSummary,
  type TrustedDocumentDetail,
  type TrustedDocumentSummary,
} from '../../lib/api';
import { injectArtifactMarkdown } from '../../lib/normalized-content';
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

export function DocumentsManager({
  sourceAssets,
  trustedDocuments,
  analysisJobs,
  onRefresh,
}: {
  sourceAssets: SourceAssetSummary[];
  trustedDocuments: TrustedDocumentSummary[];
  analysisJobs: AnalysisJobSummary[];
  onRefresh: () => Promise<void>;
}) {
  const [detailModal, setDetailModal] = useState<{
    documentId: string;
    view: 'normalized' | 'json' | 'fragments';
  } | null>(null);
  const [deleteModalDocument, setDeleteModalDocument] = useState<TrustedDocumentSummary | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [originUri, setOriginUri] = useState('');
  const [titleDrafts, setTitleDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailDocument, setDetailDocument] = useState<TrustedDocumentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [expandedFragmentIds, setExpandedFragmentIds] = useState<string[]>([]);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const trustedBySourceAsset = useMemo(
    () => new Map(trustedDocuments.map((document) => [document.sourceAssetId, document])),
    [trustedDocuments],
  );
  const pendingSourceAssets = useMemo(
    () => sourceAssets.filter((asset) => !trustedBySourceAsset.has(asset.id)),
    [sourceAssets, trustedBySourceAsset],
  );

  const renderedNormalizedContent = useMemo(() => {
    if (!detailDocument) {
      return '';
    }
    return injectArtifactMarkdown(
      detailDocument.normalizedContent,
      detailDocument.artifacts.map((artifact) => ({
        artifactKey: artifact.artifactKey,
        artifactType: artifact.artifactType,
        description: artifact.description,
      })),
      (artifactKey) => getTrustedDocumentArtifactUrl(detailDocument.id, artifactKey),
    );
  }, [detailDocument]);

  useEffect(() => {
    if (!detailModal?.documentId) {
      setDetailDocument(null);
      setExpandedFragmentIds([]);
      return;
    }

    let cancelled = false;
    setDetailLoading(true);

    void getTrustedDocument(detailModal.documentId)
      .then((document) => {
        if (!cancelled) {
          setDetailDocument(document);
          setExpandedFragmentIds(document.fragments[0] ? [document.fragments[0].id] : []);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDetailLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [detailModal?.documentId]);

  async function handleUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setBusyId('upload');
    try {
      await createSourceAsset({ file, originUri: originUri || undefined });
      setFile(null);
      setOriginUri('');
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateTrustedDocument(sourceAssetId: string) {
    const title = titleDrafts[sourceAssetId]?.trim();
    if (!title) return;
    setBusyId(sourceAssetId);
    try {
      await createTrustedDocument(sourceAssetId, { title });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleReview(id: string, decision: 'approve' | 'reject') {
    setBusyId(id);
    try {
      if (decision === 'approve') await approveTrustedDocument(id);
      else await rejectTrustedDocument(id);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleAnalysis(trustedDocumentId: string) {
    setBusyId(`analysis:${trustedDocumentId}`);
    try {
      await createAnalysisJob([trustedDocumentId]);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  function toggleFragment(fragmentId: string) {
    setExpandedFragmentIds((current) =>
      current.includes(fragmentId)
        ? current.filter((id) => id !== fragmentId)
        : [...current, fragmentId],
    );
  }

  function openDetailModal(
    trustedDocumentId: string,
    view: 'normalized' | 'json' | 'fragments',
  ) {
    setDetailModal({ documentId: trustedDocumentId, view });
  }

  async function handleDeleteTrustedDocument() {
    if (!deleteModalDocument) {
      return;
    }

    setDeleteError(null);

    if ((deleteModalDocument.linkedBookCount ?? deleteModalDocument.linkedBooks?.length ?? 0) > 0) {
      setDeleteError('This trusted document is linked to one or more books. Remove those links first.');
      return;
    }

    setBusyId(`delete:${deleteModalDocument.id}`);
    try {
      await deleteTrustedDocument(deleteModalDocument.id);
      setDeleteModalDocument(null);
      await onRefresh();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Failed to delete trusted document.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Documents</h2>
          <p className="text-slate-500 mt-1">
            Ingest source files, create trusted documents, run analysis, then let books link them for rewrite.
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4">
          <div className="text-lg font-semibold text-slate-900">Upload Source Document</div>
          <div className="mt-1 text-sm text-slate-500">
            Source files enter the system first. A trusted document is created from each source after review.
          </div>
        </div>
        <form
          onSubmit={handleUpload}
          className="grid gap-4 md:grid-cols-[1fr_1fr_auto]"
        >
          <input
            type="file"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            className="rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500"
          />
          <input
            value={originUri}
            onChange={(event) => setOriginUri(event.target.value)}
            placeholder="Original URI (optional)"
            className="rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={!file || busyId === 'upload'}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Upload
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <div className="text-lg font-semibold text-slate-900">Pending Source Assets</div>
          <div className="mt-1 text-sm text-slate-500">
            These source files are uploaded, but no trusted document has been created from them yet.
          </div>
        </div>
        <div className="divide-y divide-slate-100">
          {pendingSourceAssets.length === 0 ? (
            <div className="px-5 py-8 text-sm text-slate-400">No pending source assets.</div>
          ) : (
            pendingSourceAssets.map((asset) => (
              <div key={asset.id} className="px-5 py-4 flex items-start justify-between gap-6">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-slate-900">
                      {asset.originalFilename ?? asset.id}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                      {asset.assetType}
                    </span>
                  </div>
                  <div className="mt-2 text-sm text-slate-500">
                    {asset.originUri ?? 'Uploaded locally'}
                  </div>
                </div>
                <div className="w-full max-w-md flex items-center gap-3">
                  <input
                    value={titleDrafts[asset.id] ?? ''}
                    onChange={(event) =>
                      setTitleDrafts((current) => ({
                        ...current,
                        [asset.id]: event.target.value,
                      }))
                    }
                    placeholder="Trusted document title"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500"
                  />
                  <button
                    onClick={() => handleCreateTrustedDocument(asset.id)}
                    disabled={busyId === asset.id}
                    className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                  >
                    Create Trusted Doc
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <div className="text-lg font-semibold text-slate-900">Trusted Documents</div>
          <div className="mt-1 text-sm text-slate-500">
            This is the system document pool. Books link these approved documents later for rewrite.
          </div>
        </div>

        <div className="overflow-x-auto">
          {trustedDocuments.length === 0 ? (
            <div className="px-5 py-8 text-sm text-slate-400">No trusted documents yet.</div>
          ) : (
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold">Document</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                  <th className="px-4 py-3 text-left font-semibold">Stage</th>
                  <th className="px-4 py-3 text-left font-semibold">Source</th>
                  <th className="px-4 py-3 text-left font-semibold">Usage</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trustedDocuments.map((trusted) => {
                  const source = sourceAssets.find((asset) => asset.id === trusted.sourceAssetId);
                  const canAnalyze =
                    trusted.status === 'APPROVED' &&
                    trusted.isActive &&
                    (!trusted.isAnalyzed || trusted.pipelineStage === 'analysis_failed') &&
                    trusted.latestAnalysisJobStatus !== 'RUNNING' &&
                    trusted.latestAnalysisJobStatus !== 'COMPLETED';

                  return (
                    <tr key={trusted.id} className="align-top">
                      <td className="px-5 py-4">
                        <div className="font-medium text-slate-900">{trusted.title}</div>
                        <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-500">
                          <span>{trusted.documentType}</span>
                          <span>·</span>
                          <span>{trusted.fragmentCount ?? 0} fragments</span>
                          <span>·</span>
                          <span>{trusted.normalizedFormat ?? 'raw'}</span>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">
                          {trusted.status}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        {PIPELINE_STAGE_LABELS[trusted.pipelineStage ?? ''] ?? trusted.pipelineStage ?? 'Unknown'}
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        <div className="flex items-center gap-2">
                          <File className="h-4 w-4 text-slate-400" />
                          <span className="line-clamp-2">
                            {source?.originalFilename ?? source?.originUri ?? trusted.sourceAssetId}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        <div>{trusted.linkedBookCount ?? trusted.linkedBooks?.length ?? 0} linked books</div>
                        <div className="mt-1 text-xs text-slate-500">
                          {trusted.touchedEntryCount ?? 0} touched entries
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex items-center justify-end gap-2">
                          {trusted.status === 'PENDING_REVIEW' ? (
                            <>
                              <button
                                onClick={() => handleReview(trusted.id, 'approve')}
                                disabled={busyId === trusted.id}
                                className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => handleReview(trusted.id, 'reject')}
                                disabled={busyId === trusted.id}
                                className="rounded-lg bg-slate-200 px-3 py-2 text-xs font-medium text-slate-700 disabled:opacity-50"
                              >
                                Reject
                              </button>
                            </>
                          ) : null}
                          {canAnalyze ? (
                            <button
                              type="button"
                              onClick={() => handleAnalysis(trusted.id)}
                              disabled={busyId === `analysis:${trusted.id}`}
                              className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                            >
                              Analysis
                            </button>
                          ) : null}
                          <IconActionButton
                            title="View normalized content"
                            onClick={() => openDetailModal(trusted.id, 'normalized')}
                            icon={<FileText className="h-4 w-4" />}
                          />
                          <IconActionButton
                            title="View JSON"
                            onClick={() => openDetailModal(trusted.id, 'json')}
                            icon={<Braces className="h-4 w-4" />}
                          />
                          <IconActionButton
                            title="View fragments"
                            onClick={() => openDetailModal(trusted.id, 'fragments')}
                            icon={<List className="h-4 w-4" />}
                          />
                          <IconActionButton
                            title="Delete trusted document"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteModalDocument(trusted);
                            }}
                            className="text-rose-600 hover:bg-rose-50"
                            icon={<Trash2 className="h-4 w-4" />}
                          />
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

      {detailModal ? (
        <TrustedDocumentModal
          title={
            detailModal.view === 'normalized'
              ? 'Normalized Content'
              : detailModal.view === 'json'
                ? 'Artifacts JSON'
                : 'Fragments'
          }
          documentTitle={
            detailDocument && detailDocument.id === detailModal.documentId
              ? detailDocument.title
              : 'Trusted document'
          }
          onClose={() => setDetailModal(null)}
        >
          {detailLoading || !detailDocument || detailDocument.id !== detailModal.documentId ? (
            <div className="py-10 text-sm text-slate-400">Loading detail...</div>
          ) : detailModal.view === 'normalized' ? (
            <div className="rounded-xl bg-slate-50 p-4 text-slate-700">
              {detailDocument.normalizedContent ? (
                <RichContent content={renderedNormalizedContent} className="prose-sm" />
              ) : (
                <div className="text-sm text-slate-400">No normalized content.</div>
              )}
            </div>
          ) : detailModal.view === 'json' ? (
            <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 text-xs leading-6 text-slate-100">
              {JSON.stringify(detailDocument.normalizedArtifacts ?? {}, null, 2)}
            </pre>
          ) : (
            <div className="space-y-3">
              {detailDocument.fragments.map((fragment) => {
                const expanded = expandedFragmentIds.includes(fragment.id);
                const headingPath = Array.isArray(fragment.headingPath)
                  ? fragment.headingPath.join(' / ')
                  : '';
                return (
                  <div
                    key={fragment.id}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                  >
                    <button
                      type="button"
                      onClick={() => toggleFragment(fragment.id)}
                      className="w-full bg-slate-50 px-4 py-3 text-left transition-colors hover:bg-slate-100"
                    >
                      <div className="text-sm font-medium text-slate-900">
                        {headingPath || 'Unheaded fragment'}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        {fragment.locatorRef || fragment.id}
                      </div>
                    </button>
                    {expanded ? (
                      <div className="space-y-3 px-4 py-4 text-sm">
                        <div className="whitespace-pre-wrap leading-7 text-slate-700">
                          {fragment.content}
                        </div>
                        {fragment.artifactRefs ? (
                          <pre className="overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
                            {JSON.stringify(fragment.artifactRefs, null, 2)}
                          </pre>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </TrustedDocumentModal>
      ) : null}

      {deleteModalDocument ? (
        <TrustedDocumentModal
          title="Delete Trusted Document"
          documentTitle={deleteModalDocument.title}
          onClose={() => {
            setDeleteModalDocument(null);
            setDeleteError(null);
          }}
          footer={
            (deleteModalDocument.linkedBookCount ?? deleteModalDocument.linkedBooks?.length ?? 0) > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setDeleteModalDocument(null);
                  setDeleteError(null);
                }}
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white"
              >
                Close
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteModalDocument(null);
                    setDeleteError(null);
                  }}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteTrustedDocument()}
                  disabled={busyId === `delete:${deleteModalDocument.id}`}
                  className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {busyId === `delete:${deleteModalDocument.id}` ? 'Deleting...' : 'Delete'}
                </button>
              </>
            )
          }
        >
          <div className="space-y-4">
            {(deleteModalDocument.linkedBookCount ?? deleteModalDocument.linkedBooks?.length ?? 0) > 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    This trusted document is linked to one or more books. Remove those links first before deleting it.
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-sm leading-7 text-slate-600">
                Delete this trusted document from the system document pool. The uploaded source file will be kept.
              </div>
            )}
            {deleteError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                {deleteError}
              </div>
            ) : null}
          </div>
        </TrustedDocumentModal>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 text-sm font-semibold text-slate-900">
          Analysis Jobs
        </div>
        <div className="divide-y divide-slate-100">
          {analysisJobs.length === 0 ? (
            <div className="px-5 py-8 text-sm text-slate-400">No analysis jobs yet.</div>
          ) : (
            analysisJobs.map((job) => (
              <div key={job.id} className="px-5 py-4 flex items-center justify-between text-sm">
                <span className="font-mono text-slate-500">{job.id}</span>
                <span className="text-slate-900">{job.status}</span>
              </div>
            ))
          )}
        </div>
      </section>

    </div>
  );
}

function StatBox({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-lg bg-white px-3 py-2 border border-slate-200">
      <div className="text-[11px] uppercase tracking-[0.12em] text-slate-400">{label}</div>
      <div className="mt-1 text-sm font-semibold text-slate-900">{value}</div>
    </div>
  );
}

function IconActionButton({
  title,
  onClick,
  icon,
  className = '',
}: {
  title: string;
  onClick: () => void;
  icon: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 ${className}`}
    >
      {icon}
    </button>
  );
}

function TrustedDocumentModal({
  title,
  documentTitle,
  children,
  onClose,
  footer,
}: {
  title: string;
  documentTitle: string;
  children: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 py-8">
      <div className="flex max-h-[85vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div>
            <div className="text-lg font-semibold text-slate-900">{title}</div>
            <div className="mt-1 text-sm text-slate-500">{documentTitle}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-50"
          >
            <XCircle className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
        <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
          {footer ?? (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
