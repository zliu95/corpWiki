import React, { useState } from 'react';
import { ReviewItem, Book, Doc } from '../../data/mockData';
import { Check, X, Edit3, BookOpen } from 'lucide-react';

interface ReviewQueueProps {
  queue: ReviewItem[];
  book: Book;
  docs: Record<string, Doc>;
  onUpdateQueue: (newQueue: ReviewItem[]) => void;
  onApprove: (item: ReviewItem, targetEntryId: string, editedText: string) => void;
}

export function ReviewQueue({ queue, book, docs, onUpdateQueue, onApprove }: ReviewQueueProps) {
  const pendingItems = queue.filter(q => q.status === 'pending');

  const handleReject = (id: string) => {
    onUpdateQueue(queue.filter(item => item.id !== id));
  };

  if (pendingItems.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-[40vh] text-slate-400">
        <Check className="w-16 h-16 mb-4 opacity-20" />
        <p className="text-lg font-medium">Review queue is empty for this book</p>
        <p className="text-sm mt-2">Generate new entries from the Documents tab.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {pendingItems.map(item => (
        <ReviewCard 
          key={item.id} 
          item={item} 
          book={book} 
          docs={docs}
          onApprove={onApprove} 
          onReject={() => handleReject(item.id)} 
        />
      ))}
    </div>
  );
}

function ReviewCard({ item, book, docs, onApprove, onReject }: { item: ReviewItem, book: Book, docs: Record<string, Doc>, onApprove: any, onReject: any }) {
  const doc = docs[item.docId];
  const [text, setText] = useState(item.generatedText);
  const [selectedEntryId, setSelectedEntryId] = useState(book.entries[0]?.id || '');

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
      <div className="bg-slate-50 px-5 py-3 border-b border-slate-200 flex justify-between items-center">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <span className="px-2 py-0.5 bg-amber-100 text-amber-700 rounded text-xs uppercase tracking-wider font-bold">Pending Review</span>
          Source: {doc?.title}
        </div>
      </div>
      
      <div className="p-5 grid grid-cols-2 gap-6">
        <div>
          <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Original Document Snippet</h4>
          <div className="bg-slate-50 p-4 rounded-lg border border-slate-100 text-sm text-slate-600 font-mono h-48 overflow-y-auto">
            {doc?.snippet}
          </div>
        </div>

        <div className="flex flex-col">
          <h4 className="text-xs font-semibold text-indigo-500 uppercase tracking-wider mb-3 flex items-center gap-1">
            <Edit3 className="w-3 h-3" /> AI Generated Paragraph
          </h4>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="flex-1 w-full bg-white p-4 rounded-lg border border-indigo-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 text-sm text-slate-800 resize-none outline-none transition-all shadow-inner"
          />
        </div>
      </div>

      <div className="bg-slate-50 px-5 py-4 border-t border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-slate-600 flex items-center gap-1">
            <BookOpen className="w-4 h-4" /> Publish to Entry:
          </span>
          <select 
            value={selectedEntryId} 
            onChange={(e) => setSelectedEntryId(e.target.value)}
            className="text-sm border border-slate-300 rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500 py-1.5 px-3 outline-none"
          >
            {book.entries.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select>
        </div>

        <div className="flex items-center gap-3">
          <button 
            onClick={onReject}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-2"
          >
            <X className="w-4 h-4" /> Reject
          </button>
          <button 
            onClick={() => onApprove(item, selectedEntryId, text)}
            className="px-4 py-2 text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 rounded-lg transition-colors flex items-center gap-2 shadow-sm"
          >
            <Check className="w-4 h-4" /> Approve & Publish
          </button>
        </div>
      </div>
    </div>
  );
}
