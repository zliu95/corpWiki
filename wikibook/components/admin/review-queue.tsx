'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, FileText, FileWarning, Heading1, Loader2, Layers3, X } from 'lucide-react';
import {
  approveEntryTitleRevision,
  approveParagraphVersion,
  approveTrustedDocument,
  getEntryReview,
  getParagraphEvidence,
  rejectEntryTitleRevision,
  rejectParagraphVersion,
  rejectTrustedDocument,
  type EntryReview,
  type EvidenceBundle,
  type ReviewTask,
} from '../../lib/api';
import { cn } from '../../lib/utils';

type ReviewGroup =
  | {
      key: string;
      kind: 'entry';
      label: string;
      relatedEntryId: string;
      tasks: ReviewTask[];
    }
  | {
      key: string;
      kind: 'trusted_document';
      label: string;
      task: ReviewTask;
      tasks: ReviewTask[];
    };

export function ReviewQueue({
  tasks,
  onChange,
}: {
  tasks: ReviewTask[];
  onChange: () => Promise<void>;
}) {
  const pendingTasks = useMemo(
    () => tasks.filter((task) => task.status === 'pending'),
    [tasks],
  );

  const reviewGroups = useMemo<ReviewGroup[]>(() => {
    const byEntry = new Map<string, ReviewTask[]>();
    const standalone: ReviewGroup[] = [];

    for (const task of pendingTasks) {
      if (task.relatedEntryId) {
        const list = byEntry.get(task.relatedEntryId) ?? [];
        list.push(task);
        byEntry.set(task.relatedEntryId, list);
        continue;
      }

      if (task.targetType === 'trusted_document') {
        standalone.push({
          key: `trusted:${task.targetId}`,
          kind: 'trusted_document',
          label: task.targetLabel ?? 'Trusted document',
          task,
          tasks: [task],
        });
      }
    }

    const entryGroups: ReviewGroup[] = [...byEntry.entries()].map(([entryId, groupTasks]) => {
      const titleTask = groupTasks.find((task) => task.targetType === 'entry_title_revision');
      return {
        key: `entry:${entryId}`,
        kind: 'entry',
        label: titleTask?.targetLabel ?? `Entry ${entryId.slice(0, 8)}`,
        relatedEntryId: entryId,
        tasks: groupTasks.sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
      };
    });

    return [...entryGroups, ...standalone].sort((left, right) => {
      const leftCreatedAt = left.tasks[0]?.createdAt ?? '';
      const rightCreatedAt = right.tasks[0]?.createdAt ?? '';
      return rightCreatedAt.localeCompare(leftCreatedAt);
    });
  }, [pendingTasks]);

  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(
    reviewGroups[0]?.key ?? null,
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!reviewGroups.some((group) => group.key === selectedGroupKey)) {
      setSelectedGroupKey(reviewGroups[0]?.key ?? null);
    }
  }, [reviewGroups, selectedGroupKey]);

  const selectedGroup =
    reviewGroups.find((group) => group.key === selectedGroupKey) ?? null;

  async function handleDecision(task: ReviewTask, decision: 'approve' | 'reject') {
    setBusyId(task.targetId);
    try {
      if (task.targetType === 'trusted_document') {
        if (decision === 'approve') await approveTrustedDocument(task.targetId);
        else await rejectTrustedDocument(task.targetId);
      } else if (task.targetType === 'entry_title_revision') {
        if (decision === 'approve') await approveEntryTitleRevision(task.targetId);
        else await rejectEntryTitleRevision(task.targetId);
      } else {
        if (decision === 'approve') await approveParagraphVersion(task.targetId);
        else await rejectParagraphVersion(task.targetId);
      }
      await onChange();
    } finally {
      setBusyId(null);
    }
  }

  async function handleGroupDecision(group: ReviewGroup, decision: 'approve' | 'reject') {
    setBusyId(group.key);
    try {
      for (const task of group.tasks) {
        if (task.targetType === 'trusted_document') {
          if (decision === 'approve') await approveTrustedDocument(task.targetId);
          else await rejectTrustedDocument(task.targetId);
        } else if (task.targetType === 'entry_title_revision') {
          if (decision === 'approve') await approveEntryTitleRevision(task.targetId);
          else await rejectEntryTitleRevision(task.targetId);
        } else {
          if (decision === 'approve') await approveParagraphVersion(task.targetId);
          else await rejectParagraphVersion(task.targetId);
        }
      }
      await onChange();
    } finally {
      setBusyId(null);
    }
  }

  if (reviewGroups.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-[40vh] text-slate-400">
        <Check className="w-16 h-16 mb-4 opacity-20" />
        <p className="text-lg font-medium">Review queue is empty</p>
        <p className="text-sm mt-2">New analysis and rewrite candidates will appear here.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[22rem_1fr] gap-6">
      <aside className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold text-slate-900">
          Pending Reviews
        </div>
        <div className="divide-y divide-slate-100">
          {reviewGroups.map((group) => {
            const titleCount = group.tasks.filter(
              (task) => task.targetType === 'entry_title_revision',
            ).length;
            const paragraphCount = group.tasks.filter(
              (task) => task.targetType === 'paragraph_version',
            ).length;

            return (
              <button
                key={group.key}
                onClick={() => setSelectedGroupKey(group.key)}
                className={cn(
                  'w-full text-left px-4 py-4 hover:bg-slate-50 transition-colors',
                  selectedGroupKey === group.key && 'bg-indigo-50',
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs uppercase tracking-[0.18em] text-slate-400 font-semibold">
                    {group.kind === 'entry' ? 'entry review' : 'trusted document'}
                  </span>
                  <span className="px-2 py-0.5 bg-amber-100 text-amber-700 rounded text-[10px] uppercase tracking-wider font-bold">
                    {group.tasks.length} pending
                  </span>
                </div>
                <div className="mt-2 text-sm font-medium text-slate-900">{group.label}</div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {group.kind === 'entry' ? (
                    <>
                      <span>{titleCount} title</span>
                      <span>·</span>
                      <span>{paragraphCount} paragraphs</span>
                    </>
                  ) : (
                    <span>Document approval</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      <ReviewWorkspace
        group={selectedGroup}
        busyId={busyId}
        onDecision={handleDecision}
        onGroupDecision={handleGroupDecision}
      />
    </div>
  );
}

function ReviewWorkspace({
  group,
  busyId,
  onDecision,
  onGroupDecision,
}: {
  group: ReviewGroup | null;
  busyId: string | null;
  onDecision: (task: ReviewTask, decision: 'approve' | 'reject') => Promise<void>;
  onGroupDecision: (group: ReviewGroup, decision: 'approve' | 'reject') => Promise<void>;
}) {
  const [review, setReview] = useState<EntryReview | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<EvidenceBundle | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let ignore = false;
    setReview(null);
    setEvidence(null);
    setSelectedVersionId(null);

    if (!group || group.kind !== 'entry') {
      return;
    }
    const entryGroup = group;

    async function loadReview() {
      setLoading(true);
      try {
        const data = await getEntryReview(entryGroup.relatedEntryId);
        if (ignore) return;
        setReview(data);
        setSelectedVersionId(data.pendingParagraphVersions[0]?.versionId ?? null);
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    void loadReview();

    return () => {
      ignore = true;
    };
  }, [group]);

  useEffect(() => {
    let ignore = false;
    if (!selectedVersionId) {
      setEvidence(null);
      return;
    }
    const versionId = selectedVersionId;

    async function loadEvidence() {
      const data = await getParagraphEvidence(versionId);
      if (!ignore) {
        setEvidence(data);
      }
    }

    void loadEvidence();
    return () => {
      ignore = true;
    };
  }, [selectedVersionId]);

  if (!group) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-10 text-slate-400">
        Select a review group.
      </div>
    );
  }

  if (group.kind === 'trusted_document') {
    const task = group.task;
    return (
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 space-y-6">
        <div>
          <div className="text-xs uppercase tracking-[0.18em] text-slate-400 font-semibold">
            Trusted Document Review
          </div>
          <h3 className="text-2xl font-semibold text-slate-900 mt-2">
            {group.label}
          </h3>
          <p className="mt-2 text-sm text-slate-500">
            Approve this document to make it available for analysis and rewrite.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
          <div>Task ID: <span className="font-mono">{task.id}</span></div>
          <div className="mt-1">Target ID: <span className="font-mono">{task.targetId}</span></div>
        </div>

        <ReviewButtons task={task} busyId={busyId} onDecision={onDecision} />
      </div>
    );
  }

  const titleTasks = group.tasks.filter((task) => task.targetType === 'entry_title_revision');
  const paragraphTasks = group.tasks.filter((task) => task.targetType === 'paragraph_version');

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
        <div className="flex items-start justify-between gap-6">
          <div>
            <div className="text-xs uppercase tracking-[0.18em] text-slate-400 font-semibold">
              Entry Review
            </div>
            <h3 className="text-2xl font-semibold text-slate-900 mt-2">
              {group.label}
            </h3>
            <p className="mt-2 text-sm text-slate-500">
              Review this entry as a single group: title plus all candidate paragraphs.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{titleTasks.length} title revisions</span>
              <span>·</span>
              <span>{paragraphTasks.length} paragraph revisions</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => onGroupDecision(group, 'reject')}
              disabled={busyId === group.key}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-2 disabled:opacity-50"
            >
              <X className="w-4 h-4" />
              Reject All
            </button>
            <button
              onClick={() => onGroupDecision(group, 'approve')}
              disabled={busyId === group.key}
              className="px-4 py-2 text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 rounded-lg transition-colors flex items-center gap-2 shadow-sm disabled:opacity-50"
            >
              <Layers3 className="w-4 h-4" />
              Approve All
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-8 text-slate-400 inline-flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading review aggregate...
        </div>
      ) : review ? (
        <div className="grid grid-cols-1 2xl:grid-cols-[1.1fr_0.9fr] gap-6">
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
                <Heading1 className="w-4 h-4 text-indigo-500" />
                <div className="text-sm font-semibold text-slate-900">Pending title revisions</div>
              </div>
              <div className="divide-y divide-slate-100">
                {review.pendingTitleRevisions.length > 0 ? (
                  review.pendingTitleRevisions.map((revision) => {
                    const revisionTask = titleTasks.find((task) => task.targetId === revision.id);
                    if (!revisionTask) return null;
                    return (
                      <div key={revision.id} className="px-5 py-4">
                        <div className="text-base font-medium text-slate-900">{revision.title}</div>
                        <div className="mt-1 text-xs text-slate-500 font-mono">{revision.id}</div>
                        <div className="mt-3">
                          <ReviewButtons
                            task={revisionTask}
                            busyId={busyId}
                            onDecision={onDecision}
                          />
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="px-5 py-8 text-sm text-slate-400">No pending title revisions.</div>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
                <FileWarning className="w-4 h-4 text-amber-500" />
                <div className="text-sm font-semibold text-slate-900">Pending paragraph versions</div>
              </div>
              <div className="divide-y divide-slate-100">
                {review.pendingParagraphVersions.length > 0 ? (
                  review.pendingParagraphVersions.map((paragraph) => {
                    const paragraphTask = paragraphTasks.find(
                      (task) => task.targetId === paragraph.versionId,
                    );
                    if (!paragraphTask) return null;
                    return (
                      <div
                        key={paragraph.versionId}
                        className={cn(
                          'px-5 py-4',
                          selectedVersionId === paragraph.versionId && 'bg-indigo-50',
                        )}
                      >
                        <button
                          onClick={() => setSelectedVersionId(paragraph.versionId)}
                          className="w-full text-left"
                        >
                          <div className="flex items-center gap-2 text-xs text-slate-400 uppercase tracking-[0.18em] font-semibold">
                            <span>{paragraph.changeType}</span>
                            <span className="font-mono normal-case tracking-normal">
                              {paragraph.versionId.slice(0, 8)}
                            </span>
                          </div>
                          <p className="mt-3 text-sm leading-7 text-slate-700">
                            {paragraph.content}
                          </p>
                          <div className="mt-3 flex items-center gap-2 text-xs text-slate-400">
                            <span>{paragraph.inheritedEvidenceSetIds.length} inherited evidence</span>
                            <span>·</span>
                            <span>{paragraph.newEvidenceSetIds.length} new evidence</span>
                          </div>
                        </button>
                        <div className="mt-4">
                          <ReviewButtons
                            task={paragraphTask}
                            busyId={busyId}
                            onDecision={onDecision}
                          />
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="px-5 py-8 text-sm text-slate-400">No pending paragraph versions.</div>
                )}
              </div>
            </section>
          </div>

          <aside className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-500" />
              <div className="text-sm font-semibold text-slate-900">Evidence detail</div>
            </div>
            <div className="p-5">
              {selectedVersionId ? (
                evidence ? (
                  <div className="space-y-4">
                    {evidence.evidenceSets.map((set) => (
                      <section key={set.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <div className="text-sm font-semibold text-slate-900">Evidence Set</div>
                        {set.explanation ? (
                          <p className="mt-2 text-sm text-slate-500">{set.explanation}</p>
                        ) : null}
                        <div className="mt-4 space-y-3">
                          {set.fragments.map((fragment) => (
                            <div key={fragment.fragmentId} className="rounded-lg border border-slate-200 bg-white p-3">
                              <div className="text-sm font-medium text-slate-900">
                                {fragment.trustedDocumentTitle}
                              </div>
                              <div className="mt-1 text-xs text-slate-400">
                                {JSON.stringify(fragment.locator)}
                              </div>
                              <div className="mt-3 text-sm leading-6 text-slate-600 whitespace-pre-wrap">
                                {fragment.content}
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 text-sm text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading evidence...
                  </div>
                )
              ) : (
                <div className="text-sm text-slate-400">
                  Select a paragraph version to inspect evidence.
                </div>
              )}
            </div>
          </aside>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-8 text-sm text-slate-400">
          Unable to load review details for this entry.
        </div>
      )}
    </div>
  );
}

function ReviewButtons({
  task,
  busyId,
  onDecision,
}: {
  task: ReviewTask;
  busyId: string | null;
  onDecision: (task: ReviewTask, decision: 'approve' | 'reject') => Promise<void>;
}) {
  return (
    <div className="flex items-center gap-3">
      <button
        onClick={() => onDecision(task, 'reject')}
        disabled={busyId === task.targetId}
        className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-2 disabled:opacity-50"
      >
        <X className="w-4 h-4" />
        Reject
      </button>
      <button
        onClick={() => onDecision(task, 'approve')}
        disabled={busyId === task.targetId}
        className="px-4 py-2 text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 rounded-lg transition-colors flex items-center gap-2 shadow-sm disabled:opacity-50"
      >
        <Check className="w-4 h-4" />
        Approve
      </button>
    </div>
  );
}
