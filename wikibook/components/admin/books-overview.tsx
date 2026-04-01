'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BookOpen, Plus, Trash2 } from 'lucide-react';
import { createBook, deleteBook, getBooks, getEntries, type BookSummary } from '../../lib/api';

type BookCard = BookSummary & {
  entryCount: number;
};

export function BooksOverview() {
  const [books, setBooks] = useState<BookCard[]>([]);
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [bookName, setBookName] = useState('');
  const [bookDescription, setBookDescription] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<BookCard | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh() {
    const result = await getBooks();
    const cards = await Promise.all(
      result.items.map(async (book) => {
        const entries = await getEntries(book.id);
        return {
          ...book,
          entryCount: entries.total,
        };
      }),
    );
    setBooks(cards);
  }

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
      setShowCreate(false);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteBook() {
    if (!deleteTarget) return;

    setDeleteBusy(true);
    try {
      await deleteBook(deleteTarget.id);
      await refresh();
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Books &amp; Entries</h2>
          <p className="text-slate-500 mt-1">
            Manage the structure of your enterprise knowledge base.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((value) => !value)}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm"
        >
          <Plus className="w-4 h-4" />
          New Book
        </button>
      </div>

      {showCreate ? (
        <form
          onSubmit={handleCreateBook}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm grid gap-4 md:grid-cols-[1fr_1fr_auto]"
        >
          <input
            value={bookName}
            onChange={(event) => setBookName(event.target.value)}
            placeholder="Book name"
            className="rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500"
          />
          <input
            value={bookDescription}
            onChange={(event) => setBookDescription(event.target.value)}
            placeholder="Description"
            className="rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {busy ? 'Creating...' : 'Create'}
          </button>
        </form>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {books.map((book) => (
          <div
            key={book.id}
            className="relative rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
          >
            <button
              type="button"
              onClick={() => setDeleteTarget(book)}
              disabled={busy || deleteBusy}
              className="absolute right-5 top-5 inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition-colors hover:border-rose-200 hover:text-rose-600 disabled:opacity-50"
              aria-label={`Delete ${book.name}`}
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <Link href={`/admin/books/${book.id}`} className="block">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="mt-4 text-lg font-semibold text-slate-900">{book.name}</div>
              <div className="mt-2 line-clamp-2 min-h-[2.75rem] text-sm leading-6 text-slate-500">
                {book.description || 'No description yet.'}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <BookOpen className="w-4 h-4" />
                {book.entryCount} Entries
                {book.publishToReader ? (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">Reader</span>
                ) : null}
                {book.publishAsKnowledgeBase ? (
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700">KB</span>
                ) : null}
                {book.taskLocked ? (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">Busy</span>
                ) : null}
              </div>
            </Link>
          </div>
        ))}
      </div>

      {deleteTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 px-4">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="text-lg font-semibold text-slate-900">Delete Book</div>
            <div className="mt-3 text-sm leading-6 text-slate-500">
              删除图书《{deleteTarget.name}》后，将同时删除其内部 entries、paragraph blocks 和相关审核数据。此操作不可恢复。
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleteBusy}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteBook}
                disabled={deleteBusy}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                {deleteBusy ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
