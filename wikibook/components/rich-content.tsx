'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X, ZoomIn } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '../lib/utils';

function looksLikeHtml(content: string) {
  return /<\/?[a-z][\s\S]*>/i.test(content);
}

export function RichContent({
  content,
  className,
}: {
  content: string;
  className?: string;
}) {
  const imageGallery = useMemo(() => extractImagesFromContent(content), [content]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  if (!content.trim()) {
    return null;
  }

  if (looksLikeHtml(content)) {
    return (
      <>
        <div
          className={cn(
            'content-prose prose prose-slate max-w-none',
            className,
          )}
          dangerouslySetInnerHTML={{ __html: content }}
        />
        <ImageLightbox
          images={imageGallery}
          activeIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
        />
      </>
    );
  }

  return (
    <>
      <div className={cn('content-prose prose prose-slate max-w-none', className)}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            h1: ({ children }) => (
              <h1 className="mt-8 text-3xl font-semibold tracking-tight text-slate-950 first:mt-0">
                {children}
              </h1>
            ),
            h2: ({ children }) => (
              <h2 className="mt-10 border-b border-slate-200 pb-3 text-2xl font-semibold tracking-tight text-slate-900 first:mt-0">
                {children}
              </h2>
            ),
            h3: ({ children }) => (
              <h3 className="mt-8 text-xl font-semibold text-slate-900">{children}</h3>
            ),
            p: ({ children }) => (
              <p className="my-4 text-[15px] leading-8 text-slate-700">{children}</p>
            ),
            ul: ({ children }) => (
              <ul className="my-5 list-disc space-y-2 pl-6 text-[15px] leading-8 text-slate-700">
                {children}
              </ul>
            ),
            ol: ({ children }) => (
              <ol className="my-5 list-decimal space-y-2 pl-6 text-[15px] leading-8 text-slate-700">
                {children}
              </ol>
            ),
            li: ({ children }) => <li className="pl-1 marker:text-slate-400">{children}</li>,
            blockquote: ({ children }) => (
              <blockquote className="my-6 rounded-r-xl border-l-4 border-indigo-300 bg-indigo-50/50 px-4 py-3 text-slate-700">
                {children}
              </blockquote>
            ),
            hr: () => <hr className="my-8 border-slate-200" />,
            img: ({ src, alt }) =>
              typeof src === 'string' ? (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIndex(
                      imageGallery.findIndex((image) => image.src === src) >= 0
                        ? imageGallery.findIndex((image) => image.src === src)
                        : 0,
                    )
                  }
                  className="group my-6 block w-full text-left"
                >
                  <span className="relative block overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-2 shadow-sm transition hover:border-slate-300 hover:shadow-md">
                    <img
                      src={src}
                      alt={alt ?? ''}
                      className="max-h-[28rem] w-full rounded-xl bg-white object-contain"
                    />
                    <span className="absolute right-4 top-4 inline-flex items-center gap-1 rounded-full bg-slate-950/75 px-3 py-1 text-xs font-medium text-white opacity-0 transition group-hover:opacity-100">
                      <ZoomIn className="h-3.5 w-3.5" />
                      查看大图
                    </span>
                  </span>
                  {alt ? (
                    <span className="mt-2 block text-center text-sm text-slate-500">{alt}</span>
                  ) : null}
                </button>
              ) : null,
            table: ({ children }) => (
              <div className="my-6 overflow-x-auto rounded-2xl border border-slate-200">
                <table className="min-w-full border-collapse text-sm">{children}</table>
              </div>
            ),
            th: ({ children }) => (
              <th className="border border-slate-200 bg-slate-100 px-4 py-3 text-left text-sm font-semibold text-slate-800">
                {children}
              </th>
            ),
            td: ({ children }) => (
              <td className="border border-slate-200 px-4 py-3 align-top text-sm leading-7 text-slate-700">
                {children}
              </td>
            ),
            code: ({ children }) => (
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[0.9em] text-slate-800">
                {children}
              </code>
            ),
            pre: ({ children }) => (
              <pre className="my-6 overflow-x-auto rounded-2xl bg-slate-950 px-4 py-4 text-sm text-slate-100">
                {children}
              </pre>
            ),
          }}
        >
          {content}
        </ReactMarkdown>
      </div>
      <ImageLightbox
        images={imageGallery}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onNavigate={setLightboxIndex}
      />
    </>
  );
}

function ImageLightbox({
  images,
  activeIndex,
  onClose,
  onNavigate,
}: {
  images: Array<{ src: string; alt: string }>;
  activeIndex: number | null;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
}) {
  const image =
    activeIndex !== null && activeIndex >= 0 && activeIndex < images.length
      ? images[activeIndex]
      : null;

  useEffect(() => {
    if (!image) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
        return;
      }

      if (images.length <= 1 || activeIndex === null) {
        return;
      }

      if (event.key === 'ArrowLeft') {
        onNavigate((activeIndex - 1 + images.length) % images.length);
      } else if (event.key === 'ArrowRight') {
        onNavigate((activeIndex + 1) % images.length);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, image, images.length, onClose, onNavigate]);

  if (!image) {
    return null;
  }

  const canNavigate = images.length > 1;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/82 p-6 backdrop-blur-sm"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute right-6 top-6 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
        aria-label="关闭大图"
      >
        <X className="h-5 w-5" />
      </button>
      {canNavigate ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onNavigate(((activeIndex ?? 0) - 1 + images.length) % images.length);
          }}
          className="absolute left-6 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
          aria-label="查看上一张图片"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      ) : null}
      {canNavigate ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onNavigate(((activeIndex ?? 0) + 1) % images.length);
          }}
          className="absolute right-6 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
          aria-label="查看下一张图片"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      ) : null}
      <div
        className="flex max-h-full max-w-6xl flex-col items-center gap-4"
        onClick={(event) => event.stopPropagation()}
      >
        <img
          src={image.src}
          alt={image.alt}
          className="max-h-[82vh] w-auto max-w-full rounded-2xl bg-white object-contain shadow-2xl"
        />
        {image.alt ? (
          <div className="max-w-3xl text-center text-sm leading-6 text-white/85">
            {image.alt}
          </div>
        ) : null}
        {canNavigate ? (
          <div className="text-xs text-white/60">
            {activeIndex! + 1} / {images.length}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function extractImagesFromContent(content: string) {
  const images: Array<{ src: string; alt: string }> = [];
  const seen = new Set<string>();

  const markdownPattern = /!\[([^\]]*)\]\(([^)]+)\)/g;
  let markdownMatch: RegExpExecArray | null = null;
  while ((markdownMatch = markdownPattern.exec(content))) {
    const src = markdownMatch[2]?.trim();
    if (!src || seen.has(src)) {
      continue;
    }
    seen.add(src);
    images.push({
      src,
      alt: markdownMatch[1] ?? '',
    });
  }

  const htmlPattern = /<img\b[^>]*src=["']([^"']+)["'][^>]*alt=["']([^"']*)["'][^>]*>|<img\b[^>]*alt=["']([^"']*)["'][^>]*src=["']([^"']+)["'][^>]*>|<img\b[^>]*src=["']([^"']+)["'][^>]*>/gi;
  let htmlMatch: RegExpExecArray | null = null;
  while ((htmlMatch = htmlPattern.exec(content))) {
    const src = htmlMatch[1] ?? htmlMatch[4] ?? htmlMatch[5];
    const alt = htmlMatch[2] ?? htmlMatch[3] ?? '';
    if (!src || seen.has(src)) {
      continue;
    }
    seen.add(src);
    images.push({ src, alt });
  }

  return images;
}
