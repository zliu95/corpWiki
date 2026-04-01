'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ExternalLink, FileText, Link as LinkIcon, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type { EntryDetail, EvidenceBundle } from '../lib/api';
import { getParagraphEvidence, getTrustedDocumentArtifactUrl } from '../lib/api';
import { cn } from '../lib/utils';
import { RichContent } from './rich-content';

export function EntryContent({ entry }: { entry: EntryDetail }) {
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<Record<string, EvidenceBundle>>({});
  const [loadingVersionId, setLoadingVersionId] = useState<string | null>(null);

  async function handleToggleEvidence(versionId: string) {
    if (activeVersionId === versionId) {
      setActiveVersionId(null);
      return;
    }

    setActiveVersionId(versionId);

    if (evidence[versionId]) {
      return;
    }

    try {
      setLoadingVersionId(versionId);
      const bundle = await getParagraphEvidence(versionId);
      setEvidence((current) => ({ ...current, [versionId]: bundle }));
    } finally {
      setLoadingVersionId(null);
    }
  }

  return (
    <div className="max-w-4xl mx-auto py-12 px-8">
      <div className="mb-8">
        <div className="text-xs uppercase tracking-[0.2em] text-slate-400 font-semibold mb-3">
          {entry.entryType ?? 'ENTRY'}
        </div>
        <h1 className="text-4xl font-bold text-slate-900 tracking-tight">{entry.title}</h1>
        {entry.content ? (
          <div className="mt-4 max-w-3xl text-slate-500">
            <RichContent content={entry.content} className="prose-sm prose-slate" />
          </div>
        ) : null}
      </div>

      {entry.paragraphs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-6 py-8 text-slate-500">
          This node has no published paragraph content yet.
        </div>
      ) : (
        <div className="space-y-10">
          {entry.paragraphs.map((paragraph) => {
            const bundle = evidence[paragraph.versionId];
            const isOpen = activeVersionId === paragraph.versionId;
            const imageMeta =
              paragraph.blockType === 'IMAGE' ? parseImageBlockMetadata(paragraph.content) : null;

            return (
              <div key={paragraph.versionId} className="relative group">
                <div className="prose prose-slate max-w-none text-slate-700 prose-p:leading-9 prose-li:leading-8 prose-headings:font-semibold">
                  {paragraph.blockType === 'IMAGE' ? (
                    <ImageBlock content={paragraph.content} />
                  ) : (
                    <RichContent content={paragraph.content} />
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    onClick={() => handleToggleEvidence(paragraph.versionId)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors border',
                      isOpen
                        ? 'bg-indigo-100 border-indigo-200 text-indigo-800'
                        : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-700',
                    )}
                    >
                    <FileText className="w-3 h-3" />
                    {loadingVersionId === paragraph.versionId
                      ? '加载出处中...'
                      : `查看出处${paragraph.evidenceSetIds.length > 1 ? ` (${paragraph.evidenceSetIds.length})` : ''}`}
                  </button>
                </div>

                <AnimatePresence>
                  {isOpen && bundle ? (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="mt-4 p-4 bg-slate-50 rounded-lg border border-slate-200 shadow-sm relative"
                    >
                      <button
                        onClick={() => setActiveVersionId(null)}
                        className="absolute top-3 right-3 text-slate-400 hover:text-slate-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <div className="space-y-4">
                        {bundle.evidenceSets.map((set) => (
                          <div key={set.id} className="rounded-lg border border-slate-200 bg-white p-4">
                            <div className="flex items-center gap-2 mb-2 text-sm font-semibold text-slate-800">
                              <LinkIcon className="w-4 h-4 text-indigo-500" />
                              出处
                            </div>
                            <div className="mb-3 flex items-start justify-between gap-4">
                              {set.explanation ? (
                                <p className="text-sm text-slate-500">{set.explanation}</p>
                              ) : <div />}
                              {imageMeta?.trustedDocumentId && imageMeta.artifactId ? (
                                <Link
                                  href={`/documents/${imageMeta.trustedDocumentId}`}
                                  className="shrink-0 text-xs text-indigo-600 flex items-center gap-1 hover:text-indigo-700"
                                >
                                  查看原图 <ExternalLink className="w-3 h-3" />
                                </Link>
                              ) : null}
                            </div>
                            <div className="space-y-3">
                              {getDisplayEvidenceFragments(
                                set.fragments,
                                imageMeta?.artifactId ?? null,
                              ).map((fragment) => (
                                <div
                                  key={fragment.fragmentId}
                                  className="rounded-lg border border-slate-100 bg-slate-50 p-3"
                                >
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="text-sm font-medium text-slate-800">
                                      {fragment.trustedDocumentTitle}
                                    </div>
                                    <div className="text-xs text-slate-400">
                                      {fragment.locatorRef ??
                                        (Array.isArray(fragment.headingPath)
                                          ? fragment.headingPath.join(' / ')
                                          : JSON.stringify(fragment.locator))}
                                    </div>
                                  </div>
                                  {Array.isArray(fragment.headingPath) && fragment.headingPath.length ? (
                                    <div className="mt-1 text-xs text-slate-500">
                                      {fragment.headingPath.join(' / ')}
                                    </div>
                                  ) : null}
                                  <div className="mt-2 text-sm text-slate-600 font-mono whitespace-pre-wrap">
                                    {fragment.content}
                                  </div>
                                  <div className="mt-3 flex items-center justify-between gap-3">
                                    <div className="text-[11px] text-slate-400">
                                      {fragment.locatorRef ?? 'fragment'}
                                    </div>
                                    <Link
                                      href={`/documents/${fragment.trustedDocumentId}?fragment=${fragment.fragmentId}`}
                                      className="text-xs text-indigo-600 flex items-center gap-1 hover:text-indigo-700"
                                    >
                                      查看原文 <ExternalLink className="w-3 h-3" />
                                    </Link>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ImageBlock({ content }: { content: string }) {
  const parsed = parseImageBlockMetadata(content);

  if (!parsed?.trustedDocumentId || !parsed.artifactId) {
    return <div className="text-sm text-slate-400">Invalid image block.</div>;
  }

  const src = getTrustedDocumentArtifactUrl(parsed.trustedDocumentId, parsed.artifactId);

  return (
    <figure className="not-prose rounded-2xl border border-slate-200 bg-slate-50 p-3">
      <img src={src} alt={parsed.alt ?? 'Document image'} className="w-full rounded-xl border border-slate-200 bg-white" />
      {parsed.caption ? (
        <figcaption className="mt-3 text-sm text-slate-500">{parsed.caption}</figcaption>
      ) : null}
    </figure>
  );
}

function parseImageBlockMetadata(content: string) {
  try {
    return JSON.parse(content) as {
      trustedDocumentId?: string;
      artifactId?: string;
      alt?: string;
      caption?: string | null;
    };
  } catch {
    return null;
  }
}

function getDisplayEvidenceFragments(
  fragments: EvidenceBundle['evidenceSets'][number]['fragments'],
  preferredArtifactId: string | null,
) {
  const unique = new Map<string, (typeof fragments)[number]>();

  for (const fragment of fragments) {
    const key = [
      fragment.trustedDocumentId,
      fragment.locatorRef ?? '',
      Array.isArray(fragment.headingPath) ? fragment.headingPath.join(' / ') : '',
      fragment.content,
    ].join('::');

    if (!unique.has(key)) {
      unique.set(key, fragment);
    }
  }

  const deduped = [...unique.values()];
  if (!preferredArtifactId) {
    return deduped;
  }

  const matched = deduped.filter((fragment) =>
    Array.isArray(fragment.artifactRefs)
      ? fragment.artifactRefs.includes(preferredArtifactId)
      : false,
  );

  if (matched.length > 0) {
    return matched;
  }

  const firstPerDocument = new Map<string, (typeof fragments)[number]>();
  for (const fragment of deduped) {
    if (!firstPerDocument.has(fragment.trustedDocumentId)) {
      firstPerDocument.set(fragment.trustedDocumentId, fragment);
    }
  }

  return [...firstPerDocument.values()];
}
