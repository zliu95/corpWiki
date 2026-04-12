import { Injectable } from '@nestjs/common';
import { Prisma, SourceAssetType } from '@prisma/client';
import { PDFParse } from 'pdf-parse';
import { execFile as execFileCallback } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { basename, extname, posix as pathPosix } from 'node:path';
import { promisify } from 'node:util';
import { StorageService } from '../storage/storage.service';

const execFile = promisify(execFileCallback);

export type ParsedFragment = {
  content: string;
  summary: string;
  tokenCount: number;
  locator: Prisma.InputJsonValue;
  headingPath?: string[];
  locatorRef?: string;
  artifactRefs?: string[];
};

export type ParsedSourceBlock = {
  blockType: 'content' | 'image' | 'table' | 'audio' | 'video';
  contentFormat: 'markdown' | 'plain';
  content?: string;
  summary?: string;
  tokenCount?: number;
  locator: Prisma.InputJsonValue;
  headingPath?: string[];
  locatorRef?: string;
  artifactRefs?: string[];
  metadata?: Record<string, unknown>;
};

export type ParsedDocument = {
  text: string;
  fragments: ParsedFragment[];
  sourceBlocks: ParsedSourceBlock[];
  normalizedFormat: 'markdown' | 'transcript_markdown';
  normalizedContent: string;
  normalizedArtifacts: Array<{
    id: string;
    type: string;
    uri?: string;
    description?: string;
    content?: string;
    metadata?: Record<string, unknown>;
  }>;
  metadata?: Record<string, unknown>;
};

@Injectable()
export class DocumentParserService {
  constructor(private readonly storageService: StorageService) {}

  async parseDocument(
    filePath: string,
    assetType: SourceAssetType,
  ): Promise<ParsedDocument> {
    switch (assetType) {
      case SourceAssetType.PDF:
        return this.parsePdf(filePath);
      case SourceAssetType.DOC:
      case SourceAssetType.DOCX:
        return this.parseWordDocument(filePath);
      case SourceAssetType.TXT:
        return this.parsePlainText(filePath);
      case SourceAssetType.AUDIO:
        return this.parseMediaAsset(filePath, 'audio');
      case SourceAssetType.VIDEO:
        return this.parseMediaAsset(filePath, 'video');
      default:
        return this.parseBinaryTextFallback(filePath, assetType);
    }
  }

  private async parsePlainText(filePath: string): Promise<ParsedDocument> {
    const text = await readFile(filePath, 'utf8');
    return this.buildParagraphFragments(text, {
      strategy: 'text_paragraph',
    });
  }

  private async parseWordDocument(filePath: string): Promise<ParsedDocument> {
    const artifacts = await this.extractDocxArtifacts(filePath);

    const structured = await this.parseDocxStructuredDocument(filePath, artifacts);
    if (structured) {
      return structured;
    }

    const { stdout } = await execFile('/usr/bin/textutil', [
      '-convert',
      'txt',
      '-stdout',
      filePath,
    ]);

    const parsed = this.buildParagraphFragments(stdout, {
      strategy: 'textutil_conversion',
    });

    return {
      ...parsed,
      normalizedContent: this.appendArtifactCatalog(
        parsed.normalizedContent,
        artifacts,
      ),
      normalizedArtifacts: artifacts,
    };
  }

  private async parsePdf(filePath: string): Promise<ParsedDocument> {
    const buffer = await readFile(filePath);
    const parser = new PDFParse({ data: buffer });
    const result = await parser.getText();

    const fragments: ParsedFragment[] = [];
    const sourceBlocks: ParsedSourceBlock[] = [];
    const normalizedArtifacts: ParsedDocument['normalizedArtifacts'] = [];
    result.pages.forEach((page) => {
      const pageText = page.text.trim();
      normalizedArtifacts.push({
        id: `page-${page.num}`,
        type: 'pdf_page',
        description: `PDF page ${page.num}`,
        metadata: {
          page: page.num,
        },
      });

      const pageDocument = this.buildStructuredDocument(pageText, {
        strategy: 'pdf_page_paragraph',
        page: page.num,
      }, [`Page ${page.num}`]);
      fragments.push(...pageDocument.fragments);
      sourceBlocks.push(...pageDocument.sourceBlocks);
      normalizedArtifacts.push(...pageDocument.normalizedArtifacts);
    });

    await parser.destroy();

    return {
      text: result.text.trim(),
      fragments,
      sourceBlocks,
      normalizedFormat: 'markdown',
      normalizedContent: this.buildMarkdownFromSourceBlocks(sourceBlocks),
      normalizedArtifacts,
      metadata: {
        numPages: result.total,
      },
    };
  }

  private async parseBinaryTextFallback(
    filePath: string,
    assetType: SourceAssetType,
  ): Promise<ParsedDocument> {
    const buffer = await readFile(filePath);
    const text = buffer.toString('utf8');

    return this.buildParagraphFragments(text, {
      strategy: 'binary_utf8_fallback',
      assetType,
    });
  }

  private async parseMediaAsset(
    filePath: string,
    mediaType: 'audio' | 'video',
  ): Promise<ParsedDocument> {
    const filename = basename(filePath);
    const id = `${mediaType}-1`;
    const title = mediaType === 'audio' ? '音频资料' : '视频资料';
    return {
      text: '',
      fragments: [],
      sourceBlocks: [
        {
          blockType: mediaType,
          contentFormat: 'markdown',
          content: `# ${title}\n\n> 原始${mediaType === 'audio' ? '音频' : '视频'}文件：${filename}\n\n> 识别结果将在 analysis 阶段生成。`,
          summary: `${title}：${filename}`,
          tokenCount: this.estimateTokenCount(filename),
          locator: {
            strategy: `${mediaType}_asset`,
            filePath,
          },
          locatorRef: mediaType,
          metadata: {
            originalFilename: filename,
          },
        },
      ],
      normalizedFormat: 'transcript_markdown',
      normalizedContent: `# ${title}\n\n> 原始${mediaType === 'audio' ? '音频' : '视频'}文件：${filename}\n\n> 识别结果将在 analysis 阶段生成。`,
      normalizedArtifacts: [
        {
          id,
          type: mediaType,
          uri: filePath,
          description: `${title}：${filename}`,
          metadata: {
            originalFilename: filename,
            sourcePath: filePath,
          },
        },
      ],
      metadata: {
        mediaType,
      },
    };
  }

  private buildParagraphFragments(
    text: string,
    locatorBase: Prisma.InputJsonObject,
  ): ParsedDocument {
    return this.buildStructuredDocument(text, locatorBase);
  }

  private splitParagraphs(text: string) {
    return text
      .split(/\n\s*\n/g)
      .map((item: string) => item.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  }

  private makeFragment(
    content: string,
    locator: Prisma.InputJsonObject,
    options?: {
      headingPath?: string[];
      artifactRefs?: string[];
    },
  ): ParsedFragment {
    const page =
      typeof locator.page === 'number'
        ? locator.page
        : typeof locator.page === 'string'
          ? locator.page
          : undefined;
    const paragraphIndex =
      typeof locator.paragraphIndex === 'number'
        ? locator.paragraphIndex
        : typeof locator.paragraphIndex === 'string'
          ? locator.paragraphIndex
          : undefined;

    return {
      content,
      summary: content.slice(0, 200),
      tokenCount: this.estimateTokenCount(content),
      locator,
      headingPath:
        options?.headingPath
          ?.map((item) => item?.trim())
          .filter((item): item is string => Boolean(item)) ?? undefined,
      artifactRefs:
        options?.artifactRefs
          ?.map((item) => item?.trim())
          .filter((item): item is string => Boolean(item)) ?? undefined,
      locatorRef:
        page !== undefined
          ? `page:${page}${paragraphIndex !== undefined ? `/paragraph:${paragraphIndex}` : ''}`
          : paragraphIndex !== undefined
            ? `paragraph:${paragraphIndex}`
            : undefined,
    };
  }

  private buildMarkdownFromParagraphs(fragments: ParsedFragment[]) {
    const parts: string[] = [];
    let lastHeadingKey = '';

    for (const fragment of fragments) {
      const headingPath = fragment.headingPath ?? [];
      const headingKey = headingPath.join(' / ');

      if (headingKey && headingKey !== lastHeadingKey) {
        const headingDepth = Math.min(headingPath.length, 6);
        const headingTitle = headingPath[headingPath.length - 1] ?? headingKey;
        parts.push(`${'#'.repeat(Math.max(headingDepth, 2))} ${headingTitle}`);
        lastHeadingKey = headingKey;
      }

      parts.push(fragment.content.trim());

      if (fragment.artifactRefs?.length) {
        parts.push(`> 附件引用：${fragment.artifactRefs.join(', ')}`);
      }
    }

    return parts.join('\n\n');
  }

  private buildMarkdownFromSourceBlocks(sourceBlocks: ParsedSourceBlock[]) {
    const parts: string[] = [];
    let lastHeadingKey = '';

    for (const block of sourceBlocks) {
      const headingPath = block.headingPath ?? [];
      const headingKey = headingPath.join(' / ');

      if (headingKey && headingKey !== lastHeadingKey) {
        const headingDepth = Math.min(headingPath.length, 6);
        const headingTitle = headingPath[headingPath.length - 1] ?? headingKey;
        parts.push(`${'#'.repeat(Math.max(headingDepth, 2))} ${headingTitle}`);
        lastHeadingKey = headingKey;
      }

      if (block.blockType === 'image') {
        const refs = block.artifactRefs ?? [];
        if (refs.length) {
          parts.push(`> 附件引用：${refs.join(', ')}`);
        }
        continue;
      }

      if (block.content?.trim()) {
        parts.push(block.content.trim());
      }

      if (block.artifactRefs?.length) {
        parts.push(`> 附件引用：${block.artifactRefs.join(', ')}`);
      }
    }

    return parts.join('\n\n');
  }

  private buildMarkdownFromPdfPages(
    pages: Array<{
      num: number;
      text: string;
    }>,
  ) {
    return pages
      .map((page) => {
        const paragraphs = this.splitParagraphs(page.text.replace(/\s+/g, ' ').trim());
        const body = paragraphs.length ? paragraphs.join('\n\n') : page.text.trim();
        return `## Page ${page.num}\n\n${body}`.trim();
      })
      .filter(Boolean)
      .join('\n\n');
  }

  private estimateTokenCount(text: string) {
    return Math.ceil(text.length / 4);
  }

  private appendArtifactCatalog(
    normalizedContent: string,
    artifacts: ParsedDocument['normalizedArtifacts'],
    referencedArtifactIds?: Iterable<string>,
  ) {
    const referenced = referencedArtifactIds
      ? new Set([...referencedArtifactIds].filter(Boolean))
      : new Set<string>();
    const catalogArtifacts = artifacts.filter(
      (artifact) => !referenced.has(artifact.id),
    );

    if (!catalogArtifacts.length) {
      return normalizedContent;
    }

    const catalog = catalogArtifacts
      .map((artifact) => `- ${artifact.id}: ${artifact.description ?? artifact.type}`)
      .join('\n');

    return `${normalizedContent}\n\n## 附件索引\n\n${catalog}`.trim();
  }

  private async extractDocxArtifacts(filePath: string) {
    if (extname(filePath).toLowerCase() !== '.docx') {
      return [];
    }

    try {
      const { stdout } = await execFile('/usr/bin/unzip', ['-Z1', filePath], {
        maxBuffer: 1024 * 1024 * 10,
      });

      const mediaEntries = stdout
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith('word/media/'))
        .filter((line) => !line.endsWith('/'))
        .filter((line) => basename(line).length > 0)
        .filter((line) => extname(basename(line)).length > 0);

      const artifacts = await Promise.all(
        mediaEntries.map(async (entryName, index) => {
          const { stdout: buffer } = await execFile(
            '/usr/bin/unzip',
            ['-p', filePath, entryName],
            {
              encoding: 'buffer' as BufferEncoding,
              maxBuffer: 1024 * 1024 * 20,
            } as Parameters<typeof execFile>[2],
          );

          const originalFilename = basename(entryName);
          const saved = await this.storageService.saveFile(
            {
              buffer: buffer as unknown as Buffer,
              originalname: originalFilename,
            },
            'trusted-artifacts',
          );

          return {
            id: `image-${index + 1}`,
            type: 'image',
            uri: saved.path,
            description: `Extracted image ${index + 1} from DOCX`,
            metadata: {
              originalFilename,
              sourceEntry: entryName,
              sourceEntryBasename: originalFilename,
            },
          };
        }),
      );

      return artifacts;
    } catch {
      return [];
    }
  }

  private buildStructuredDocument(
    rawText: string,
    locatorBase: Prisma.InputJsonObject,
    baseHeadingPath: string[] = [],
  ): ParsedDocument {
    const blocks = this.splitBlocks(rawText);
    const fragments: ParsedFragment[] = [];
    const sourceBlocks: ParsedSourceBlock[] = [];
    const normalizedArtifacts: ParsedDocument['normalizedArtifacts'] = [];
    const headingStack = [...baseHeadingPath];
    let paragraphIndex = 0;
    let tableIndex = 0;

    for (const block of blocks) {
      const heading = this.parseHeadingBlock(block);
      if (heading) {
        headingStack.splice(heading.level - 1);
        headingStack[heading.level - 1] = heading.title;
        continue;
      }

      const artifactRefs: string[] = [];
      const tableArtifact = this.extractTableArtifact(block, ++tableIndex);
      if (tableArtifact) {
        normalizedArtifacts.push(tableArtifact);
        artifactRefs.push(tableArtifact.id);
      } else {
        tableIndex -= 1;
      }

      const content = this.normalizeBlockContent(block, Boolean(tableArtifact));
      if (!content) {
        continue;
      }

      fragments.push(
        this.makeFragment(
          content,
          {
            ...locatorBase,
            paragraphIndex,
          },
          {
            headingPath: headingStack.length ? [...headingStack] : undefined,
            artifactRefs: artifactRefs.length ? artifactRefs : undefined,
          },
        ),
      );
      sourceBlocks.push({
        blockType: tableArtifact ? 'table' : 'content',
        contentFormat: tableArtifact ? 'plain' : 'markdown',
        content,
        summary: content.slice(0, 200),
        tokenCount: this.estimateTokenCount(content),
        locator: {
          ...locatorBase,
          paragraphIndex,
        },
        headingPath: headingStack.length ? [...headingStack] : undefined,
        locatorRef:
          typeof locatorBase.page === 'number'
            ? `page:${locatorBase.page}/paragraph:${paragraphIndex}`
            : `paragraph:${paragraphIndex}`,
        artifactRefs: artifactRefs.length ? artifactRefs : undefined,
      });
      paragraphIndex += 1;
    }

    if (!fragments.length && rawText.trim()) {
      fragments.push(
        this.makeFragment(
          rawText.trim(),
          {
            ...locatorBase,
            paragraphIndex: 0,
          },
          {
            headingPath: baseHeadingPath.length ? [...baseHeadingPath] : undefined,
          },
        ),
      );
      sourceBlocks.push({
        blockType: 'content',
        contentFormat: 'markdown',
        content: rawText.trim(),
        summary: rawText.trim().slice(0, 200),
        tokenCount: this.estimateTokenCount(rawText.trim()),
        locator: {
          ...locatorBase,
          paragraphIndex: 0,
        },
        headingPath: baseHeadingPath.length ? [...baseHeadingPath] : undefined,
        locatorRef:
          typeof locatorBase.page === 'number'
            ? `page:${locatorBase.page}/paragraph:0`
            : 'paragraph:0',
      });
    }

    return {
      text: fragments.map((fragment) => fragment.content).join('\n\n'),
      fragments,
      sourceBlocks,
      normalizedFormat: 'markdown',
      normalizedContent: this.buildMarkdownFromSourceBlocks(sourceBlocks),
      normalizedArtifacts,
    };
  }

  private splitBlocks(text: string) {
    return text
      .replace(/\r\n/g, '\n')
      .split(/\n\s*\n/g)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  private normalizeBlockContent(block: string, preserveLines: boolean) {
    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (preserveLines) {
      return lines.join('\n');
    }

    return lines.join(' ').replace(/\s+/g, ' ').trim();
  }

  private parseHeadingBlock(block: string) {
    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length !== 1) {
      return null;
    }

    const line = lines[0];
    const markdownMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (markdownMatch) {
      return {
        level: markdownMatch[1].length,
        title: markdownMatch[2].trim(),
      };
    }

    const numberedMatch = line.match(/^(\d+(?:\.\d+){0,4})[\.\s、-]+(.+)$/);
    if (numberedMatch) {
      return {
        level: numberedMatch[1].split('.').length,
        title: `${numberedMatch[1]} ${numberedMatch[2].trim()}`,
      };
    }

    const chineseMatch = line.match(/^([一二三四五六七八九十]+)[、.\s]+(.+)$/);
    if (chineseMatch) {
      return {
        level: 1,
        title: `${chineseMatch[1]}、${chineseMatch[2].trim()}`,
      };
    }

    if (
      line.length <= 40 &&
      !/[。！？.!?：:；;]/.test(line) &&
      !/[|,\t]/.test(line)
    ) {
      return {
        level: 1,
        title: line,
      };
    }

    return null;
  }

  private extractTableArtifact(block: string, index: number) {
    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      return null;
    }

    const delimiter =
      lines.every((line) => line.includes('|')) ? '|' :
      lines.every((line) => line.includes('\t')) ? '\t' :
      lines.every((line) => line.includes(',')) ? ',' :
      null;

    if (!delimiter) {
      return null;
    }

    return {
      id: `table-${index}`,
      type: 'table_csv',
      description: `Extracted table ${index}`,
      content: lines.join('\n'),
      metadata: {
        delimiter,
        rowCount: lines.length,
      },
    };
  }

  private async parseDocxStructuredDocument(
    filePath: string,
    artifacts: ParsedDocument['normalizedArtifacts'],
  ): Promise<ParsedDocument | null> {
    if (extname(filePath).toLowerCase() !== '.docx') {
      return null;
    }

    try {
      const [documentXml, relsXml] = await Promise.all([
        this.readZipEntry(filePath, 'word/document.xml'),
        this.readZipEntry(filePath, 'word/_rels/document.xml.rels').catch(() => ''),
      ]);

      if (!documentXml.trim()) {
        return null;
      }

      const artifactBySourceEntry = new Map<string, string>();
      for (const artifact of artifacts) {
        const sourceEntry =
          typeof artifact.metadata?.sourceEntry === 'string'
            ? artifact.metadata.sourceEntry
            : null;
        const sourceEntryBasename =
          typeof artifact.metadata?.sourceEntryBasename === 'string'
            ? artifact.metadata.sourceEntryBasename
            : sourceEntry
              ? basename(sourceEntry)
              : null;

        if (sourceEntry) {
          artifactBySourceEntry.set(pathPosix.normalize(sourceEntry), artifact.id);
        }
        if (sourceEntryBasename) {
          artifactBySourceEntry.set(sourceEntryBasename, artifact.id);
        }
      }

      const relationTargets = this.extractDocxRelationTargets(relsXml);
      const orderedBlocks = this.extractDocxOrderedBlocks(
        documentXml,
        relationTargets,
        artifactBySourceEntry,
        artifacts,
      );

      if (!orderedBlocks.length) {
        return null;
      }

      const fragments: ParsedFragment[] = [];
      const sourceBlocks: ParsedSourceBlock[] = [];
      const referencedArtifactIds = new Set<string>();
      const headingStack: string[] = [];
      let paragraphIndex = 0;
      let pendingParagraphLines: string[] = [];
      let pendingHeadingPath: string[] | undefined;

      const flushPendingParagraph = () => {
        const content = pendingParagraphLines.join('\n\n').trim();
        if (!content) {
          pendingParagraphLines = [];
          pendingHeadingPath = undefined;
          return;
        }

        fragments.push(
          this.makeFragment(
            content,
            {
              strategy: 'docx_xml_order',
              paragraphIndex,
            },
            {
              headingPath: pendingHeadingPath?.length ? [...pendingHeadingPath] : undefined,
            },
          ),
        );
        sourceBlocks.push({
          blockType: 'content',
          contentFormat: 'markdown',
          content,
          summary: content.slice(0, 200),
          tokenCount: this.estimateTokenCount(content),
          locator: {
            strategy: 'docx_xml_order',
            paragraphIndex,
          },
          headingPath: pendingHeadingPath?.length ? [...pendingHeadingPath] : undefined,
          locatorRef: `paragraph:${paragraphIndex}`,
        });
        paragraphIndex += 1;
        pendingParagraphLines = [];
        pendingHeadingPath = undefined;
      };

      for (const block of orderedBlocks) {
        const artifactRefs = (block.artifactRefs ?? []).filter(Boolean);
        for (const artifactRef of artifactRefs) {
          referencedArtifactIds.add(artifactRef);
        }

        const heading = block.content ? this.parseHeadingBlock(block.content) : null;
        if (heading && block.kind === 'paragraph') {
          flushPendingParagraph();
          headingStack.splice(heading.level - 1);
          headingStack[heading.level - 1] = heading.title;
          continue;
        }

        const content = block.content?.trim()
          ? block.content.trim()
          : artifactRefs.length
            ? this.buildDocxArtifactPlaceholderText(artifactRefs, artifacts)
            : '';

        if (!content && !artifactRefs.length) {
          continue;
        }

        const currentHeadingPath = headingStack.length ? [...headingStack] : undefined;
        const shouldMergeIntoPending =
          block.kind === 'paragraph' &&
          artifactRefs.length === 0 &&
          Boolean(content);

        if (shouldMergeIntoPending) {
          const headingChanged =
            JSON.stringify(pendingHeadingPath ?? []) !==
            JSON.stringify(currentHeadingPath ?? []);
          if (!pendingParagraphLines.length || !headingChanged) {
            pendingParagraphLines.push(content);
            pendingHeadingPath = currentHeadingPath;
            continue;
          }

          flushPendingParagraph();
          pendingParagraphLines.push(content);
          pendingHeadingPath = currentHeadingPath;
          continue;
        }

        flushPendingParagraph();

        fragments.push(
          this.makeFragment(
            content,
            {
              strategy: 'docx_xml_order',
              paragraphIndex,
            },
            {
              headingPath: headingStack.length ? [...headingStack] : undefined,
              artifactRefs: artifactRefs.length ? artifactRefs : undefined,
            },
          ),
        );
        sourceBlocks.push({
          blockType:
            block.kind === 'table'
              ? 'table'
              : artifactRefs.length > 0 && !content
                ? 'image'
                : artifactRefs.length > 0
                  ? 'content'
                  : 'content',
          contentFormat: block.kind === 'table' ? 'plain' : 'markdown',
          content: content || undefined,
          summary: content ? content.slice(0, 200) : undefined,
          tokenCount: content ? this.estimateTokenCount(content) : undefined,
          locator: {
            strategy: 'docx_xml_order',
            paragraphIndex,
          },
          headingPath: headingStack.length ? [...headingStack] : undefined,
          locatorRef: `paragraph:${paragraphIndex}`,
          artifactRefs: artifactRefs.length ? artifactRefs : undefined,
        });
        paragraphIndex += 1;
      }

      flushPendingParagraph();

      if (!fragments.length) {
        return null;
      }

      const normalizedContent = this.appendArtifactCatalog(
        this.buildMarkdownFromParagraphs(fragments),
        artifacts,
        referencedArtifactIds,
      );

      return {
        text: fragments.map((fragment) => fragment.content).join('\n\n'),
        fragments,
        sourceBlocks,
        normalizedFormat: 'markdown',
        normalizedContent,
        normalizedArtifacts: artifacts,
      };
    } catch {
      return null;
    }
  }

  private async readZipEntry(filePath: string, entryName: string) {
    const { stdout } = await execFile('/usr/bin/unzip', ['-p', filePath, entryName], {
      maxBuffer: 1024 * 1024 * 20,
    });
    return stdout;
  }

  private extractDocxRelationTargets(relsXml: string) {
    const relationTargets = new Map<string, string>();
    const relationPattern = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*\/?>/g;
    let match: RegExpExecArray | null = null;

    while ((match = relationPattern.exec(relsXml))) {
      const relationId = match[1];
      const target = match[2];
      const normalized = pathPosix.normalize(target.replace(/^\/+/, ''));
      relationTargets.set(relationId, basename(normalized));
      relationTargets.set(relationId, normalized);
    }

    return relationTargets;
  }

  private extractDocxOrderedBlocks(
    documentXml: string,
    relationTargets: Map<string, string>,
    artifactBySourceEntry: Map<string, string>,
    artifacts: ParsedDocument['normalizedArtifacts'],
  ) {
    const artifactIdSet = new Set(artifacts.map((artifact) => artifact.id));
    const blocks: Array<{
      kind: 'paragraph' | 'table';
      content: string;
      artifactRefs?: string[];
    }> = [];
    const blockPattern = /<w:(p|tbl)\b[\s\S]*?<\/w:\1>/g;
    let match: RegExpExecArray | null = null;

    while ((match = blockPattern.exec(documentXml))) {
      const kind = match[1] === 'tbl' ? 'table' : 'paragraph';
      const blockXml = match[0];
      const artifactRefs = this.extractArtifactRefsFromDocxBlock(
        blockXml,
        relationTargets,
        artifactBySourceEntry,
        artifactIdSet,
      );

      const content =
        kind === 'table'
          ? this.extractDocxTableText(blockXml)
          : this.extractDocxParagraphText(blockXml);

      if (!content && !artifactRefs.length) {
        continue;
      }

      blocks.push({
        kind,
        content,
        artifactRefs: artifactRefs.length ? artifactRefs : undefined,
      });
    }

    return blocks;
  }

  private extractArtifactRefsFromDocxBlock(
    blockXml: string,
    relationTargets: Map<string, string>,
    artifactBySourceEntry: Map<string, string>,
    artifactIdSet: Set<string>,
  ) {
    const artifactRefs = new Set<string>();
    const embedPattern = /r:embed="([^"]+)"/g;
    let match: RegExpExecArray | null = null;

    while ((match = embedPattern.exec(blockXml))) {
      const relationId = match[1];
      const target = relationTargets.get(relationId);
      if (!target) {
        continue;
      }

      const normalizedTarget = pathPosix.normalize(target);
      const basenameTarget = basename(normalizedTarget);
      const artifactId =
        artifactBySourceEntry.get(normalizedTarget) ??
        artifactBySourceEntry.get(basenameTarget);

      if (artifactId && artifactIdSet.has(artifactId)) {
        artifactRefs.add(artifactId);
      }
    }

    return [...artifactRefs];
  }

  private extractDocxParagraphText(blockXml: string) {
    const normalized = blockXml
      .replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n')
      .replace(/<w:tab\b[^>]*\/>/g, '\t');
    const textPattern = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
    const parts: string[] = [];
    let match: RegExpExecArray | null = null;

    while ((match = textPattern.exec(normalized))) {
      parts.push(this.decodeXmlText(match[1]));
    }

    return parts.join('').replace(/\u00a0/g, ' ').trim();
  }

  private extractDocxTableText(blockXml: string) {
    const rows = [...blockXml.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)];
    if (!rows.length) {
      return this.extractDocxParagraphText(blockXml);
    }

    return rows
      .map((row) => {
        const cells = [...row[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)];
        return cells
          .map((cell) => this.extractDocxParagraphText(cell[0]))
          .filter(Boolean)
          .join('\t');
      })
      .filter(Boolean)
      .join('\n')
      .trim();
  }

  private decodeXmlText(text: string) {
    return text
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#10;/g, '\n')
      .replace(/&#13;/g, '\n');
  }

  private buildDocxArtifactPlaceholderText(
    artifactRefs: string[],
    artifacts: ParsedDocument['normalizedArtifacts'],
  ) {
    const descriptions = artifactRefs
      .map((artifactId) =>
        artifacts.find((artifact) => artifact.id === artifactId)?.description ?? artifactId,
      )
      .filter(Boolean);

    return descriptions.length ? `插图：${descriptions.join('；')}` : '插图';
  }
}
