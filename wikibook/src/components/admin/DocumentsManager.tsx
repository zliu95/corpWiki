import React, { useState } from 'react';
import { Doc } from '../../data/mockData';
import { FileText, ScanText, CheckCircle, Plus, File, Link as LinkIcon, Info, Layers } from 'lucide-react';
import { cn } from '../../lib/utils';

export function DocumentsManager({ docs, setDocs }: { docs: Record<string, Doc>, setDocs: React.Dispatch<React.SetStateAction<Record<string, Doc>>> }) {
  const [processingId, setProcessingId] = useState<string | null>(null);

  const handleRecognize = (id: string) => {
    setProcessingId(id);
    setTimeout(() => {
      setDocs(prev => ({
        ...prev,
        [id]: { 
          ...prev[id], 
          status: 'recognized', 
          summary: prev[id].summary || 'Automatically extracted summary from document content.' 
        }
      }));
      setProcessingId(null);
    }, 1500);
  };

  const handleApprove = (id: string) => {
    setDocs(prev => ({
      ...prev,
      [id]: { ...prev[id], status: 'trusted' }
    }));
  };

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-8">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Documents</h2>
          <p className="text-slate-500 mt-1">Manage source documents, run content recognition, and generate entries.</p>
        </div>
        <button className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors text-sm font-medium shadow-sm">
          <Plus className="w-4 h-4" />
          Upload Document
        </button>
      </div>

      <div className="grid gap-6">
        {Object.values(docs).map((doc) => (
          <div key={doc.id} className={cn("bg-white rounded-xl border shadow-sm overflow-hidden flex flex-col transition-all", doc.status === 'trusted' ? "border-emerald-200" : "border-slate-200")}>
            <div className={cn("px-5 py-3 border-b flex justify-between items-center", doc.status === 'trusted' ? "bg-emerald-50/50 border-emerald-100" : "bg-slate-50 border-slate-200")}>
              <div className="flex items-center gap-3">
                <span className={cn(
                  "px-2.5 py-1 rounded text-xs uppercase tracking-wider font-bold",
                  doc.status === 'trusted' ? "bg-emerald-100 text-emerald-700" :
                  doc.status === 'recognized' ? "bg-blue-100 text-blue-700" : "bg-slate-200 text-slate-600"
                )}>
                  {doc.status === 'trusted' ? 'Trusted' : doc.status === 'recognized' ? 'Recognized' : 'Raw'}
                </span>
                <span className="text-sm font-medium text-slate-500 flex items-center gap-1">
                  <File className="w-4 h-4" /> {doc.type}
                </span>
                <span className="text-sm text-slate-400 flex items-center gap-1">
                  <LinkIcon className="w-4 h-4" /> {doc.url}
                </span>
              </div>
              {doc.status === 'trusted' && (
                <div className="flex items-center gap-2 text-sm">
                  <Layers className="w-4 h-4 text-emerald-500" />
                  <span className="font-medium text-slate-700">{doc.generatedEntriesCount}</span>
                  <span className="text-slate-500">entries generated</span>
                </div>
              )}
            </div>
            
            <div className="p-5 flex items-start justify-between gap-6">
              <div className="flex-1 space-y-4">
                <h3 className="text-lg font-bold text-slate-900">{doc.title}</h3>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1">
                      <Info className="w-3 h-3" /> Summary
                    </h4>
                    <p className="text-sm text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-100 h-24 overflow-y-auto">
                      {doc.summary || <span className="text-slate-400 italic">No summary available. Run content recognition.</span>}
                    </p>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1">
                      <FileText className="w-3 h-3" /> Raw Snippet
                    </h4>
                    <p className="text-sm text-slate-600 font-mono bg-slate-50 p-3 rounded-lg border border-slate-100 h-24 overflow-y-auto">
                      {doc.snippet}
                    </p>
                  </div>
                </div>
              </div>

              <div className="shrink-0 flex flex-col gap-3 pt-1 w-48">
                {doc.status === 'raw' && (
                  <button
                    onClick={() => handleRecognize(doc.id)}
                    disabled={processingId === doc.id}
                    className={cn(
                      "flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all shadow-sm w-full",
                      processingId === doc.id
                        ? "bg-blue-50 text-blue-400 cursor-not-allowed"
                        : "bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
                    )}
                  >
                    <ScanText className={cn("w-4 h-4", processingId === doc.id && "animate-pulse")} />
                    {processingId === doc.id ? 'Processing...' : '内容识别'}
                  </button>
                )}

                {doc.status === 'recognized' && (
                  <button
                    onClick={() => handleApprove(doc.id)}
                    className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all shadow-sm w-full bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <CheckCircle className="w-4 h-4" />
                    人工审核
                  </button>
                )}

                {doc.status === 'trusted' && (
                  <div className="flex flex-col items-center justify-center p-4 bg-emerald-50 rounded-lg border border-emerald-100 text-emerald-700 text-sm text-center h-full">
                    <CheckCircle className="w-6 h-6 mb-2 opacity-50" />
                    <span className="font-medium">Ready for generation</span>
                    <span className="text-xs opacity-70 mt-1">Go to Books & Entries to generate content</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
