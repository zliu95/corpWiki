import React from 'react';
import { Book as BookIcon, Code, BookOpen, ChevronRight, Library } from 'lucide-react';
import { Book, Entry } from '../data/mockData';
import { cn } from '../lib/utils';
import { motion } from 'motion/react';

interface SidebarProps {
  books: Book[];
  selectedBookId: string | null;
  selectedEntryId: string | null;
  onSelectBook: (id: string) => void;
  onSelectEntry: (id: string) => void;
}

const getIcon = (name: string) => {
  switch (name) {
    case 'Code': return <Code className="w-4 h-4" />;
    case 'BookOpen': return <BookOpen className="w-4 h-4" />;
    default: return <BookIcon className="w-4 h-4" />;
  }
};

export function Sidebar({ books, selectedBookId, selectedEntryId, onSelectBook, onSelectEntry }: SidebarProps) {
  return (
    <div className="w-64 bg-slate-50 border-r border-slate-200 h-full flex flex-col overflow-y-auto">
      <div className="p-4 border-b border-slate-200 flex items-center gap-2 text-slate-800 font-semibold">
        <Library className="w-5 h-5 text-indigo-600" />
        <span>Enterprise WikiBook</span>
      </div>
      
      <div className="p-3 flex-1 overflow-y-auto">
        <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 px-2">
          Knowledge Base
        </div>
        
        <div className="space-y-1">
          {books.map((book) => {
            const isBookSelected = selectedBookId === book.id;
            return (
              <div key={book.id} className="space-y-1">
                <button
                  onClick={() => onSelectBook(book.id)}
                  className={cn(
                    "w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-sm font-medium transition-colors",
                    isBookSelected 
                      ? "bg-indigo-50 text-indigo-700" 
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  )}
                >
                  {getIcon(book.icon)}
                  <span className="flex-1 text-left truncate">{book.title}</span>
                  <ChevronRight className={cn(
                    "w-4 h-4 transition-transform",
                    isBookSelected ? "rotate-90 text-indigo-500" : "text-slate-400"
                  )} />
                </button>
                
                {isBookSelected && (
                  <motion.div 
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    className="pl-6 space-y-1 overflow-hidden"
                  >
                    {book.entries.map((entry) => (
                      <button
                        key={entry.id}
                        onClick={() => onSelectEntry(entry.id)}
                        className={cn(
                          "w-full text-left px-2 py-1.5 rounded-md text-sm transition-colors truncate",
                          selectedEntryId === entry.id
                            ? "bg-indigo-100 text-indigo-800 font-medium"
                            : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        )}
                      >
                        {entry.title}
                      </button>
                    ))}
                  </motion.div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
