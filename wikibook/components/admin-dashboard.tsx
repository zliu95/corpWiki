'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { FileText, LayoutDashboard, Library, LogOut, Settings, Settings2 } from 'lucide-react';
import { BooksManager } from './admin/books-manager';
import { DocumentsManager } from './admin/documents-manager';
import { ReviewQueue } from './admin/review-queue';
import { SettingsManager } from './admin/settings-manager';
import {
  getAnalysisJobs,
  getBookToc,
  getBooks,
  getEntries,
  getReviewTasks,
  getRewriteJobs,
  getSourceAssets,
  getTrustedDocuments,
  type AnalysisJobSummary,
  type BookSummary,
  type EntrySummary,
  type ReviewTask,
  type RewriteJobSummary,
  type SourceAssetSummary,
  type TocNode,
  type TrustedDocumentSummary,
} from '../lib/api';
import { cn } from '../lib/utils';

export function AdminDashboard() {
  const [activeTab, setActiveTab] = useState<'books' | 'docs' | 'review' | 'settings'>('books');
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [entries, setEntries] = useState<EntrySummary[]>([]);
  const [toc, setToc] = useState<TocNode[]>([]);
  const [sourceAssets, setSourceAssets] = useState<SourceAssetSummary[]>([]);
  const [trustedDocuments, setTrustedDocuments] = useState<TrustedDocumentSummary[]>([]);
  const [linkedTrustedDocuments, setLinkedTrustedDocuments] = useState<TrustedDocumentSummary[]>([]);
  const [analysisJobs, setAnalysisJobs] = useState<AnalysisJobSummary[]>([]);
  const [rewriteJobs, setRewriteJobs] = useState<RewriteJobSummary[]>([]);
  const [reviewTasks, setReviewTasks] = useState<ReviewTask[]>([]);

  useEffect(() => {
    void refreshBooks();
    void refreshReviewTasks();
    void refreshDocumentsData();
  }, []);

  useEffect(() => {
    if (!selectedBookId) return;
    void refreshBookScopedData(selectedBookId);
  }, [selectedBookId]);

  async function refreshBooks() {
    const result = await getBooks();
    setBooks(result.items);
    setSelectedBookId((current) => current ?? result.items[0]?.id ?? null);
  }

  async function refreshReviewTasks() {
    const result = await getReviewTasks({
      status: 'pending',
      pageSize: 100,
    });
    setReviewTasks(result.items);
  }

  async function refreshBookScopedData(bookId: string) {
    const [entryResult, tocResult, trustedResult, rewriteResult] = await Promise.all([
      getEntries(bookId),
      getBookToc(bookId),
      getTrustedDocuments(bookId),
      getRewriteJobs(bookId),
    ]);

    setEntries(entryResult.items);
    setToc(tocResult);
    setLinkedTrustedDocuments(trustedResult.items);
    setRewriteJobs(rewriteResult.items);
  }

  async function refreshDocumentsData() {
    const [assetResult, trustedResult, analysisResult] = await Promise.all([
      getSourceAssets(),
      getTrustedDocuments(),
      getAnalysisJobs(),
    ]);

    setSourceAssets(assetResult.items);
    setTrustedDocuments(trustedResult.items);
    setAnalysisJobs(analysisResult.items);
  }

  async function refreshAll() {
    await Promise.all([
      refreshBooks(),
      refreshReviewTasks(),
      refreshDocumentsData(),
      selectedBookId ? refreshBookScopedData(selectedBookId) : Promise.resolve(),
    ]);
  }

  return (
    <div className="flex h-screen bg-slate-50 text-slate-900 font-sans overflow-hidden">
      <aside className="w-64 bg-slate-900 text-slate-300 flex flex-col shrink-0">
        <div className="p-6 border-b border-slate-800">
          <div className="flex items-center gap-2 text-white font-bold text-lg">
            <LayoutDashboard className="w-5 h-5 text-indigo-400" />
            Admin Console
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-2">
          <button
            onClick={() => setActiveTab('books')}
            className={cn(
              'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
              activeTab === 'books'
                ? 'bg-indigo-500/10 text-indigo-400'
                : 'hover:bg-slate-800 hover:text-white',
            )}
          >
            <Library className="w-4 h-4" />
            Books & Entries
          </button>
          <button
            onClick={() => setActiveTab('docs')}
            className={cn(
              'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
              activeTab === 'docs'
                ? 'bg-indigo-500/10 text-indigo-400'
                : 'hover:bg-slate-800 hover:text-white',
            )}
          >
            <FileText className="w-4 h-4" />
            Documents
          </button>
          <button
            onClick={() => setActiveTab('review')}
            className={cn(
              'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
              activeTab === 'review'
                ? 'bg-indigo-500/10 text-indigo-400'
                : 'hover:bg-slate-800 hover:text-white',
            )}
          >
            <Settings2 className="w-4 h-4" />
            Review Queue
          </button>
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2">
          <button
            onClick={() => setActiveTab('settings')}
            className={cn(
              'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
              activeTab === 'settings'
                ? 'bg-indigo-500/10 text-indigo-400'
                : 'text-slate-400 hover:bg-slate-800 hover:text-white',
            )}
          >
            <Settings className="w-4 h-4" />
            Settings
          </button>
          <Link
            href="/"
            className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Exit to Reader
          </Link>
        </div>
      </aside>

      <div className="flex-1 overflow-y-auto">
        {activeTab === 'books' ? (
          <BooksManager
            books={books}
            selectedBookId={selectedBookId}
            entries={entries}
            toc={toc}
            sourceAssets={sourceAssets}
            trustedDocuments={trustedDocuments}
            linkedTrustedDocumentIds={linkedTrustedDocuments.map((document) => document.id)}
            onSelectBook={setSelectedBookId}
            onRefresh={refreshAll}
          />
        ) : null}

        {activeTab === 'docs' ? (
          <DocumentsManager
            sourceAssets={sourceAssets}
            trustedDocuments={trustedDocuments}
            analysisJobs={analysisJobs}
            onRefresh={refreshAll}
          />
        ) : null}

        {activeTab === 'review' ? (
          <div className="p-8 max-w-6xl mx-auto">
            <div className="mb-8">
              <h2 className="text-2xl font-bold text-slate-900">Review Queue</h2>
              <p className="text-slate-500 mt-1">Approve or reject trusted documents and rewrite candidates.</p>
            </div>
            <ReviewQueue tasks={reviewTasks} onChange={refreshAll} />
          </div>
        ) : null}

        {activeTab === 'settings' ? <SettingsManager /> : null}
      </div>
    </div>
  );
}
