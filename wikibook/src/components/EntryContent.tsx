import React, { useState } from 'react';
import { Entry, Doc } from '../data/mockData';
import { FileText, Link as LinkIcon, ExternalLink, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';

interface EntryContentProps {
  entry: Entry;
  docs: Record<string, Doc>;
}

export function EntryContent({ entry, docs }: EntryContentProps) {
  const [activeSource, setActiveSource] = useState<string | null>(null);

  return (
    <div className="max-w-4xl mx-auto py-12 px-8">
      <h1 className="text-4xl font-bold text-slate-900 mb-8 tracking-tight">{entry.title}</h1>
      
      <div className="space-y-8">
        {entry.paragraphs.map((paragraph) => (
          <div key={paragraph.id} className="relative group">
            <p className="text-lg leading-relaxed text-slate-700 font-serif">
              {paragraph.text}
            </p>
            
            {paragraph.sourceIds.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {paragraph.sourceIds.map((sourceId) => {
                  const doc = docs[sourceId];
                  if (!doc) return null;
                  
                  return (
                    <button
                      key={sourceId}
                      onClick={() => setActiveSource(activeSource === sourceId ? null : sourceId)}
                      className={cn(
                        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors border",
                        activeSource === sourceId
                          ? "bg-indigo-100 border-indigo-200 text-indigo-800"
                          : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                      )}
                    >
                      <FileText className="w-3 h-3" />
                      {doc.title}
                    </button>
                  );
                })}
              </div>
            )}
            
            <AnimatePresence>
              {paragraph.sourceIds.map((sourceId) => {
                if (activeSource !== sourceId) return null;
                const doc = docs[sourceId];
                if (!doc) return null;
                
                return (
                  <motion.div
                    key={`source-${sourceId}`}
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="mt-4 p-4 bg-slate-50 rounded-lg border border-slate-200 shadow-sm relative"
                  >
                    <button 
                      onClick={() => setActiveSource(null)}
                      className="absolute top-3 right-3 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <div className="flex items-center gap-2 mb-2 text-sm font-semibold text-slate-800">
                      <LinkIcon className="w-4 h-4 text-indigo-500" />
                      Original Source: {doc.title}
                    </div>
                    <div className="text-sm text-slate-600 font-mono bg-white p-3 rounded border border-slate-100">
                      {doc.snippet}
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1">
                        View Full Document <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </div>
  );
}
