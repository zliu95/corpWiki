'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen, ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import type { EntryDetail, EntrySummary, TocNode } from '../lib/api';
import { RichContent } from './rich-content';
import { cn } from '../lib/utils';

export function KnowledgeBasePreview({
  knowledgeBase,
  toc,
  entries,
  initialEntry,
}: {
  knowledgeBase: {
    id: string;
    name: string;
    description?: string | null;
    updatedAt: string;
  };
  toc: TocNode[];
  entries: EntrySummary[];
  initialEntry: EntryDetail | null;
}) {
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(initialEntry?.id ?? null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set(buildExpandedPath(toc, initialEntry?.id ?? null)));
  const entryMap = useMemo(() => new Map(entries.map((entry) => [entry.id, entry])), [entries]);
  const currentEntry = initialEntry && initialEntry.id === selectedEntryId ? initialEntry : null;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="w-80 shrink-0 border-r border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-5">
          <Link href="/admin" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700">
            <ArrowLeft className="h-4 w-4" />
            Back to Admin
          </Link>
          <div className="mt-4 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <div className="text-lg font-semibold text-slate-900">{knowledgeBase.name}</div>
              <div className="text-sm text-slate-500">Knowledge Base Preview</div>
            </div>
          </div>
        </div>

        <div className="p-4">
          <div className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
            Published TOC
          </div>
          <PreviewTree
            nodes={toc}
            selectedEntryId={selectedEntryId}
            expandedIds={expandedIds}
            onToggle={(id) =>
              setExpandedIds((current) => {
                const next = new Set(current);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              })
            }
            onSelectEntry={setSelectedEntryId}
          />
        </div>
      </aside>

      <main className="flex-1 p-8">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">{knowledgeBase.name}</h1>
                <p className="mt-2 text-slate-500">{knowledgeBase.description || 'No description yet.'}</p>
              </div>
              <a
                href={`http://localhost:3000/api/knowledge-bases/${knowledgeBase.id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700"
              >
                <ExternalLink className="h-4 w-4" />
                Open API JSON
              </a>
            </div>
          </div>

          {currentEntry ? (
            <article className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
              <div className="mb-6 border-b border-slate-100 pb-5">
                <div className="text-sm text-slate-400">
                  {entryMap.get(currentEntry.id)?.entryType?.toLowerCase() ?? 'entry'}
                </div>
                <h2 className="mt-2 text-3xl font-semibold text-slate-900">{currentEntry.title}</h2>
                {currentEntry.content ? (
                  <div className="mt-4 text-slate-600">
                    <RichContent content={currentEntry.content} className="prose-sm" />
                  </div>
                ) : null}
              </div>

              <div className="space-y-5">
                {currentEntry.paragraphs.length ? (
                  currentEntry.paragraphs.map((paragraph) => (
                    <div key={paragraph.versionId} className="rounded-xl border border-slate-200 bg-slate-50 p-5">
                      <div className="text-xs uppercase tracking-[0.14em] text-slate-400">
                        {paragraph.blockType.toLowerCase()}
                      </div>
                      <div className="mt-3 text-slate-700">
                        <RichContent content={paragraph.content} className="prose-sm" />
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-sm text-slate-400">No published paragraph blocks yet.</div>
                )}
              </div>
            </article>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-400 shadow-sm">
              Select a published entry from the TOC.
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function PreviewTree({
  nodes,
  selectedEntryId,
  expandedIds,
  onToggle,
  onSelectEntry,
}: {
  nodes: TocNode[];
  selectedEntryId: string | null;
  expandedIds: Set<string>;
  onToggle: (id: string) => void;
  onSelectEntry: (id: string) => void;
}) {
  return (
    <div className="space-y-1">
      {nodes.map((node) => {
        const hasChildren = node.children.length > 0;
        const expanded = expandedIds.has(node.id);
        const selected = selectedEntryId === node.id;

        return (
          <div key={node.id}>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!hasChildren}
                onClick={() => hasChildren && onToggle(node.id)}
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded',
                  hasChildren ? 'text-slate-400 hover:bg-slate-100 hover:text-slate-700' : 'text-slate-200',
                )}
              >
                <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', expanded && hasChildren && 'rotate-90')} />
              </button>
              <button
                type="button"
                onClick={() => onSelectEntry(node.id)}
                className={cn(
                  'flex-1 rounded-md px-2 py-1.5 text-left text-sm transition-colors',
                  selected ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )}
              >
                {node.title}
              </button>
            </div>
            {hasChildren && expanded ? (
              <div className="ml-3 border-l border-slate-200 pl-4">
                <PreviewTree
                  nodes={node.children}
                  selectedEntryId={selectedEntryId}
                  expandedIds={expandedIds}
                  onToggle={onToggle}
                  onSelectEntry={onSelectEntry}
                />
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function buildExpandedPath(nodes: TocNode[], selectedEntryId: string | null, parents: string[] = []) {
  const ids: string[] = [];
  for (const node of nodes) {
    if (node.id === selectedEntryId) {
      ids.push(...parents);
      return ids;
    }
    if (node.children.length) {
      const childIds = buildExpandedPath(node.children, selectedEntryId, [...parents, node.id]);
      if (childIds.length) {
        ids.push(...childIds);
        return ids;
      }
    }
  }
  return ids;
}
