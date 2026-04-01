import React, { useState } from 'react';
import { LayoutDashboard, FileText, Library, LogOut, Settings } from 'lucide-react';
import { DocumentsManager } from './admin/DocumentsManager';
import { BooksManager } from './admin/BooksManager';
import { SettingsManager } from './admin/SettingsManager';
import { ReviewItem, Book, Doc } from '../data/mockData';
import { cn } from '../lib/utils';

interface AdminDashboardProps {
  onExit: () => void;
  books: Book[];
  setBooks: React.Dispatch<React.SetStateAction<Book[]>>;
  docs: Record<string, Doc>;
  setDocs: React.Dispatch<React.SetStateAction<Record<string, Doc>>>;
}

export function AdminDashboard({ onExit, books, setBooks, docs, setDocs }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<'books' | 'docs' | 'settings'>('books');
  const [reviewQueue, setReviewQueue] = useState<ReviewItem[]>([]);

  const handleApprove = (item: ReviewItem, targetEntryId: string, editedText: string) => {
    // Remove from queue
    setReviewQueue(prev => prev.filter(q => q.id !== item.id));

    // Add to books
    setBooks(prevBooks => {
      return prevBooks.map(book => {
        if (book.id === item.targetBookId) {
          return {
            ...book,
            entries: book.entries.map(entry => {
              if (entry.id === targetEntryId) {
                return {
                  ...entry,
                  paragraphs: [
                    ...entry.paragraphs,
                    {
                      id: `p-${Date.now()}`,
                      text: editedText,
                      sourceIds: [item.docId]
                    }
                  ]
                };
              }
              return entry;
            })
          };
        }
        return book;
      });
    });

    // Increment generated entries count
    setDocs(prev => ({
      ...prev,
      [item.docId]: {
        ...prev[item.docId],
        generatedEntriesCount: prev[item.docId].generatedEntriesCount + 1
      }
    }));
  };

  return (
    <div className="flex h-screen bg-slate-50 text-slate-900 font-sans overflow-hidden">
      {/* Admin Sidebar */}
      <div className="w-64 bg-slate-900 text-slate-300 flex flex-col shrink-0">
        <div className="p-6 border-b border-slate-800">
          <div className="flex items-center gap-2 text-white font-bold text-lg mb-1">
            <LayoutDashboard className="w-5 h-5 text-indigo-400" />
            Admin Console
          </div>
          <p className="text-xs text-slate-500">WikiBook Management</p>
        </div>

        <nav className="flex-1 p-4 space-y-2">
          <button
            onClick={() => setActiveTab('books')}
            className={cn(
              "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
              activeTab === 'books' ? "bg-indigo-500/10 text-indigo-400" : "hover:bg-slate-800 hover:text-white"
            )}
          >
            <Library className="w-4 h-4" />
            Books & Entries
          </button>

          <button
            onClick={() => setActiveTab('docs')}
            className={cn(
              "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
              activeTab === 'docs' ? "bg-indigo-500/10 text-indigo-400" : "hover:bg-slate-800 hover:text-white"
            )}
          >
            <FileText className="w-4 h-4" />
            Documents
          </button>
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2">
          <button
            onClick={() => setActiveTab('settings')}
            className={cn(
              "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
              activeTab === 'settings' ? "bg-indigo-500/10 text-indigo-400" : "text-slate-400 hover:bg-slate-800 hover:text-white"
            )}
          >
            <Settings className="w-4 h-4" />
            Settings
          </button>
          <button 
            onClick={onExit}
            className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Exit to Reader
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === 'books' && <BooksManager books={books} docs={docs} reviewQueue={reviewQueue} onUpdateQueue={setReviewQueue} onApprove={handleApprove} />}
        {activeTab === 'docs' && <DocumentsManager docs={docs} setDocs={setDocs} />}
        {activeTab === 'settings' && <SettingsManager />}
      </div>
    </div>
  );
}
