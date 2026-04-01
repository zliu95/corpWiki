'use client';

import { BookOpen, FileText, Loader2, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { searchFragments, type FragmentSearchResult, type TocNode } from '../lib/api';

export function HeaderSearch({
  bookId,
  toc,
  onSelectEntry,
}: {
  bookId?: string | null;
  toc: TocNode[];
  onSelectEntry: (entryId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FragmentSearchResult['items']>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const entryMatches = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return [];
    return flattenToc(toc)
      .filter((node) => `${node.title} ${node.content ?? ''}`.toLowerCase().includes(normalized))
      .slice(0, 6);
  }, [query, toc]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const normalized = query.trim();
    if (normalized.length < 2) {
      setResults([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        setLoading(true);
        const response = await searchFragments(normalized, bookId ?? undefined);
        setResults(response.items.slice(0, 5));
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [bookId, query]);

  return (
    <div ref={ref} className="relative hidden md:block">
      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        type="text"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search entries and evidence..."
        className="pl-9 pr-4 py-1.5 bg-slate-100 border border-transparent focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 rounded-lg text-sm transition-all outline-none w-80"
      />

      {open && query.trim() ? (
        <div className="absolute right-0 mt-2 w-[34rem] max-h-[28rem] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl z-50">
          <div className="p-4 space-y-5">
            <section>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs uppercase tracking-[0.18em] text-slate-400 font-semibold">
                  Entries
                </h4>
                <span className="text-xs text-slate-400">{entryMatches.length} match(es)</span>
              </div>
              {entryMatches.length > 0 ? (
                <div className="space-y-1">
                  {entryMatches.map((match) => (
                    <button
                      key={match.id}
                      onClick={() => {
                        onSelectEntry(match.id);
                        setOpen(false);
                      }}
                      className="w-full rounded-xl border border-slate-200 px-3 py-3 text-left hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                        <BookOpen className="w-4 h-4 text-indigo-500" />
                        {match.title}
                      </div>
                      {match.content ? (
                        <div className="mt-1 text-sm text-slate-500 line-clamp-2">{match.content}</div>
                      ) : null}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-sm text-slate-400">No entry title match.</div>
              )}
            </section>

            <section>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs uppercase tracking-[0.18em] text-slate-400 font-semibold">
                  Evidence Fragments
                </h4>
                {loading ? (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    searching
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">{results.length} hit(s)</span>
                )}
              </div>
              {results.length > 0 ? (
                <div className="space-y-2">
                  {results.map((item) => (
                    <button
                      key={item.fragmentId}
                      onClick={() => {
                        if (item.relatedEntryId) {
                          onSelectEntry(item.relatedEntryId);
                          setOpen(false);
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 px-3 py-3 text-left hover:bg-slate-50 disabled:hover:bg-white"
                      disabled={!item.relatedEntryId}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-2 text-sm font-medium text-slate-900">
                          <FileText className="w-4 h-4 text-emerald-500" />
                          {item.trustedDocumentTitle}
                        </div>
                        <span className="text-xs text-slate-400">
                          {(item.similarity * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="mt-2 text-sm text-slate-500 line-clamp-3">{item.content}</div>
                      {item.relatedEntryTitle ? (
                        <div className="mt-3 text-xs text-indigo-600">
                          Open entry: {item.relatedEntryTitle}
                        </div>
                      ) : (
                        <div className="mt-3 text-xs text-slate-400">
                          No published entry binding yet
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-sm text-slate-400">
                  {loading ? 'Loading fragment matches...' : 'No semantic fragment match yet.'}
                </div>
              )}
            </section>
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
