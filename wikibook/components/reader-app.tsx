'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { BookOpen, ChevronRight, MessageSquare, Settings } from 'lucide-react';
import { AIChat } from './ai-chat';
import { EntryContent } from './entry-content';
import { HeaderSearch } from './header-search';
import { Sidebar } from './sidebar';
import { getBookToc, getBooks, getEntry, type BookSummary, type EntryDetail, type TocNode } from '../lib/api';
import { cn } from '../lib/utils';

export function ReaderApp() {
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [toc, setToc] = useState<TocNode[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<EntryDetail | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let ignore = false;

    async function loadBooks() {
      try {
        const result = await getBooks();
        if (ignore) return;
        setBooks(result.items);
        const firstPublishedBook = result.items.find((book) => book.publishToReader) ?? result.items[0];
        if (firstPublishedBook) {
          setSelectedBookId((current) => current ?? firstPublishedBook.id);
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    }

    void loadBooks();

    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    if (!selectedBookId) return;
    const bookId = selectedBookId;

    async function loadToc() {
      const result = await getBookToc(bookId);
      if (ignore) return;
      setToc(result);
      const firstNode = findFirstReadableNode(result);
      setSelectedEntryId((current) => {
        if (current && containsNode(result, current)) return current;
        return firstNode?.id ?? result[0]?.id ?? null;
      });
    }

    void loadToc();

    return () => {
      ignore = true;
    };
  }, [selectedBookId]);

  useEffect(() => {
    let ignore = false;
    if (!selectedEntryId) {
      setSelectedEntry(null);
      return;
    }
    const entryId = selectedEntryId;

    async function loadEntry() {
      const result = await getEntry(entryId);
      if (!ignore) {
        setSelectedEntry(result);
      }
    }

    void loadEntry();

    return () => {
      ignore = true;
    };
  }, [selectedEntryId]);

  const selectedBook = useMemo(
    () => books.find((book) => book.id === selectedBookId) ?? null,
    [books, selectedBookId],
  );
  const visibleBooks = useMemo(
    () => books.filter((book) => book.publishToReader),
    [books],
  );

  useEffect(() => {
    if (!visibleBooks.length) {
      return;
    }

    const stillVisible = visibleBooks.some((book) => book.id === selectedBookId);
    if (!stillVisible) {
      setSelectedBookId(visibleBooks[0].id);
    }
  }, [visibleBooks, selectedBookId]);
  const breadcrumb = useMemo(
    () => (selectedEntryId ? findNodePath(toc, selectedEntryId) : []),
    [toc, selectedEntryId],
  );

  return (
    <div className="flex h-screen bg-white text-slate-900 overflow-hidden font-sans">
      <Sidebar
        books={visibleBooks}
        selectedBookId={selectedBookId}
        selectedEntryId={selectedEntryId}
        toc={toc}
        onSelectBook={setSelectedBookId}
        onSelectEntry={setSelectedEntryId}
      />

      <main className="flex-1 flex flex-col relative min-w-0 bg-white">
        <header className="h-14 border-b border-slate-200 flex items-center justify-between px-6 bg-white shrink-0 z-10">
          <div className="flex items-center gap-2 text-sm text-slate-500 font-medium overflow-hidden">
            {selectedBook ? (
              <>
                <span className="truncate">{selectedBook.name}</span>
                {breadcrumb.map((node) => (
                  <span key={node.id} className="contents">
                    <ChevronRight className="w-4 h-4 shrink-0" />
                    <span className="truncate text-slate-900">{node.title}</span>
                  </span>
                ))}
              </>
            ) : null}
          </div>

          <div className="flex items-center gap-4">
            <HeaderSearch
              bookId={selectedBookId}
              toc={toc}
              onSelectEntry={setSelectedEntryId}
            />
            <Link
              href="/admin"
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <Settings className="w-4 h-4" />
              Admin
            </Link>
            <button
              onClick={() => setIsChatOpen((current) => !current)}
              className={cn(
                'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all',
                isChatOpen
                  ? 'bg-indigo-100 text-indigo-700 shadow-inner'
                  : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm hover:shadow',
              )}
            >
              <MessageSquare className="w-4 h-4" />
              Ask AI
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto relative">
          {loading ? (
            <EmptyState title="Loading books..." />
          ) : visibleBooks.length === 0 ? (
            <EmptyState title="No published books yet" />
          ) : selectedEntry ? (
            <EntryContent entry={selectedEntry} />
          ) : (
            <EmptyState title="Select an entry to read" />
          )}
        </div>
      </main>

      <AIChat
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
        bookId={selectedBookId}
        bookName={selectedBook?.name}
      />
    </div>
  );
}

function EmptyState({ title }: { title: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-full text-slate-400">
      <BookOpen className="w-16 h-16 mb-4 opacity-20" />
      <p className="text-lg font-medium">{title}</p>
    </div>
  );
}

function findFirstReadableNode(nodes: TocNode[]): TocNode | null {
  for (const node of nodes) {
    if (node.entryType === 'ENTRY' || node.entryType === 'SECTION' || node.content) {
      return node;
    }
    const nested = findFirstReadableNode(node.children);
    if (nested) return nested;
  }
  return nodes[0] ?? null;
}

function containsNode(nodes: TocNode[], id: string): boolean {
  for (const node of nodes) {
    if (node.id === id) return true;
    if (containsNode(node.children, id)) return true;
  }
  return false;
}

function findNodePath(nodes: TocNode[], id: string, trail: TocNode[] = []): TocNode[] {
  for (const node of nodes) {
    const nextTrail = [...trail, node];
    if (node.id === id) {
      return nextTrail;
    }
    const nested = findNodePath(node.children, id, nextTrail);
    if (nested.length > 0) {
      return nested;
    }
  }
  return [];
}
