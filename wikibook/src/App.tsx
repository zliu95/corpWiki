import React, { useState, useMemo } from 'react';
import { Sidebar } from './components/Sidebar';
import { EntryContent } from './components/EntryContent';
import { AIChat } from './components/AIChat';
import { AdminDashboard } from './components/AdminDashboard';
import { MOCK_BOOKS, Book, INITIAL_DOCS, Doc } from './data/mockData';
import { MessageSquare, BookOpen, ChevronRight, Search, Settings, UserCircle, Shield, LogOut } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from './lib/utils';

export default function App() {
  const [viewMode, setViewMode] = useState<'reader' | 'admin'>('reader');
  const [books, setBooks] = useState<Book[]>(MOCK_BOOKS);
  const [docs, setDocs] = useState<Record<string, Doc>>(INITIAL_DOCS);
  const [userRole, setUserRole] = useState<'admin' | 'user' | null>('admin');
  const [showUserMenu, setShowUserMenu] = useState(false);
  
  const [selectedBookId, setSelectedBookId] = useState<string | null>(books[0]?.id || null);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(books[0]?.entries[0]?.id || null);
  const [isChatOpen, setIsChatOpen] = useState(false);

  const selectedBook = useMemo(() => 
    books.find(b => b.id === selectedBookId) || null
  , [books, selectedBookId]);

  const selectedEntry = useMemo(() => 
    selectedBook?.entries.find(e => e.id === selectedEntryId) || null
  , [selectedBook, selectedEntryId]);

  const handleSelectBook = (id: string) => {
    setSelectedBookId(id);
    const book = books.find(b => b.id === id);
    if (book && book.entries.length > 0) {
      setSelectedEntryId(book.entries[0].id);
    } else {
      setSelectedEntryId(null);
    }
  };

  const handleSelectEntry = (id: string) => {
    setSelectedEntryId(id);
  };

  // Prepare context data for AI Chat based on the currently selected book
  const contextData = useMemo(() => {
    if (!selectedBook) return '';
    return selectedBook.entries.map(entry => {
      return `## ${entry.title}\n${entry.paragraphs.map(p => p.text).join('\n')}`;
    }).join('\n\n');
  }, [selectedBook]);

  if (viewMode === 'admin') {
    return <AdminDashboard onExit={() => setViewMode('reader')} books={books} setBooks={setBooks} docs={docs} setDocs={setDocs} />;
  }

  return (
    <div className="flex h-screen bg-white text-slate-900 overflow-hidden font-sans">
      <Sidebar 
        books={books}
        selectedBookId={selectedBookId}
        selectedEntryId={selectedEntryId}
        onSelectBook={handleSelectBook}
        onSelectEntry={handleSelectEntry}
      />

      <main className="flex-1 flex flex-col relative min-w-0 bg-white">
        {/* Top Navigation Bar */}
        <header className="h-14 border-b border-slate-200 flex items-center justify-between px-6 bg-white shrink-0 z-10">
          <div className="flex items-center gap-2 text-sm text-slate-500 font-medium">
            {selectedBook && (
              <>
                <span className="hover:text-slate-800 cursor-pointer transition-colors">{selectedBook.title}</span>
                {selectedEntry && (
                  <>
                    <ChevronRight className="w-4 h-4" />
                    <span className="text-slate-900">{selectedEntry.title}</span>
                  </>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-4">
            <div className="relative hidden md:block">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input 
                type="text" 
                placeholder="Search knowledge base..." 
                className="pl-9 pr-4 py-1.5 bg-slate-100 border-transparent focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 rounded-lg text-sm transition-all outline-none w-64"
              />
            </div>
            {userRole === 'admin' && (
              <button 
                onClick={() => setViewMode('admin')}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <Settings className="w-4 h-4" />
                Admin
              </button>
            )}
            <button 
              onClick={() => setIsChatOpen(!isChatOpen)}
              className={cn(
                "flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all",
                isChatOpen 
                  ? "bg-indigo-100 text-indigo-700 shadow-inner" 
                  : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm hover:shadow"
              )}
            >
              <MessageSquare className="w-4 h-4" />
              Ask AI
            </button>

            {/* User Menu */}
            <div className="relative">
              <button
                onClick={() => setShowUserMenu(!showUserMenu)}
                className="flex items-center justify-center w-8 h-8 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors border border-slate-200"
              >
                <UserCircle className="w-5 h-5" />
              </button>

              <AnimatePresence>
                {showUserMenu && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-48 bg-white rounded-xl shadow-lg border border-slate-200 py-1 z-50"
                  >
                    <div className="px-4 py-3 border-b border-slate-100">
                      <p className="text-sm font-medium text-slate-900">
                        {userRole === 'admin' ? 'Admin User' : userRole === 'user' ? 'Standard User' : 'Guest'}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {userRole ? 'Logged in' : 'Not logged in'}
                      </p>
                    </div>
                    <div className="py-1">
                      <button onClick={() => { setUserRole('admin'); setShowUserMenu(false); }} className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2">
                        <Shield className="w-4 h-4 text-indigo-500" /> Switch to Admin
                      </button>
                      <button onClick={() => { setUserRole('user'); setShowUserMenu(false); }} className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2">
                        <UserCircle className="w-4 h-4 text-slate-500" /> Switch to User
                      </button>
                      <button onClick={() => { setUserRole(null); setShowUserMenu(false); setViewMode('reader'); }} className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2">
                        <LogOut className="w-4 h-4" /> Log out
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto relative">
          <AnimatePresence mode="wait">
            {selectedEntry ? (
              <motion.div
                key={selectedEntry.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
              >
                <EntryContent entry={selectedEntry} docs={docs} />
              </motion.div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-slate-400">
                <BookOpen className="w-16 h-16 mb-4 opacity-20" />
                <p className="text-lg font-medium">Select an entry to read</p>
              </div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* AI Chat Panel */}
      <AIChat 
        isOpen={isChatOpen} 
        onClose={() => setIsChatOpen(false)} 
        contextData={contextData}
      />
    </div>
  );
}
