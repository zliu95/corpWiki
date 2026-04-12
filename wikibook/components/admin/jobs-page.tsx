'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
  getAllRewriteJobs,
  getAnalysisJobs,
  getArtifactInterpretationJobs,
  type AnalysisJobSummary,
  type ArtifactInterpretationJobSummary,
  type RewriteJobSummary,
} from '../../lib/api';
import { cn } from '../../lib/utils';

type JobTab = 'rewrite' | 'analysis' | 'artifact';

export function JobsPage() {
  const [analysisJobs, setAnalysisJobs] = useState<AnalysisJobSummary[]>([]);
  const [rewriteJobs, setRewriteJobs] = useState<RewriteJobSummary[]>([]);
  const [artifactJobs, setArtifactJobs] = useState<ArtifactInterpretationJobSummary[]>([]);
  const [tab, setTab] = useState<JobTab>('rewrite');
  const [expandedIds, setExpandedIds] = useState<string[]>([]);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh() {
    const [analysisResult, rewriteResult, artifactResult] = await Promise.all([
      getAnalysisJobs(),
      getAllRewriteJobs(),
      getArtifactInterpretationJobs(),
    ]);

    setAnalysisJobs(analysisResult.items);
    setRewriteJobs(rewriteResult.items);
    setArtifactJobs(artifactResult.items);
  }

  function toggleExpanded(id: string) {
    setExpandedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-8">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Jobs</h2>
        <p className="mt-1 text-slate-500">
          Inspect background tasks without blocking the main editing flow.
        </p>
      </div>

      <div className="border-b border-slate-200">
        <div className="flex items-center gap-6">
          {[
            ['rewrite', `Rewrite Jobs (${rewriteJobs.length})`],
            ['analysis', `Analysis Jobs (${analysisJobs.length})`],
            ['artifact', `Artifact Interpretation Jobs (${artifactJobs.length})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key as JobTab)}
              className={cn(
                'border-b-2 px-2 pb-4 text-sm font-semibold transition-colors',
                tab === key
                  ? 'border-indigo-500 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          {tab === 'rewrite' ? (
            rewriteJobs.length ? (
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">Book</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left">Operation</th>
                    <th className="px-4 py-3 text-left">Phase</th>
                    <th className="px-4 py-3 text-left">Summary</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
              {rewriteJobs.map((job) => {
                const executionTrace = (job.payload?.executionTrace ?? {}) as {
                  planning?: Array<{ provider?: string | null; model?: string | null; usedFallback?: boolean; fallbackReason?: string | null; plannedEntryCount?: number }>;
                  drafting?: Array<{ provider?: string | null; model?: string | null; usedFallback?: boolean; fallbackReason?: string | null; paragraphCount?: number; kind?: string; entryTitle?: string }>;
                  imageDrafting?: Array<{ entryTitle?: string; imageBlockCount?: number }>;
                };
                const plannedEntryNodes = Array.isArray(job.payload?.plannedEntryNodes)
                  ? (job.payload?.plannedEntryNodes as Array<{
                      trustedDocumentId: string;
                      nodes: Array<{
                        nodeId: string;
                        action: string;
                        targetEntryId?: string | null;
                        title: string;
                        parentNodeId?: string | null;
                        orderIndex: number;
                        sourceBlockIds?: string[];
                      }>;
                    }>)
                  : [];
                const phase = typeof job.payload?.phase === 'string' ? job.payload.phase : null;
                const operation =
                  typeof job.payload?.operation === 'string'
                    ? job.payload.operation
                    : typeof job.scope?.operation === 'string'
                      ? String(job.scope.operation)
                      : 'generate';
                const planning = executionTrace.planning ?? [];
                const drafting = executionTrace.drafting ?? [];
                const imageDrafting = executionTrace.imageDrafting ?? [];
                const fallbackCount = [...planning, ...drafting].filter((item) => item.usedFallback).length;
                const expanded = expandedIds.includes(job.id);

                return (
                  <>
                    <tr key={job.id} className="align-top">
                      <td className="px-4 py-3 font-medium text-slate-900">{job.book?.name ?? job.bookId}</td>
                      <td className="px-4 py-3 text-slate-600">{job.status}</td>
                      <td className="px-4 py-3 text-slate-600">{operation}</td>
                      <td className="px-4 py-3 text-slate-600">{phase ?? '-'}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {planning.length} plans · {drafting.length} drafts · {imageDrafting.length} images
                        {fallbackCount ? <span className="ml-2 text-amber-700">{fallbackCount} fallback</span> : null}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleExpanded(job.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600"
                        >
                          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          {expanded ? 'Collapse' : 'Expand'}
                        </button>
                      </td>
                    </tr>
                    {expanded ? (
                      <tr>
                        <td colSpan={6} className="bg-slate-50/70 px-5 py-4 text-sm">
                        <div className="grid gap-3 md:grid-cols-2">
                          <TracePanel
                            title="Planning"
                            lines={
                              planning.length
                                ? planning.map(
                                    (item) =>
                                      `${item.provider ?? 'unknown'} / ${item.model ?? 'n/a'} · ${item.plannedEntryCount ?? 0} entries${item.usedFallback ? ` · fallback: ${item.fallbackReason ?? 'unknown'}` : ''}`,
                                  )
                                : ['No planning trace']
                            }
                          />
                        <TracePanel
                          title="Drafting"
                          lines={
                            drafting.length
                                ? drafting.map(
                                    (item) =>
                                      `${item.entryTitle ?? item.kind ?? 'draft'} · ${item.provider ?? 'unknown'} / ${item.model ?? 'n/a'} · ${item.paragraphCount ?? 0} blocks${item.usedFallback ? ` · fallback: ${item.fallbackReason ?? 'unknown'}` : ''}`,
                                  )
                                : ['No drafting trace']
                            }
                          />
                        </div>
                        <TracePanel
                          title="Image Blocks"
                          lines={
                            imageDrafting.length
                              ? imageDrafting.map(
                                  (item) => `${item.entryTitle ?? 'entry'} · ${item.imageBlockCount ?? 0} image blocks`,
                                )
                              : ['No image blocks drafted']
                          }
                          className="mt-3"
                        />
                        <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white">
                          <div className="border-b border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700">
                            Planned Nodes
                          </div>
                          {plannedEntryNodes.length ? (
                            <div className="overflow-x-auto">
                              <table className="min-w-full divide-y divide-slate-200 text-xs">
                                <thead className="bg-slate-50 text-slate-500">
                                  <tr>
                                    <th className="px-3 py-2 text-left">Title</th>
                                    <th className="px-3 py-2 text-left">Action</th>
                                    <th className="px-3 py-2 text-left">Parent</th>
                                    <th className="px-3 py-2 text-left">Target</th>
                                    <th className="px-3 py-2 text-left">Blocks</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {plannedEntryNodes.flatMap((group) =>
                                    group.nodes.map((node) => (
                                      <tr key={`${group.trustedDocumentId}:${node.nodeId}`}>
                                        <td className="px-3 py-2 text-slate-700">{node.title}</td>
                                        <td className="px-3 py-2 text-slate-600">{node.action}</td>
                                        <td className="px-3 py-2 text-slate-600">{node.parentNodeId ?? '-'}</td>
                                        <td className="px-3 py-2 text-slate-600">{node.targetEntryId ?? '-'}</td>
                                        <td className="px-3 py-2 text-slate-600">{node.sourceBlockIds?.length ?? 0}</td>
                                      </tr>
                                    )),
                                  )}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <div className="px-4 py-3 text-xs text-slate-500">No planned nodes.</div>
                          )}
                        </div>
                        {job.error ? <ErrorPanel error={job.error} /> : null}
                        </td>
                      </tr>
                    ) : null}
                  </>
                );
              })}
                </tbody>
              </table>
            ) : (
              <EmptyRow text="No rewrite jobs yet." />
            )
          ) : null}

          {tab === 'analysis' ? (
            analysisJobs.length ? (
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left">Parser</th>
                    <th className="px-4 py-3 text-left">Embedding</th>
                    <th className="px-4 py-3 text-left">Documents</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
              {analysisJobs.map((job) => {
                const executionTrace = (job.payload?.executionTrace ?? {}) as {
                  parser?: string;
                  embeddingProvider?: string;
                  embeddingModel?: string | null;
                  embeddingFallbackActive?: boolean;
                  trustedDocumentCount?: number;
                };
                const expanded = expandedIds.includes(job.id);
                return (
                  <>
                    <tr key={job.id} className="align-top">
                      <td className="px-4 py-3 font-medium text-slate-900">{job.status}</td>
                      <td className="px-4 py-3 text-slate-600">{executionTrace.parser ?? 'parser'}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {executionTrace.embeddingProvider ?? 'unknown'}
                        {executionTrace.embeddingModel ? ` / ${executionTrace.embeddingModel}` : ''}
                        {executionTrace.embeddingFallbackActive ? ' · fallback' : ''}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{executionTrace.trustedDocumentCount ?? 0}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleExpanded(job.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600"
                        >
                          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          {expanded ? 'Collapse' : 'Expand'}
                        </button>
                      </td>
                    </tr>
                    {expanded ? (
                      <tr>
                        <td colSpan={5} className="bg-slate-50/70 px-5 py-4 text-sm">
                        <div className="font-mono text-xs text-slate-500">{job.id}</div>
                        {job.error ? <ErrorPanel error={job.error} /> : null}
                        </td>
                      </tr>
                    ) : null}
                  </>
                );
              })}
                </tbody>
              </table>
            ) : (
              <EmptyRow text="No analysis jobs yet." />
            )
          ) : null}

          {tab === 'artifact' ? (
            artifactJobs.length ? (
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">Document</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left">Artifact</th>
                    <th className="px-4 py-3 text-left">Provider</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
              {artifactJobs.map((job) => {
                const payload = (job.payload ?? {}) as {
                  provider?: string | null;
                  model?: string | null;
                  usedFallback?: boolean;
                  fallbackReason?: string | null;
                };
                const expanded = expandedIds.includes(job.id);
                return (
                  <>
                    <tr key={job.id} className="align-top">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {job.trustedDocument?.title ?? job.trustedDocumentId}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{job.status}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {job.artifact?.artifactType ?? 'artifact'} · {job.artifact?.artifactKey ?? job.artifactId}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {payload.provider ?? 'unknown'}
                        {payload.usedFallback ? ' · fallback' : ''}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleExpanded(job.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600"
                        >
                          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          {expanded ? 'Collapse' : 'Expand'}
                        </button>
                      </td>
                    </tr>
                    {expanded ? (
                      <tr>
                        <td colSpan={5} className="bg-slate-50/70 px-5 py-4 text-sm">
                        <div className="text-slate-600">
                          {job.artifact?.description ?? 'No artifact description.'}
                        </div>
                        <div className="mt-2 text-xs text-slate-500">
                          {payload.provider ?? 'unknown'}{payload.model ? ` / ${payload.model}` : ''}
                          {payload.usedFallback ? ` · fallback: ${payload.fallbackReason ?? 'unknown'}` : ''}
                        </div>
                        {job.error ? <ErrorPanel error={job.error} /> : null}
                        </td>
                      </tr>
                    ) : null}
                  </>
                );
              })}
                </tbody>
              </table>
            ) : (
              <EmptyRow text="No artifact interpretation jobs yet." />
            )
          ) : null}
        </div>
      </section>
    </div>
  );
}

function TracePanel({
  title,
  lines,
  className,
}: {
  title: string;
  lines: string[];
  className?: string;
}) {
  return (
    <div className={cn('rounded-xl bg-white px-4 py-3', className)}>
      <div className="text-xs uppercase tracking-[0.14em] text-slate-400">{title}</div>
      <div className="mt-2 space-y-2">
        {lines.map((line, index) => (
          <div key={`${title}-${index}`} className="text-sm text-slate-600">
            {line}
          </div>
        ))}
      </div>
    </div>
  );
}

function ErrorPanel({ error }: { error: string }) {
  return (
    <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
      {error}
    </div>
  );
}

function EmptyRow({ text }: { text: string }) {
  return <div className="px-5 py-8 text-sm text-slate-400">{text}</div>;
}
