'use client';

import { Book as BookIcon, BookOpen, ChevronRight, FolderTree, Library } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { BookSummary, TocNode } from '../lib/api';
import { cn } from '../lib/utils';

type SidebarProps = {
  books: BookSummary[];
  selectedBookId: string | null;
  selectedEntryId: string | null;
  toc: TocNode[];
  onSelectBook: (id: string) => void;
  onSelectEntry: (id: string) => void;
};

export function Sidebar({
  books,
  selectedBookId,
  selectedEntryId,
  toc,
  onSelectBook,
  onSelectEntry,
}: SidebarProps) {
  const defaultExpanded = useMemo(() => {
    const ids = new Set<string>();
    const visit = (nodes: TocNode[], parentIds: string[] = []) => {
      for (const node of nodes) {
        if (node.id === selectedEntryId) {
          for (const parentId of parentIds) {
            ids.add(parentId);
          }
        }
        if (node.children.length > 0) {
          visit(node.children, [...parentIds, node.id]);
        }
      }
    };
    visit(toc);
    return ids;
  }, [toc, selectedEntryId]);

  const [expanded, setExpanded] = useState<Set<string>>(new Set(defaultExpanded));

  useEffect(() => {
    setExpanded(new Set(defaultExpanded));
  }, [defaultExpanded, selectedBookId]);

  return (
    <aside className="w-72 border-r border-slate-200 bg-slate-50/80 backdrop-blur h-full flex flex-col overflow-y-auto">
      <div className="p-4 border-b border-slate-200 flex items-center gap-2 text-slate-800 font-semibold">
        <Library className="w-5 h-5 text-indigo-600" />
        <span>WikiBook</span>
      </div>

      <div className="p-3 flex-1">
        <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 px-2">
          Books
        </div>

        <div className="space-y-1">
          {books.map((book) => {
            const isSelected = book.id === selectedBookId;
            return (
              <div key={book.id} className="space-y-1">
                <button
                  onClick={() => onSelectBook(book.id)}
                  className={cn(
                    'w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-sm font-medium transition-colors',
                    isSelected
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                  )}
                >
                  <BookIcon className="w-4 h-4" />
                  <span className="flex-1 text-left truncate">{book.name}</span>
                  <ChevronRight
                    className={cn(
                      'w-4 h-4 transition-transform',
                      isSelected ? 'rotate-90 text-indigo-500' : 'text-slate-400',
                    )}
                  />
                </button>

                {isSelected && toc.length > 0 ? (
                  <div className="pl-3">
                    <TreeList
                      nodes={toc}
                      selectedEntryId={selectedEntryId}
                      expanded={expanded}
                      onToggle={(id) =>
                        setExpanded((current) => {
                          const next = new Set(current);
                          if (next.has(id)) next.delete(id);
                          else next.add(id);
                          return next;
                        })
                      }
                      onSelectEntry={onSelectEntry}
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}

function TreeList({
  nodes,
  selectedEntryId,
  expanded,
  onToggle,
  onSelectEntry,
}: {
  nodes: TocNode[];
  selectedEntryId: string | null;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  onSelectEntry: (id: string) => void;
}) {
  return (
    <div className="space-y-1">
      {nodes.map((node) => {
        const isExpanded = expanded.has(node.id);
        const isSelected = node.id === selectedEntryId;
        const hasChildren = node.children.length > 0;

        return (
          <div key={node.id} className="space-y-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  if (hasChildren) {
                    onToggle(node.id);
                  }
                }}
                disabled={!hasChildren}
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded p-1 transition-colors',
                  hasChildren
                    ? 'text-slate-400 hover:bg-slate-200 hover:text-slate-700'
                    : 'cursor-default text-slate-200',
                )}
              >
                <ChevronRight
                  className={cn('w-3.5 h-3.5 transition-transform', hasChildren && isExpanded && 'rotate-90')}
                />
              </button>
              <button
                onClick={() => onSelectEntry(node.id)}
                className={cn(
                  'flex-1 flex items-center gap-2 text-left px-2 py-1.5 rounded-md text-sm transition-colors',
                  isSelected
                    ? 'bg-indigo-100 text-indigo-800 font-medium'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
                )}
              >
                {node.entryType === 'FOLDER' ? (
                  <FolderTree className="w-4 h-4 shrink-0" />
                ) : (
                  <BookOpen className="w-4 h-4 shrink-0" />
                )}
                <span className="truncate">{node.title}</span>
              </button>
            </div>

            {hasChildren && isExpanded ? (
              <div className="pl-4 border-l border-slate-200 ml-3">
                <TreeList
                  nodes={node.children}
                  selectedEntryId={selectedEntryId}
                  expanded={expanded}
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
