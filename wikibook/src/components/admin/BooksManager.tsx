import React, { useState } from 'react';
import { Book, Doc, ReviewItem } from '../../data/mockData';
import { BookOpen, FileText, ChevronRight, Plus, ArrowLeft, CheckSquare, Sparkles, Loader2 } from 'lucide-react';
import { ReviewQueue } from './ReviewQueue';
import { GoogleGenAI } from '@google/genai';
import { cn } from '../../lib/utils';

interface BooksManagerProps {
  books: Book[];
  docs: Record<string, Doc>;
  reviewQueue: ReviewItem[];
  onUpdateQueue: (newQueue: ReviewItem[]) => void;
  onApprove: (item: ReviewItem, targetEntryId: string, editedText: string) => void;
}

export function BooksManager({ books, docs, reviewQueue, onUpdateQueue, onApprove }: BooksManagerProps) {
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'entries' | 'review'>('entries');
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string>('');

  const trustedDocs = Object.values(docs).filter(d => d.status === 'trusted');

  const handleGenerate = async () => {
    if (!selectedDocId || !selectedBookId) return alert("Please select a trusted document");
    setGeneratingId(selectedDocId);
    try {
      const doc = docs[selectedDocId];
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) throw new Error("GEMINI_API_KEY is missing");
      
      const ai = new GoogleGenAI({ apiKey });
      
      const prompt = `You are an expert technical writer. Convert the following raw document snippet into a clear, professional paragraph suitable for an enterprise knowledge base (wiki). 
      
Document Title: ${doc.title}
Raw Snippet: ${doc.snippet}

Output ONLY the generated paragraph text, without any markdown formatting or extra conversational text.`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-pro-preview',
        contents: prompt,
      });

      onUpdateQueue([
        ...reviewQueue,
        {
          id: Date.now().toString(),
          docId: selectedDocId,
          targetBookId: selectedBookId,
          generatedText: response.text || 'Failed to generate text.',
          status: 'pending'
        }
      ]);
      
      // Switch to review tab to see the newly generated item
      setActiveTab('review');
      setSelectedDocId('');
    } catch (error) {
      console.error("Generation failed:", error);
      alert("Failed to generate entry. Check console for details.");
    } finally {
      setGeneratingId(null);
    }
  };

  if (selectedBookId) {
    const book = books.find(b => b.id === selectedBookId);
    if (!book) return null;

    const bookQueue = reviewQueue.filter(q => q.targetBookId === selectedBookId);
    const pendingCount = bookQueue.filter(q => q.status === 'pending').length;

    return (
      <div className="p-8 max-w-6xl mx-auto">
        <button 
          onClick={() => setSelectedBookId(null)}
          className="flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-900 mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Books
        </button>

        <div className="flex items-center gap-4 mb-8">
          <div className="p-3 bg-indigo-100 text-indigo-600 rounded-xl shadow-sm">
            <BookOpen className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-slate-900">{book.title}</h2>
            <p className="text-slate-500 mt-1">{book.description}</p>
          </div>
        </div>

        <div className="flex border-b border-slate-200 mb-6">
          <button
            onClick={() => setActiveTab('entries')}
            className={cn(
              "px-6 py-3 text-sm font-medium border-b-2 transition-colors",
              activeTab === 'entries' ? "border-indigo-500 text-indigo-600" : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
            )}
          >
            Entries
          </button>
          <button
            onClick={() => setActiveTab('review')}
            className={cn(
              "px-6 py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2",
              activeTab === 'review' ? "border-indigo-500 text-indigo-600" : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
            )}
          >
            Review Queue
            {pendingCount > 0 && (
              <span className="bg-indigo-100 text-indigo-700 text-[10px] font-bold px-2 py-0.5 rounded-full">
                {pendingCount}
              </span>
            )}
          </button>
        </div>

        {activeTab === 'entries' && (
          <div className="space-y-6">
            {/* Generate Section */}
            <div className="bg-indigo-50 rounded-xl border border-indigo-100 p-5">
              <h3 className="text-sm font-bold text-indigo-900 mb-3 flex items-center gap-2">
                <Sparkles className="w-4 h-4" /> Generate New Entry from Document
              </h3>
              <div className="flex gap-3">
                <select 
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  className="flex-1 text-sm border border-indigo-200 rounded-lg shadow-sm focus:ring-indigo-500 focus:border-indigo-500 py-2 px-3 outline-none bg-white"
                >
                  <option value="">-- Select a Trusted Document --</option>
                  {trustedDocs.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}
                </select>
                <button
                  onClick={handleGenerate}
                  disabled={!selectedDocId || generatingId !== null}
                  className={cn(
                    "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all shadow-sm shrink-0",
                    !selectedDocId || generatingId !== null
                      ? "bg-indigo-200 text-indigo-400 cursor-not-allowed"
                      : "bg-indigo-600 text-white hover:bg-indigo-700"
                  )}
                >
                  {generatingId ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {generatingId ? 'Generating...' : 'Generate AI Entry'}
                </button>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-0">
                {book.entries.map((entry, idx) => (
                  <div key={entry.id} className={cn("px-5 py-4 flex items-center justify-between hover:bg-slate-50 transition-colors", idx !== book.entries.length - 1 && "border-b border-slate-100")}>
                    <div className="flex items-center gap-3">
                      <FileText className="w-5 h-5 text-slate-400" />
                      <span className="font-medium text-slate-700">{entry.title}</span>
                      <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">{entry.paragraphs.length} paragraphs</span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300" />
                  </div>
                ))}
                <div className="px-5 py-4 bg-slate-50/50 border-t border-slate-100">
                  <button className="text-sm text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1 transition-colors">
                    <Plus className="w-4 h-4" /> Add New Entry
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'review' && (
          <ReviewQueue 
            queue={bookQueue} 
            book={book} 
            docs={docs} 
            onUpdateQueue={onUpdateQueue} 
            onApprove={onApprove} 
          />
        )}
      </div>
    );
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-8">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Books & Entries</h2>
          <p className="text-slate-500 mt-1">Manage the structure of your enterprise knowledge base.</p>
        </div>
        <button className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors text-sm font-medium shadow-sm">
          <Plus className="w-4 h-4" />
          New Book
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {books.map(book => {
          const pendingCount = reviewQueue.filter(q => q.targetBookId === book.id && q.status === 'pending').length;
          
          return (
            <div 
              key={book.id} 
              onClick={() => setSelectedBookId(book.id)}
              className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 cursor-pointer hover:shadow-md hover:border-indigo-300 transition-all group"
            >
              <div className="flex items-start justify-between mb-4">
                <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl group-hover:bg-indigo-100 transition-colors">
                  <BookOpen className="w-6 h-6" />
                </div>
                {pendingCount > 0 && (
                  <span className="flex items-center gap-1 bg-amber-100 text-amber-700 text-xs font-bold px-2.5 py-1 rounded-full">
                    <CheckSquare className="w-3 h-3" /> {pendingCount} to review
                  </span>
                )}
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-2">{book.title}</h3>
              <p className="text-sm text-slate-500 mb-4 line-clamp-2">{book.description}</p>
              <div className="flex items-center gap-4 text-sm text-slate-500">
                <span className="flex items-center gap-1"><FileText className="w-4 h-4" /> {book.entries.length} Entries</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
