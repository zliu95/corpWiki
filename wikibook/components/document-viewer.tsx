'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Image as ImageIcon, Link2 } from 'lucide-react';
import {
  getTrustedDocument,
  getTrustedDocumentArtifactUrl,
  type TrustedDocumentDetail,
} from '../lib/api';
import { RichContent } from './rich-content';
import { injectArtifactMarkdown } from '../lib/normalized-content';

export function DocumentViewer({ trustedDocumentId }: { trustedDocumentId: string }) {
  const [document, setDocument] = useState<TrustedDocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedFragmentId, setSelectedFragmentId] = useState<string | null>(null);
  const normalizedContentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let ignore = false;

    async function load() {
      setLoading(true);
      try {
        const result = await getTrustedDocument(trustedDocumentId);
        if (!ignore) {
          setDocument(result);
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      ignore = true;
    };
  }, [trustedDocumentId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setSelectedFragmentId(params.get('fragment'));
  }, []);

  const artifacts = useMemo(() => {
    if (!document?.artifacts?.length) {
      return [];
    }
    return document.artifacts.map((artifact) => ({
      artifactKey: artifact.artifactKey,
      artifactType: artifact.artifactType,
      description: artifact.description,
    }));
  }, [document]);

  const normalizedContent = useMemo(() => {
    if (!document) return '';
    return injectArtifactMarkdown(document.normalizedContent, artifacts, (artifactKey) =>
      getTrustedDocumentArtifactUrl(trustedDocumentId, artifactKey),
    );
  }, [artifacts, document, trustedDocumentId]);

  const displayBlocks = useMemo(() => {
    if (document?.sourceBlocks?.length) {
      return document.sourceBlocks.map((block) => ({
        id: block.id,
        content: block.content ?? '',
        headingPath: block.headingPath,
        locatorRef: block.locatorRef,
        blockType: block.blockType,
      }));
    }

    return (document?.fragments ?? []).map((fragment) => ({
      id: fragment.id,
      content: fragment.content,
      headingPath: fragment.headingPath,
      locatorRef: fragment.locatorRef,
      blockType: 'CONTENT',
    }));
  }, [document]);

  useEffect(() => {
    if (!document || !selectedFragmentId || !normalizedContentRef.current) {
      return;
    }

    const fragment = document.fragments.find((item) => item.id === selectedFragmentId);
    if (!fragment) {
      return;
    }

    const container = normalizedContentRef.current;
    const candidates = Array.from(
      container.querySelectorAll(
        'h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,td,th',
      ),
    ) as HTMLElement[];

    const normalize = (value: string) =>
      value.replace(/\s+/g, ' ').trim().toLowerCase();
    const fragmentText = normalize(fragment.content);
    const snippet = fragmentText.slice(0, Math.min(fragmentText.length, 48));
    const headingHint = Array.isArray(fragment.headingPath) && fragment.headingPath.length
      ? normalize(fragment.headingPath[fragment.headingPath.length - 1] ?? '')
      : '';

    const target =
      candidates.find((element) => {
        const text = normalize(element.textContent ?? '');
        return snippet.length > 0 && text.includes(snippet);
      }) ??
      candidates.find((element) => {
        const text = normalize(element.textContent ?? '');
        return headingHint.length > 0 && text.includes(headingHint);
      }) ??
      null;

    if (target) {
      target.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [document, normalizedContent, selectedFragmentId]);

  if (loading) {
    return <div className="p-10 text-slate-400">Loading source document…</div>;
  }

  if (!document) {
    return <div className="p-10 text-slate-400">Document not found.</div>;
  }

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <div className="mx-auto max-w-6xl px-8 py-8">
        <div className="mb-8 flex items-center justify-between gap-4">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to reader
            </Link>
            <h1 className="mt-4 text-3xl font-semibold text-slate-900">{document.title}</h1>
            <div className="mt-2 text-sm text-slate-500">
              {document.documentType} · {document.normalizedFormat ?? 'raw'} ·{' '}
              {document.fragmentCount ?? 0} fragments
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 xl:grid-cols-[1.2fr_0.8fr]">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="text-sm font-semibold text-slate-900">Normalized source</div>
            <div ref={normalizedContentRef} className="mt-4">
              <RichContent content={normalizedContent} className="prose-headings:font-semibold" />
            </div>

            {artifacts.length > 0 ? (
              <div className="mt-8 border-t border-slate-200 pt-6">
                <div className="text-sm font-semibold text-slate-900">Artifacts</div>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {artifacts.map((artifact) => (
                    <div key={artifact.artifactKey} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                        <ImageIcon className="w-4 h-4 text-slate-400" />
                        {artifact.description ?? artifact.artifactKey}
                      </div>
                      <div className="mt-2 text-xs text-slate-500">{artifact.artifactType}</div>
                      {artifact.artifactType === 'image' ? (
                        <img
                          src={getTrustedDocumentArtifactUrl(trustedDocumentId, artifact.artifactKey)}
                          alt={artifact.description ?? artifact.artifactKey}
                          className="mt-4 max-h-72 w-full rounded-lg border border-slate-200 object-contain"
                        />
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          <aside className="rounded-2xl border border-slate-200 bg-slate-50 p-6 shadow-sm">
            <div className="text-sm font-semibold text-slate-900">Source fragments</div>
            <div className="mt-4 space-y-3">
              {displayBlocks.map((fragment, index) => (
                <div
                  key={fragment.id}
                  className={`rounded-xl border p-4 ${
                    selectedFragmentId === fragment.id
                      ? 'border-indigo-300 bg-indigo-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-sm font-medium text-slate-900">
                      Block {index + 1}
                    </div>
                    <div className="text-xs text-slate-500">
                      {fragment.locatorRef ?? 'no locator'}
                    </div>
                  </div>
                  {Array.isArray(fragment.headingPath) && fragment.headingPath.length ? (
                    <div className="mt-2 text-xs text-slate-500">
                      {fragment.headingPath.join(' / ')}
                    </div>
                  ) : null}
                  <div className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-700">
                    {fragment.content}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFragmentId(fragment.id);
                      const params = new URLSearchParams(window.location.search);
                      params.set('fragment', fragment.id);
                      window.history.replaceState({}, '', `?${params.toString()}`);
                    }}
                    className="mt-3 inline-flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-700"
                  >
                    <Link2 className="w-3 h-3" />
                    Focus fragment
                  </button>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
