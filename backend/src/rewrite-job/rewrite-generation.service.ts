import { Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';
import { RuntimeModelSettingsService } from '../settings/runtime-model-settings.service';
import {
  RewriteContentMode,
  RewriteStructureMode,
} from './dto/create-rewrite-job.dto';

type RewriteFragmentInput = {
  id: string;
  content: string;
  summary: string | null;
  locator: unknown;
  headingPath?: string[] | null;
  artifactRefs?: string[] | null;
};

type RewriteArtifactInput = {
  id: string;
  type: string;
  description?: string | null;
};

export type RewriteSourceBlockInput = {
  id: string;
  blockType: string;
  headingPath?: string[] | null;
  summary?: string | null;
  content?: string | null;
};

type ExistingParagraphInput = {
  blockId: string;
  content: string;
  orderIndex: number;
};

export type RewriteExecutionMeta = {
  provider: 'openai' | 'gemini' | 'deepseek' | 'doubao' | null;
  model: string | null;
  usedFallback: boolean;
  fallbackReason: string | null;
};

export type NewEntryRewriteCandidate = {
  title: string;
  summary: string;
  paragraphs: Array<{
    content: string;
    fragmentIds: string[];
    explanation: string;
  }>;
};

export type EntryPlanItem = {
  title: string;
  summary: string;
  fragmentIds: string[];
  suggestedParentTitle?: string | null;
};

export type EntryUpdateRewriteCandidate = {
  changeSummary: string;
  paragraphs: Array<{
    mode: 'insert' | 'rewrite';
    targetBlockId: string | null;
    content: string;
    fragmentIds: string[];
    explanation: string;
  }>;
};

export type EntryPlanResult = {
  entries: EntryPlanItem[];
  meta: RewriteExecutionMeta;
};

export type NewEntryRewriteResult = {
  candidate: NewEntryRewriteCandidate;
  meta: RewriteExecutionMeta;
};

export type SourcePreservingFormatResult = {
  content: string;
  meta: RewriteExecutionMeta;
};

export type EntryUpdateRewriteResult = {
  candidate: EntryUpdateRewriteCandidate;
  meta: RewriteExecutionMeta;
};

export type StructurePlanItem = {
  entryId: string;
  title: string;
  parentEntryId: string | null;
  orderIndex: number;
};

export type StructurePlanResult = {
  entries: StructurePlanItem[];
  meta: RewriteExecutionMeta;
};

export type RewriteStrategySnapshot = {
  contentMode: RewriteContentMode;
  structureMode: RewriteStructureMode;
};

export type PlannedEntryNodeCandidate = {
  nodeRef: string;
  action: 'create' | 'update' | 'reuse';
  targetEntryId: string | null;
  title: string;
  summary: string;
  parentRef: string | null;
  orderIndex: number;
  sourceBlockIds: string[];
};

export type PlannedEntryNodePlanResult = {
  nodes: PlannedEntryNodeCandidate[];
  meta: RewriteExecutionMeta;
};

const NEW_ENTRY_SCHEMA = {
  name: 'rewrite_new_entry_candidate',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['title', 'summary', 'paragraphs'],
    properties: {
      title: { type: 'string' },
      summary: { type: 'string' },
      paragraphs: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['content', 'fragmentIds', 'explanation'],
          properties: {
            content: { type: 'string' },
            fragmentIds: {
              type: 'array',
              items: { type: 'string' },
            },
            explanation: { type: 'string' },
          },
        },
      },
    },
  },
} as const;

const ENTRY_PLAN_SCHEMA = {
  name: 'rewrite_entry_plan',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['entries'],
    properties: {
      entries: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['title', 'summary', 'fragmentIds', 'suggestedParentTitle'],
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            fragmentIds: {
              type: 'array',
              items: { type: 'string' },
            },
            suggestedParentTitle: {
              anyOf: [{ type: 'string' }, { type: 'null' }],
            },
          },
        },
      },
    },
  },
} as const;

const ENTRY_UPDATE_SCHEMA = {
  name: 'rewrite_entry_update_candidate',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['changeSummary', 'paragraphs'],
    properties: {
      changeSummary: { type: 'string' },
      paragraphs: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['mode', 'targetBlockId', 'content', 'fragmentIds', 'explanation'],
          properties: {
            mode: { type: 'string', enum: ['insert', 'rewrite'] },
            targetBlockId: {
              anyOf: [{ type: 'string' }, { type: 'null' }],
            },
            content: { type: 'string' },
            fragmentIds: {
              type: 'array',
              items: { type: 'string' },
            },
            explanation: { type: 'string' },
          },
        },
      },
    },
  },
} as const;

const STRUCTURE_PLAN_SCHEMA = {
  name: 'rewrite_structure_plan',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['entries'],
    properties: {
      entries: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['entryId', 'title', 'parentEntryId', 'orderIndex'],
          properties: {
            entryId: { type: 'string' },
            title: { type: 'string' },
            parentEntryId: {
              anyOf: [{ type: 'string' }, { type: 'null' }],
            },
            orderIndex: { type: 'integer' },
          },
        },
      },
    },
  },
} as const;

const ENTRY_NODE_PLAN_SCHEMA = {
  name: 'rewrite_entry_node_plan',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['nodes'],
    properties: {
      nodes: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: [
            'nodeRef',
            'action',
            'targetEntryId',
            'title',
            'summary',
            'parentRef',
            'orderIndex',
            'sourceBlockIds',
          ],
          properties: {
            nodeRef: { type: 'string' },
            action: {
              type: 'string',
              enum: ['create', 'update', 'reuse'],
            },
            targetEntryId: {
              anyOf: [{ type: 'string' }, { type: 'null' }],
            },
            title: { type: 'string' },
            summary: { type: 'string' },
            parentRef: {
              anyOf: [{ type: 'string' }, { type: 'null' }],
            },
            orderIndex: { type: 'integer' },
            sourceBlockIds: {
              type: 'array',
              items: { type: 'string' },
            },
          },
        },
      },
    },
  },
} as const;

@Injectable()
export class RewriteGenerationService {
  private readonly logger = new Logger(RewriteGenerationService.name);
  private readonly timeoutMs: number;
  private readonly sourcePreservingFormatTimeoutMs: number;

  constructor(
    private readonly runtimeModelSettingsService: RuntimeModelSettingsService,
  ) {
    this.timeoutMs = Number(process.env.OPENAI_REWRITE_TIMEOUT_MS ?? 45000);
    this.sourcePreservingFormatTimeoutMs = Number(
      process.env.OPENAI_SOURCE_PRESERVING_FORMAT_TIMEOUT_MS ?? 25000,
    );
  }

  async generateEntryPlan(input: {
    bookName: string;
    trustedDocumentTitle: string;
    fragments: RewriteFragmentInput[];
    existingEntryTitles: string[];
    artifacts?: RewriteArtifactInput[];
  }): Promise<EntryPlanResult> {
    const runtimeClient = await this.getRuntimeClient();
    if (!runtimeClient) {
      return {
        entries: this.buildEntryPlanFallback(input),
        meta: this.buildFallbackMeta(null, null, 'No runtime client available'),
      };
    }

    const prompt = [
      `Book: ${input.bookName}`,
      `Trusted document title: ${input.trustedDocumentTitle}`,
      `Existing entry titles in this book: ${
        input.existingEntryTitles.length > 0
          ? input.existingEntryTitles.join(' | ')
          : '(none)'
      }`,
      'Task: plan how this trusted document should be compiled into one or more knowledge entries.',
      'Requirements:',
      '- Plan entry boundaries before drafting prose.',
      '- Cover as much of the document as possible using the provided fragment ids.',
      '- Group fragments by topic or document structure.',
      '- Prefer multiple entries when the document clearly covers multiple topics or steps.',
      '- If the document has many fragments or several headings, prefer 2 to 6 entries rather than only one.',
      '- Avoid duplicating existing entry titles.',
      '- Rewrite each planned title into a concise knowledge-entry title, not a raw document filename or raw document title.',
      '- Do not include marketing copy, contact instructions, bracketed side notes, or phrases like “名单很长”“联系我们”“扫码领取”“加微信”.',
      '- Titles must be short, clear, and tightly aligned to the content topic.',
      '- Consider images or other attachments as part of topic boundaries when they carry important information.',
      '- Output must be Chinese.',
      '',
      'Artifacts:',
      JSON.stringify(input.artifacts ?? [], null, 2),
      '',
      'Fragments:',
      JSON.stringify(input.fragments, null, 2),
    ].join('\n');

    try {
      const completion = await this.createStructuredCompletion({
        client: runtimeClient.client,
        model: runtimeClient.model,
        provider: runtimeClient.provider,
        system:
          'You are planning how to compile a trusted source document into structured enterprise knowledge entries. First decide the entry plan; do not write final entry prose yet.',
        prompt,
        schema: ENTRY_PLAN_SCHEMA,
      });

      const content = completion;
      if (!content) {
        return {
          entries: this.buildEntryPlanFallback(input),
          meta: this.buildFallbackMeta(runtimeClient.provider, runtimeClient.model, 'Empty structured completion content'),
        };
      }

      const parsed = JSON.parse(content) as { entries: EntryPlanItem[] };
      return {
        entries: this.sanitizeEntryPlan(parsed.entries, input.fragments, input.trustedDocumentTitle),
        meta: this.buildSuccessMeta(runtimeClient.provider, runtimeClient.model),
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Rewrite planning failed, falling back to deterministic entry plan: ${reason}`);
      return {
        entries: this.buildEntryPlanFallback(input),
        meta: this.buildFallbackMeta(runtimeClient.provider, runtimeClient.model, reason),
      };
    }
  }

  async generateEntryNodePlan(input: {
    bookName: string;
    trustedDocumentTitle: string;
    plannedEntries: EntryPlanItem[];
    existingEntries: Array<{
      entryId: string;
      title: string;
      summary?: string | null;
      parentEntryId?: string | null;
    }>;
    sourceBlocks: RewriteSourceBlockInput[];
  }): Promise<PlannedEntryNodePlanResult> {
    const runtimeClient = await this.getRuntimeClient();
    if (!runtimeClient) {
      return {
        nodes: this.buildEntryNodePlanFallback(input),
        meta: this.buildFallbackMeta(null, null, 'No runtime client available'),
      };
    }

    const prompt = [
      `Book: ${input.bookName}`,
      `Trusted document title: ${input.trustedDocumentTitle}`,
      'Task: convert the planned entry list into an executable entry tree plan.',
      'Requirements:',
      '- Decide whether each planned entry should create a new entry, update an existing entry, or reuse an existing entry.',
      '- nodeRef must be a short stable identifier for this planned node, such as "n1", "n2", "n3".',
      '- Use targetEntryId only when action is update or reuse.',
      '- parentRef should reference another planned nodeRef when a child relationship is needed; otherwise null.',
      '- orderIndex should define sibling order from 0.',
      '- sourceBlockIds must come only from the provided source blocks.',
      '- Do not output long sentence-like titles; titles should be concise Chinese knowledge titles.',
      '- Do not include marketing copy, contact instructions, bracketed side notes, or phrases like “名单很长”“联系我们”“扫码领取”“加微信”.',
      '- Titles must be highly relevant to the assigned content and should usually be noun phrases, not complete promotional sentences.',
      '- Avoid flattening everything to top-level when parent-child relationships are obvious.',
      '- Avoid creating duplicate entries when an existing entry clearly matches the same topic.',
      '- Output must be Chinese, but entry ids and source block ids must remain unchanged.',
      '',
      'Existing entries:',
      JSON.stringify(input.existingEntries, null, 2),
      '',
      'Planned entries:',
      JSON.stringify(input.plannedEntries, null, 2),
      '',
      'Source blocks:',
      JSON.stringify(input.sourceBlocks, null, 2),
    ].join('\n');

    try {
      const completion = await this.createStructuredCompletion({
        client: runtimeClient.client,
        model: runtimeClient.model,
        provider: runtimeClient.provider,
        system:
          'You create executable entry tree plans for an enterprise knowledge book. Return only a compact node plan for create, update, and reuse decisions.',
        prompt,
        schema: ENTRY_NODE_PLAN_SCHEMA,
      });

      const parsed = JSON.parse(completion) as { nodes: PlannedEntryNodeCandidate[] };
      return {
        nodes: this.sanitizeEntryNodePlan(parsed.nodes, input),
        meta: this.buildSuccessMeta(runtimeClient.provider, runtimeClient.model),
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Entry node planning failed, falling back to deterministic node plan: ${reason}`);
      return {
        nodes: this.buildEntryNodePlanFallback(input),
        meta: this.buildFallbackMeta(runtimeClient.provider, runtimeClient.model, reason),
      };
    }
  }

  buildSourceStructuredEntryPlan(input: {
    trustedDocumentTitle: string;
    fragments: RewriteFragmentInput[];
    structureMode: Extract<RewriteStructureMode, 'source_headings' | 'single_entry'>;
  }): EntryPlanResult {
    if (input.structureMode === 'single_entry') {
      return {
        entries: [
          {
            title: input.trustedDocumentTitle,
            summary: `${input.trustedDocumentTitle}相关内容整理。`,
            fragmentIds: this.dedupeFragmentIds(input.fragments.map((fragment) => fragment.id)),
            suggestedParentTitle: null,
          },
        ],
        meta: this.buildSuccessMeta(null, null),
      };
    }

    return {
      entries: this.buildSourceHeadingEntryPlan(input),
      meta: this.buildSuccessMeta(null, null),
    };
  }

  async generateNewEntryCandidate(input: {
    bookName: string;
    trustedDocumentTitle: string;
    fragments: RewriteFragmentInput[];
    sourceBlocks?: RewriteSourceBlockInput[];
    existingEntryTitles: string[];
    plannedTitle?: string;
    plannedSummary?: string;
    artifacts?: RewriteArtifactInput[];
  }): Promise<NewEntryRewriteResult> {
    const runtimeClient = await this.getRuntimeClient();
    if (!runtimeClient) {
      return {
        candidate: this.buildNewEntryFallback(input),
        meta: this.buildFallbackMeta(null, null, 'No runtime client available'),
      };
    }

    const prompt = [
      `Book: ${input.bookName}`,
      `Trusted document title: ${input.trustedDocumentTitle}`,
      `Existing entry titles in this book: ${
        input.existingEntryTitles.length > 0
          ? input.existingEntryTitles.join(' | ')
          : '(none)'
      }`,
      `Planned entry title: ${input.plannedTitle ?? input.trustedDocumentTitle}`,
      `Planned entry summary: ${input.plannedSummary ?? 'n/a'}`,
      'Task: compile a candidate knowledge entry from the assigned trusted document fragments.',
      'Requirements:',
      '- Rewrite into concise, readable enterprise knowledge text.',
      '- Do not copy large raw fragments verbatim.',
      '- Do not prefix paragraphs with the entry title.',
      '- Preserve the full meaning of the assigned fragments; do not omit important points.',
      '- Never use ellipses like "..." or "……" to skip content.',
      '- Use markdown lists when the source is clearly procedural or list-like.',
      '- Return 2 to 6 paragraphs when material supports it.',
      '- Every paragraph must cite at least one fragment id from the provided list.',
      '- Rewrite the title into a concise knowledge-entry title and avoid duplicating existing entry titles.',
      '- Do not include marketing copy, contact instructions, bracketed side notes, or phrases like “名单很长”“联系我们”“扫码领取”“加微信”.',
      '- The title must be a concise topic label, not a sentence or promotional copy.',
      '- If an image or attachment is important, write the surrounding prose so an image block can be inserted near the relevant section.',
      '- Output must be Chinese.',
      '',
      'Source blocks:',
      JSON.stringify(input.sourceBlocks ?? [], null, 2),
      '',
      'Artifacts:',
      JSON.stringify(input.artifacts ?? [], null, 2),
      '',
      'Fragments:',
      JSON.stringify(input.fragments, null, 2),
    ].join('\n');

    try {
      const completion = await this.createStructuredCompletion({
        client: runtimeClient.client,
        model: runtimeClient.model,
        provider: runtimeClient.provider,
        system:
          'You are a knowledge compiler for an enterprise knowledge base. Produce review-ready, evidence-grounded entry drafts only from the provided trusted fragments.',
        prompt,
        schema: NEW_ENTRY_SCHEMA,
      });

      const content = completion;
      if (!content) {
        return {
          candidate: this.buildNewEntryFallback(input),
          meta: this.buildFallbackMeta(runtimeClient.provider, runtimeClient.model, 'Empty structured completion content'),
        };
      }

      const parsed = JSON.parse(content) as NewEntryRewriteCandidate;
      return {
        candidate: this.sanitizeNewEntryCandidate(
          parsed,
          input.fragments,
          input.plannedTitle ?? input.trustedDocumentTitle,
        ),
        meta: this.buildSuccessMeta(runtimeClient.provider, runtimeClient.model),
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Rewrite generation failed for new entry, falling back to deterministic rewrite: ${reason}`);
      return {
        candidate: this.buildNewEntryFallback(input),
        meta: this.buildFallbackMeta(runtimeClient.provider, runtimeClient.model, reason),
      };
    }
  }

  async generateSourcePreservingEntryCandidate(input: {
    bookName: string;
    trustedDocumentTitle: string;
    fragments: RewriteFragmentInput[];
    plannedTitle?: string;
    plannedSummary?: string;
    artifacts?: RewriteArtifactInput[];
    structureMode?: RewriteStructureMode;
  }): Promise<NewEntryRewriteResult> {
    if (input.structureMode === 'single_entry') {
      return {
        candidate: this.buildSourcePreservingDeterministicCandidate(input),
        meta: this.buildDeterministicMeta('source_preserving_single_entry'),
      };
    }

    const runtimeClient = await this.getRuntimeClient();
    if (!runtimeClient) {
      return {
        candidate: this.buildSourcePreservingEntryFallback(input),
        meta: this.buildFallbackMeta(null, null, 'No runtime client available'),
      };
    }

    const prompt = [
      `Book: ${input.bookName}`,
      `Trusted document title: ${input.trustedDocumentTitle}`,
      `Planned entry title: ${input.plannedTitle ?? input.trustedDocumentTitle}`,
      `Planned entry summary: ${input.plannedSummary ?? 'n/a'}`,
      `Structure mode: ${input.structureMode ?? 'source_headings'}`,
      'Task: organize the assigned source fragments into a review-ready entry while preserving the original wording as much as possible.',
      'Requirements:',
      '- Preserve the meaning and wording of the source as much as possible.',
      '- Do not add new facts, interpretations, or summaries that are not grounded in the source.',
      '- You may normalize headings, lists, spacing, and markdown formatting.',
      '- Keep the title close to the source heading or document title.',
      '- Do not prefix paragraphs with the entry title.',
      '- Never use ellipses like "..." or "……" to skip content.',
      '- Use markdown lists when the source is clearly list-like.',
      '- Every paragraph must cite at least one fragment id from the provided list.',
      '- Output must be Chinese.',
      '',
      'Artifacts:',
      JSON.stringify(input.artifacts ?? [], null, 2),
      '',
      'Fragments:',
      JSON.stringify(input.fragments, null, 2),
    ].join('\n');

    try {
      const completion = await this.createStructuredCompletion({
        client: runtimeClient.client,
        model: runtimeClient.model,
        provider: runtimeClient.provider,
        system:
          'You organize enterprise source material into review-ready entries while preserving the original source wording and structure as much as possible.',
        prompt,
        schema: NEW_ENTRY_SCHEMA,
      });

      const parsed = JSON.parse(completion) as NewEntryRewriteCandidate;
      return {
        candidate: this.sanitizeSourcePreservingCandidate(parsed, input),
        meta: this.buildSuccessMeta(runtimeClient.provider, runtimeClient.model),
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Source-preserving generation failed, falling back to deterministic source-preserving draft: ${reason}`);
      return {
        candidate: this.buildSourcePreservingEntryFallback(input),
        meta: this.buildFallbackMeta(runtimeClient.provider, runtimeClient.model, reason),
      };
    }
  }

  async generateEntryUpdateCandidate(input: {
    bookName: string;
    entryTitle: string;
    currentParagraphs: ExistingParagraphInput[];
    fragments: RewriteFragmentInput[];
    artifacts?: RewriteArtifactInput[];
  }): Promise<EntryUpdateRewriteResult> {
    const runtimeClient = await this.getRuntimeClient();
    if (!runtimeClient) {
      return {
        candidate: this.buildEntryUpdateFallback(input),
        meta: this.buildFallbackMeta(null, null, 'No runtime client available'),
      };
    }

    const prompt = [
      `Book: ${input.bookName}`,
      `Entry title: ${input.entryTitle}`,
      'Task: update the existing entry using the newly supplied trusted fragments.',
      'Requirements:',
      '- Return only grounded changes supported by the provided fragment ids.',
      '- Use mode="rewrite" only when an existing paragraph should be revised.',
      '- Use mode="insert" for net new paragraphs.',
      '- targetBlockId must be one of the existing block ids when mode is rewrite; otherwise null.',
      '- If no meaningful changes are warranted, return an empty paragraphs array with a short changeSummary.',
      '- Consider relevant images or attachments when deciding where new content should be inserted.',
      '- Output must be Chinese.',
      '',
      'Current paragraphs:',
      JSON.stringify(input.currentParagraphs, null, 2),
      '',
      'Artifacts:',
      JSON.stringify(input.artifacts ?? [], null, 2),
      '',
      'New trusted fragments:',
      JSON.stringify(input.fragments, null, 2),
    ].join('\n');

    try {
      const completion = await this.createStructuredCompletion({
        client: runtimeClient.client,
        model: runtimeClient.model,
        provider: runtimeClient.provider,
        system:
          'You are a knowledge compiler updating an existing enterprise knowledge entry. Propose only reviewable paragraph-level revisions grounded in the supplied trusted fragments.',
        prompt,
        schema: ENTRY_UPDATE_SCHEMA,
      });

      const content = completion;
      if (!content) {
        return {
          candidate: this.buildEntryUpdateFallback(input),
          meta: this.buildFallbackMeta(runtimeClient.provider, runtimeClient.model, 'Empty structured completion content'),
        };
      }

      const parsed = JSON.parse(content) as EntryUpdateRewriteCandidate;
      return {
        candidate: this.sanitizeEntryUpdateCandidate(parsed, input),
        meta: this.buildSuccessMeta(runtimeClient.provider, runtimeClient.model),
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Rewrite generation failed for entry update, falling back to deterministic rewrite: ${reason}`);
      return {
        candidate: this.buildEntryUpdateFallback(input),
        meta: this.buildFallbackMeta(runtimeClient.provider, runtimeClient.model, reason),
      };
    }
  }

  async formatSourcePreservingBlockContent(input: {
    trustedDocumentTitle: string;
    content: string;
  }): Promise<SourcePreservingFormatResult> {
    const cleaned = this.cleanSourcePreservingBlockContent(input.content);
    if (!cleaned) {
      return {
        content: '',
        meta: this.buildDeterministicMeta('source_preserving_block_cleanup'),
      };
    }

    const runtimeClient = await this.getRuntimeClient();
    if (!runtimeClient) {
      return {
        content: cleaned,
        meta: this.buildFallbackMeta(null, null, 'No runtime client available'),
      };
    }

    const prompt = [
      `Trusted document title: ${input.trustedDocumentTitle}`,
      'Task: normalize the markdown formatting of the following source-preserving content block.',
      'Requirements:',
      '- Preserve the original wording and factual meaning.',
      '- Do not summarize, rewrite, shorten, or reorder the content.',
      '- Keep headings, paragraphs, and list structure readable.',
      '- Remove meaningless placeholders such as "插图：Extracted image 27 from DOCX".',
      '- Keep markdown only; do not add explanations.',
      '- Output must be Chinese markdown.',
      '',
      cleaned,
    ].join('\n');

    try {
      const content = await Promise.race([
        (async () => {
          const completion = await runtimeClient.client.chat.completions.create({
            model: runtimeClient.model,
            messages: [
              {
                role: 'system',
                content:
                  'You normalize markdown formatting for source-preserving enterprise content. Preserve wording and meaning exactly; only improve formatting and remove meaningless placeholders.',
              },
              {
                role: 'user',
                content: prompt,
              },
            ],
          });

          const result = completion.choices[0]?.message?.content?.trim();
          if (!result) {
            throw new Error('Empty formatting completion content');
          }
          return result;
        })(),
        new Promise<never>((_, reject) => {
          setTimeout(() => {
            reject(
              new Error(
                `Source-preserving formatting timed out after ${this.sourcePreservingFormatTimeoutMs}ms`,
              ),
            );
          }, this.sourcePreservingFormatTimeoutMs);
        }),
      ]);

      return {
        content: this.cleanSourcePreservingBlockContent(content),
        meta: this.buildSuccessMeta(runtimeClient.provider, runtimeClient.model),
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Source-preserving block formatting failed, using deterministic cleanup: ${reason}`);
      return {
        content: cleaned,
        meta: this.buildFallbackMeta(runtimeClient.provider, runtimeClient.model, reason),
      };
    }
  }

  async generateStructurePlan(input: {
    bookName: string;
    entries: Array<{
      entryId: string;
      title: string;
      summary?: string | null;
      parentEntryId?: string | null;
      entryType?: string | null;
      orderIndex: number;
      paragraphCount: number;
      childCount: number;
    }>;
  }): Promise<StructurePlanResult> {
    const runtimeClient = await this.getRuntimeClient();
    if (!runtimeClient) {
      return {
        entries: this.buildStructurePlanFallback(input),
        meta: this.buildFallbackMeta(null, null, 'No runtime client available'),
      };
    }

    const prompt = [
      `Book: ${input.bookName}`,
      'Task: reorganize the existing entries into a cleaner hierarchy and improve titles.',
      'Requirements:',
      '- Keep every entry id in the output.',
      '- Rewrite titles into concise Chinese knowledge-entry titles.',
      '- Organize parent-child relationships for a sensible table of contents.',
      '- Use parentEntryId=null for top-level entries.',
      '- Do not create cycles.',
      '- orderIndex should define sibling order starting from 0.',
      '- Output must be Chinese, but ids must remain unchanged.',
      '',
      'Existing entries:',
      JSON.stringify(input.entries, null, 2),
    ].join('\n');

    try {
      const completion = await this.createStructuredCompletion({
        client: runtimeClient.client,
        model: runtimeClient.model,
        provider: runtimeClient.provider,
        system:
          'You reorganize enterprise knowledge-book structures. Return only a corrected hierarchy and better titles for the given entry ids.',
        prompt,
        schema: STRUCTURE_PLAN_SCHEMA,
      });

      const parsed = JSON.parse(completion) as { entries: StructurePlanItem[] };
      return {
        entries: this.sanitizeStructurePlan(parsed.entries, input.entries),
        meta: this.buildSuccessMeta(runtimeClient.provider, runtimeClient.model),
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Structure planning failed, falling back to deterministic structure plan: ${reason}`);
      return {
        entries: this.buildStructurePlanFallback(input),
        meta: this.buildFallbackMeta(runtimeClient.provider, runtimeClient.model, reason),
      };
    }
  }

  private sanitizeNewEntryCandidate(
    candidate: NewEntryRewriteCandidate,
    fragments: RewriteFragmentInput[],
    fallbackTitle = 'Untitled Entry',
  ): NewEntryRewriteCandidate {
    const fragmentIdSet = new Set(fragments.map((fragment) => fragment.id));
    const safeParagraphs = candidate.paragraphs
      .map((paragraph, index) => {
        const fragmentIds = this.dedupeFragmentIds(
          paragraph.fragmentIds.filter((id) => fragmentIdSet.has(id)),
        );
        const fallbackFragmentId = fragments[index]?.id ?? fragments[0]?.id ?? null;
        return {
          content: this.cleanParagraphContent(paragraph.content, candidate.title),
          explanation: paragraph.explanation.trim(),
          fragmentIds:
            fragmentIds.length > 0 && fallbackFragmentId
              ? fragmentIds
              : fallbackFragmentId
                ? [fallbackFragmentId]
                : [],
        };
      })
      .filter((paragraph) => paragraph.content.length > 0 && paragraph.fragmentIds.length > 0)
      .slice(0, 5);

    if (safeParagraphs.length === 0) {
      return this.buildNewEntryFallback({
        trustedDocumentTitle: candidate.title || 'Untitled Entry',
        fragments,
      });
    }

    return {
      title: this.normalizePlanTitle(candidate.title, fallbackTitle, fragments, 0),
      summary: candidate.summary.trim() || 'Generated candidate entry.',
      paragraphs: safeParagraphs,
    };
  }

  private sanitizeSourcePreservingCandidate(
    candidate: NewEntryRewriteCandidate,
    input: {
      trustedDocumentTitle: string;
      plannedTitle?: string;
      plannedSummary?: string;
      fragments: RewriteFragmentInput[];
    },
  ): NewEntryRewriteCandidate {
    const fragmentIdSet = new Set(input.fragments.map((fragment) => fragment.id));
    const paragraphs = candidate.paragraphs
      .map((paragraph, index) => {
        const fragmentIds = this.dedupeFragmentIds(
          paragraph.fragmentIds.filter((id) => fragmentIdSet.has(id)),
        );
        const fallbackFragmentId = input.fragments[index]?.id ?? input.fragments[0]?.id ?? null;

        return {
          content: this.normalizeSourcePreservingContent(paragraph.content),
          explanation:
            paragraph.explanation.trim() ||
            'Source-preserving candidate generated from trusted fragments.',
          fragmentIds:
            fragmentIds.length > 0 && fallbackFragmentId
              ? fragmentIds
              : fallbackFragmentId
                ? [fallbackFragmentId]
                : [],
        };
      })
      .filter((paragraph) => paragraph.content.length > 0 && paragraph.fragmentIds.length > 0);

    const sanitized = this.ensureSourcePreservingCoverage(paragraphs, input.fragments);

    return {
      title: (input.plannedTitle?.trim() || candidate.title?.trim() || input.trustedDocumentTitle).trim(),
      summary:
        input.plannedSummary?.trim() ||
        candidate.summary?.trim() ||
        `${input.plannedTitle ?? input.trustedDocumentTitle}原文整理。`,
      paragraphs: sanitized,
    };
  }

  private sanitizeEntryUpdateCandidate(
    candidate: EntryUpdateRewriteCandidate,
    input: {
      entryTitle: string;
      currentParagraphs: ExistingParagraphInput[];
      fragments: RewriteFragmentInput[];
    },
  ): EntryUpdateRewriteCandidate {
    const blockIdSet = new Set(input.currentParagraphs.map((paragraph) => paragraph.blockId));
    const fragmentIdSet = new Set(input.fragments.map((fragment) => fragment.id));

    const safeParagraphs = candidate.paragraphs
      .map((paragraph, index) => {
        const filteredFragmentIds = this.dedupeFragmentIds(
          paragraph.fragmentIds.filter((id) => fragmentIdSet.has(id)),
        );
        const fallbackFragmentId =
          input.fragments[index]?.id ?? input.fragments[0]?.id ?? null;
        const mode = paragraph.mode === 'rewrite' ? 'rewrite' : 'insert';
        const targetBlockId =
          mode === 'rewrite' && paragraph.targetBlockId && blockIdSet.has(paragraph.targetBlockId)
            ? paragraph.targetBlockId
            : null;

        return {
          mode: targetBlockId ? mode : 'insert',
          targetBlockId,
          content: this.cleanParagraphContent(paragraph.content, input.entryTitle),
          explanation: paragraph.explanation.trim(),
          fragmentIds:
            filteredFragmentIds.length > 0 && fallbackFragmentId
              ? filteredFragmentIds
              : fallbackFragmentId
                ? [fallbackFragmentId]
                : [],
        } as {
          mode: 'insert' | 'rewrite';
          targetBlockId: string | null;
          content: string;
          explanation: string;
          fragmentIds: string[];
        };
      })
      .filter((paragraph) => paragraph.content.length > 0 && paragraph.fragmentIds.length > 0)
      .slice(0, 5);

    return {
      changeSummary:
        candidate.changeSummary.trim() || `为词条《${input.entryTitle}》生成候选更新。`,
      paragraphs: safeParagraphs,
    };
  }

  private sanitizeStructurePlan(
    items: StructurePlanItem[],
    currentEntries: Array<{
      entryId: string;
      title: string;
      summary?: string | null;
      parentEntryId?: string | null;
      entryType?: string | null;
      orderIndex: number;
      paragraphCount: number;
      childCount: number;
    }>,
  ) {
    const currentMap = new Map(currentEntries.map((entry) => [entry.entryId, entry]));
    const proposedMap = new Map<string, StructurePlanItem>();

    for (const entry of currentEntries) {
      const proposed = items.find((item) => item.entryId === entry.entryId);
      proposedMap.set(entry.entryId, {
        entryId: entry.entryId,
        title: proposed?.title?.trim() || entry.title,
        parentEntryId:
          proposed?.parentEntryId && currentMap.has(proposed.parentEntryId)
            ? proposed.parentEntryId
            : null,
        orderIndex:
          typeof proposed?.orderIndex === 'number' && proposed.orderIndex >= 0
            ? proposed.orderIndex
            : entry.orderIndex,
      });
    }

    for (const [entryId, plan] of proposedMap.entries()) {
      if (plan.parentEntryId === entryId) {
        plan.parentEntryId = null;
      }
      const seen = new Set<string>([entryId]);
      let cursor = plan.parentEntryId;
      while (cursor) {
        if (seen.has(cursor)) {
          plan.parentEntryId = null;
          break;
        }
        seen.add(cursor);
        cursor = proposedMap.get(cursor)?.parentEntryId ?? null;
      }
    }

    return [...proposedMap.values()];
  }

  private buildNewEntryFallback(input: {
    trustedDocumentTitle: string;
    fragments: RewriteFragmentInput[];
    plannedTitle?: string;
    plannedSummary?: string;
  }): NewEntryRewriteCandidate {
    const paragraphs = input.fragments.slice(0, 4).map((fragment) => ({
      content: this.rewriteFragment(fragment.content),
      fragmentIds: [fragment.id],
      explanation: 'Fallback rewrite generated directly from a trusted document fragment.',
    }));

    return {
      title: input.plannedTitle ?? input.trustedDocumentTitle,
      summary:
        input.plannedSummary ??
        `从可信文档《${input.trustedDocumentTitle}》生成的候选词条。`,
      paragraphs,
    };
  }

  private buildSourcePreservingEntryFallback(input: {
    trustedDocumentTitle: string;
    fragments: RewriteFragmentInput[];
    plannedTitle?: string;
    plannedSummary?: string;
  }): NewEntryRewriteCandidate {
    return this.buildSourcePreservingDeterministicCandidate(input);
  }

  private buildEntryUpdateFallback(input: {
    entryTitle: string;
    currentParagraphs: ExistingParagraphInput[];
    fragments: RewriteFragmentInput[];
  }): EntryUpdateRewriteCandidate {
    if (!input.fragments.length) {
      return {
        changeSummary: `词条《${input.entryTitle}》没有可用的新增可信片段。`,
        paragraphs: [],
      };
    }

    const targetParagraph = input.currentParagraphs[0];
    const fragment = input.fragments[0];

    if (targetParagraph) {
      return {
        changeSummary: `基于新增可信片段，为词条《${input.entryTitle}》生成 1 条改写候选。`,
        paragraphs: [
          {
            mode: 'rewrite',
            targetBlockId: targetParagraph.blockId,
            content: `${targetParagraph.content}\n\n补充说明：${this.rewriteFragment(fragment.content)}`,
            fragmentIds: [fragment.id],
            explanation: 'Fallback rewrite appends the most relevant new fragment to the first approved paragraph.',
          },
        ],
      };
    }

    return {
      changeSummary: `基于新增可信片段，为词条《${input.entryTitle}》生成 1 条新增段落候选。`,
      paragraphs: [
        {
          mode: 'insert',
          targetBlockId: null,
          content: this.rewriteFragment(fragment.content),
          fragmentIds: [fragment.id],
          explanation: 'Fallback rewrite creates a new paragraph from the first relevant fragment.',
        },
      ],
    };
  }

  private buildEntryPlanFallback(input: {
    trustedDocumentTitle: string;
    fragments: RewriteFragmentInput[];
  }): EntryPlanItem[] {
    const fragmentGroups = this.buildFallbackFragmentGroups(
      input.fragments,
      input.trustedDocumentTitle,
    );
    const items = fragmentGroups.map((group, index) => {
      const title = this.normalizePlanTitle(
        group.title,
        input.trustedDocumentTitle,
        group.fragments,
        index,
      );
      return {
        title,
        summary: `${title}相关内容整理。`,
        fragmentIds: group.fragments.map((fragment) => fragment.id),
        suggestedParentTitle: null,
      };
    });

    return this.sanitizeEntryPlan(items, input.fragments, input.trustedDocumentTitle);
  }

  private buildSourceHeadingEntryPlan(input: {
    trustedDocumentTitle: string;
    fragments: RewriteFragmentInput[];
    structureMode: Extract<RewriteStructureMode, 'source_headings' | 'single_entry'>;
  }): EntryPlanItem[] {
    const groups = new Map<string, RewriteFragmentInput[]>();

    for (const fragment of input.fragments) {
      const headingKey =
        this.extractStructuredHeading(fragment.headingPath) ?? input.trustedDocumentTitle;
      const current = groups.get(headingKey) ?? [];
      current.push(fragment);
      groups.set(headingKey, current);
    }

    const items = [...groups.entries()].map(([headingTitle, group], index) => ({
      title: this.normalizePlanTitle(
        headingTitle,
        input.trustedDocumentTitle,
        group,
        index,
      ),
      summary: `${headingTitle}相关内容整理。`,
      fragmentIds: group.map((fragment) => fragment.id),
      suggestedParentTitle: this.inferSuggestedParentTitle(group),
    }));

    return this.sanitizeEntryPlan(items, input.fragments, input.trustedDocumentTitle);
  }

  private buildEntryNodePlanFallback(input: {
    trustedDocumentTitle: string;
    plannedEntries: EntryPlanItem[];
    existingEntries: Array<{
      entryId: string;
      title: string;
      summary?: string | null;
      parentEntryId?: string | null;
    }>;
    sourceBlocks: RewriteSourceBlockInput[];
  }): PlannedEntryNodeCandidate[] {
    const existingEntriesByNormalizedTitle = new Map(
      input.existingEntries.map((entry) => [
        this.normalizePlanTitle(entry.title, entry.title, [], 0).toLowerCase(),
        entry,
      ]),
    );

    const allSourceBlockIds = input.sourceBlocks.map((block) => block.id);

    return input.plannedEntries.map((plan, index) => {
      const normalizedTitle = this.normalizePlanTitle(plan.title, plan.title, [], index).toLowerCase();
      const matched = existingEntriesByNormalizedTitle.get(normalizedTitle);

      return {
        action: matched ? 'update' : 'create',
        nodeRef: `n${index + 1}`,
        targetEntryId: matched?.entryId ?? null,
        title: plan.title,
        summary: plan.summary,
        parentRef: null,
        orderIndex: index,
        sourceBlockIds: allSourceBlockIds,
      };
    });
  }

  private sanitizeEntryNodePlan(
    nodes: PlannedEntryNodeCandidate[],
    input: {
      trustedDocumentTitle: string;
      plannedEntries: EntryPlanItem[];
      existingEntries: Array<{
        entryId: string;
        title: string;
        summary?: string | null;
        parentEntryId?: string | null;
      }>;
      sourceBlocks: RewriteSourceBlockInput[];
    },
  ) {
    const allowedSourceBlockIds = new Set(input.sourceBlocks.map((block) => block.id));
    const allowedExistingEntryIds = new Set(input.existingEntries.map((entry) => entry.entryId));

    const sanitized: PlannedEntryNodeCandidate[] = nodes
      .map((node, index) => ({
        action:
          node.action === 'update' || node.action === 'reuse'
            ? node.action
            : ('create' as const),
        nodeRef: node.nodeRef.trim() || `n${index + 1}`,
        targetEntryId:
          node.targetEntryId && allowedExistingEntryIds.has(node.targetEntryId)
            ? node.targetEntryId
            : null,
        title: node.title.trim() || input.plannedEntries[index]?.title || `${input.trustedDocumentTitle} ${index + 1}`,
        summary:
          node.summary.trim() ||
          input.plannedEntries[index]?.summary ||
          `${input.trustedDocumentTitle}相关内容整理。`,
        parentRef:
          node.parentRef?.trim()
            ? node.parentRef.trim()
            : null,
        orderIndex:
          typeof node.orderIndex === 'number' && node.orderIndex >= 0 ? node.orderIndex : index,
        sourceBlockIds: [...new Set(node.sourceBlockIds.filter((id) => allowedSourceBlockIds.has(id)))],
      }))
      .filter((node) => node.sourceBlockIds.length > 0);

    if (sanitized.length === 0) {
      return this.buildEntryNodePlanFallback(input);
    }

    return sanitized;
  }

  private buildStructurePlanFallback(input: {
    bookName: string;
    entries: Array<{
      entryId: string;
      title: string;
      summary?: string | null;
      parentEntryId?: string | null;
      entryType?: string | null;
      orderIndex: number;
      paragraphCount: number;
      childCount: number;
    }>;
  }) {
    return input.entries
      .slice()
      .sort((left, right) => left.orderIndex - right.orderIndex)
      .map((entry, index) => ({
        entryId: entry.entryId,
        title: entry.title,
        parentEntryId: null,
        orderIndex: index,
      }));
  }

  private buildSourcePreservingDeterministicCandidate(input: {
    trustedDocumentTitle: string;
    fragments: RewriteFragmentInput[];
    plannedTitle?: string;
    plannedSummary?: string;
  }): NewEntryRewriteCandidate {
    return {
      title: input.plannedTitle?.trim() || input.trustedDocumentTitle,
      summary:
        input.plannedSummary?.trim() ||
        `${input.plannedTitle ?? input.trustedDocumentTitle}原文整理。`,
      paragraphs: this.ensureSourcePreservingCoverage([], input.fragments),
    };
  }

  private ensureSourcePreservingCoverage(
    paragraphs: Array<{
      content: string;
      explanation: string;
      fragmentIds: string[];
    }>,
    fragments: RewriteFragmentInput[],
  ) {
    const coveredFragmentIds = new Set(
      paragraphs.flatMap((paragraph) => this.dedupeFragmentIds(paragraph.fragmentIds)),
    );

    const normalizedParagraphs = paragraphs.map((paragraph) => ({
      ...paragraph,
      fragmentIds: this.dedupeFragmentIds(paragraph.fragmentIds),
      content: this.normalizeSourcePreservingContent(paragraph.content),
    }));

    for (const fragment of fragments) {
      if (coveredFragmentIds.has(fragment.id)) {
        continue;
      }

      normalizedParagraphs.push({
        content: this.normalizeSourcePreservingContent(fragment.content),
        explanation:
          'Source-preserving deterministic import preserves the original trusted fragment ordering.',
        fragmentIds: [fragment.id],
      });
      coveredFragmentIds.add(fragment.id);
    }

    return normalizedParagraphs.filter(
      (paragraph) => paragraph.content.length > 0 && paragraph.fragmentIds.length > 0,
    );
  }

  private sanitizeEntryPlan(
    items: EntryPlanItem[],
    fragments: RewriteFragmentInput[],
    fallbackTitle: string,
  ) {
    const fragmentIdSet = new Set(fragments.map((fragment) => fragment.id));
    const assigned = new Set<string>();
    const plans = items
      .map((item, index) => {
        const fragmentIds = this.dedupeFragmentIds(item.fragmentIds).filter((id) => {
          if (!fragmentIdSet.has(id) || assigned.has(id)) {
            return false;
          }
          assigned.add(id);
          return true;
        });

        return {
          title: item.title.trim() || `${fallbackTitle} ${index + 1}`,
          summary: item.summary.trim() || `${item.title.trim() || fallbackTitle}相关内容整理。`,
          fragmentIds,
          suggestedParentTitle: item.suggestedParentTitle?.trim() || null,
        };
      })
      .filter((item) => item.fragmentIds.length > 0);

    const uncovered = fragments
      .map((fragment) => fragment.id)
      .filter((id) => !assigned.has(id));

    if (uncovered.length > 0) {
      if (plans.length === 0) {
        plans.push({
          title: fallbackTitle,
          summary: `${fallbackTitle}相关内容整理。`,
          fragmentIds: uncovered,
          suggestedParentTitle: null,
        });
      } else {
        plans[plans.length - 1].fragmentIds.push(...uncovered);
      }
    }

    const normalizedPlans = plans.map((plan, index) => ({
      ...plan,
      title: this.normalizePlanTitle(
        plan.title,
        fallbackTitle,
        plan.fragmentIds
          .map((fragmentId) => fragments.find((fragment) => fragment.id === fragmentId) ?? null)
          .filter((fragment): fragment is RewriteFragmentInput => Boolean(fragment)),
        index,
      ),
    }));

    if (normalizedPlans.length === 1 && fragments.length >= 6) {
      const singlePlan = normalizedPlans[0];
      const singlePlanFragments = singlePlan.fragmentIds
        .map((fragmentId) => fragments.find((fragment) => fragment.id === fragmentId) ?? null)
        .filter((fragment): fragment is RewriteFragmentInput => Boolean(fragment));

      return this.buildFallbackFragmentGroups(singlePlanFragments, fallbackTitle)
        .map((group, index) => {
          const title = this.normalizePlanTitle(
            group.title,
            fallbackTitle,
            group.fragments,
            index,
          );
          return {
            title,
            summary: `${title}相关内容整理。`,
            fragmentIds: group.fragments.map((fragment) => fragment.id),
            suggestedParentTitle: null,
          };
        })
        .slice(0, 12);
    }

    return normalizedPlans.slice(0, 12);
  }

  private rewriteFragment(content: string) {
    return this.cleanParagraphContent(content);
  }

  private dedupeFragmentIds(fragmentIds: string[]) {
    return [...new Set(fragmentIds.filter(Boolean))];
  }

  private cleanParagraphContent(content: string, title?: string) {
    let normalized = content.trim();
    if (title) {
      const escapedTitle = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      normalized = normalized.replace(new RegExp(`^${escapedTitle}[：:\\-\\s]+`, 'u'), '');
    }

    return normalized
      .replace(/\s+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  private normalizeSourcePreservingContent(content: string) {
    return content
      .trim()
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  private cleanSourcePreservingBlockContent(content: string) {
    return this.normalizeSourcePreservingContent(
      content
        .replace(/^插图[:：]\s*Extracted image \d+ from DOCX\s*$/gim, '')
        .replace(/^插图[:：]\s*Extracted image [^\n]*$/gim, '')
        .replace(/^图片[:：]\s*Extracted image [^\n]*$/gim, ''),
    );
  }

  private inferTitleFromContent(content: string) {
    const firstSentence = content
      .split(/[\n。！？!?]/)
      .map((item) => item.trim())
      .find(Boolean);

    if (!firstSentence) {
      return null;
    }

    return firstSentence.length > 28 ? `${firstSentence.slice(0, 28)}…` : firstSentence;
  }

  private buildFallbackFragmentGroups(
    fragments: RewriteFragmentInput[],
    trustedDocumentTitle: string,
  ) {
    const groups: Array<{ title: string; fragments: RewriteFragmentInput[] }> = [];
    let currentGroup: { title: string; fragments: RewriteFragmentInput[] } | null = null;

    for (const fragment of fragments) {
      const headingTitle = this.extractBestHeading(fragment.headingPath);
      const inferredTitle = this.inferTitleFromContent(fragment.content);
      const candidateTitle =
        headingTitle && !this.isGenericPlanTitle(headingTitle, trustedDocumentTitle)
          ? headingTitle
          : inferredTitle && !this.isGenericPlanTitle(inferredTitle, trustedDocumentTitle)
            ? inferredTitle
            : trustedDocumentTitle;

      if (
        !currentGroup ||
        (candidateTitle !== currentGroup.title &&
          !this.isGenericPlanTitle(candidateTitle, trustedDocumentTitle))
      ) {
        currentGroup = {
          title: candidateTitle,
          fragments: [],
        };
        groups.push(currentGroup);
      }

      currentGroup.fragments.push(fragment);
    }

    if (groups.length === 1 && fragments.length >= 6) {
      const chunkSize = fragments.length >= 10 ? 3 : 2;
      return Array.from({ length: Math.ceil(fragments.length / chunkSize) }, (_, index) => {
        const chunk = fragments.slice(index * chunkSize, index * chunkSize + chunkSize);
        return {
          title: this.inferChunkTitle(chunk, trustedDocumentTitle, index),
          fragments: chunk,
        };
      });
    }

    return groups;
  }

  private normalizePlanTitle(
    title: string | null | undefined,
    trustedDocumentTitle: string,
    fragments: RewriteFragmentInput[],
    index: number,
  ) {
    const rawTitle = this.cleanPlanTitle(title?.trim() || '');
    if (rawTitle && !this.isGenericPlanTitle(rawTitle, trustedDocumentTitle)) {
      return rawTitle;
    }

    const headingTitle =
      fragments
        .map((fragment) => this.extractBestHeading(fragment.headingPath))
        .find((value) => value && !this.isGenericPlanTitle(value, trustedDocumentTitle)) ?? null;
    if (headingTitle) {
      return this.composeKnowledgeTitle(trustedDocumentTitle, headingTitle);
    }

    const inferredTitle =
      fragments
        .map((fragment) => this.inferTitleFromContent(fragment.content))
        .find((value) => value && !this.isGenericPlanTitle(value, trustedDocumentTitle)) ?? null;
    if (inferredTitle) {
      return this.composeKnowledgeTitle(trustedDocumentTitle, inferredTitle);
    }

    return `${trustedDocumentTitle} · 主题 ${index + 1}`;
  }

  private cleanPlanTitle(title: string) {
    return title
      .replace(/[（(][^）)]*(名单很长|联系我们|扫码|领取|加微信|微信|vx|v信|免费资料|获取资料)[^）)]*[）)]/giu, '')
      .replace(/[:：]\s*[（(]?(名单很长|联系我们|扫码|领取|加微信|微信|vx|v信|免费资料|获取资料).*$/giu, '')
      .replace(/\b(名单很长|联系我们|扫码|领取|加微信|微信|vx|v信|免费资料|获取资料)\b.*$/giu, '')
      .replace(/[：:、，,；;]+$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  private extractBestHeading(headingPath?: string[] | null) {
    if (!headingPath?.length) {
      return null;
    }

    const candidate = [...headingPath]
      .reverse()
      .map((item) => item.trim())
      .find(Boolean);
    return candidate || null;
  }

  private extractStructuredHeading(headingPath?: string[] | null) {
    if (!headingPath?.length) {
      return null;
    }

    const cleaned = headingPath
      .map((item) => item.trim())
      .filter(Boolean)
      .filter((item) => !/^page\s*\d+$/i.test(item));

    if (!cleaned.length) {
      return null;
    }

    return cleaned[cleaned.length - 1] ?? null;
  }

  private inferSuggestedParentTitle(fragments: RewriteFragmentInput[]) {
    const path = fragments
      .map((fragment) => fragment.headingPath ?? [])
      .find((items) => Array.isArray(items) && items.length >= 2);

    if (!path) {
      return null;
    }

    const cleaned = path
      .map((item) => item.trim())
      .filter(Boolean)
      .filter((item) => !/^page\s*\d+$/i.test(item));

    if (cleaned.length < 2) {
      return null;
    }

    return cleaned[cleaned.length - 2] ?? null;
  }

  private inferChunkTitle(
    fragments: RewriteFragmentInput[],
    trustedDocumentTitle: string,
    index: number,
  ) {
    const headingTitle =
      fragments
        .map((fragment) => this.extractBestHeading(fragment.headingPath))
        .find((value) => value && !this.isGenericPlanTitle(value, trustedDocumentTitle)) ?? null;
    if (headingTitle) {
      return this.composeKnowledgeTitle(trustedDocumentTitle, headingTitle);
    }

    const inferredTitle =
      fragments
        .map((fragment) => this.inferTitleFromContent(fragment.content))
        .find((value) => value && !this.isGenericPlanTitle(value, trustedDocumentTitle)) ?? null;
    if (inferredTitle) {
      return this.composeKnowledgeTitle(trustedDocumentTitle, inferredTitle);
    }

    return `${trustedDocumentTitle} · 主题 ${index + 1}`;
  }

  private composeKnowledgeTitle(trustedDocumentTitle: string, sectionTitle: string) {
    if (this.isGenericPlanTitle(sectionTitle, trustedDocumentTitle)) {
      return trustedDocumentTitle;
    }

    if (sectionTitle.startsWith(trustedDocumentTitle)) {
      return sectionTitle;
    }

    return `${trustedDocumentTitle}：${sectionTitle}`;
  }

  private isGenericPlanTitle(title: string, trustedDocumentTitle: string) {
    const normalized = title.trim().toLowerCase();
    const normalizedDocTitle = trustedDocumentTitle.trim().toLowerCase();
    if (!normalized) {
      return true;
    }
    if (normalized === normalizedDocTitle) {
      return true;
    }
    if (/^page\s*\d+$/i.test(normalized)) {
      return true;
    }
    if (/^第?\d+[章节部分篇]|^[一二三四五六七八九十]+[、.]?$/.test(title.trim())) {
      return true;
    }
    return false;
  }

  private async createStructuredCompletion(input: {
    client: OpenAI;
    model: string;
    provider: 'openai' | 'gemini' | 'deepseek' | 'doubao';
    system: string;
    prompt: string;
    schema:
      | typeof ENTRY_PLAN_SCHEMA
      | typeof ENTRY_NODE_PLAN_SCHEMA
      | typeof NEW_ENTRY_SCHEMA
      | typeof ENTRY_UPDATE_SCHEMA
      | typeof STRUCTURE_PLAN_SCHEMA;
  }): Promise<string> {
    const userPrompt =
      input.provider === 'openai'
        ? input.prompt
        : [
            input.prompt,
            '',
            'Return valid JSON only.',
            'Do not wrap the JSON in markdown code fences.',
            `JSON shape: ${JSON.stringify(input.schema.schema)}`,
          ].join('\n');

    return Promise.race([
      (async () => {
        const completion = await input.client.chat.completions.create({
          model: input.model,
          messages: [
            {
              role: 'system',
              content: input.system,
            },
            {
              role: 'user',
              content: userPrompt,
            },
          ],
          ...(input.provider === 'openai'
            ? {
                response_format: {
                  type: 'json_schema' as const,
                  json_schema: input.schema,
                },
              }
            : {
                response_format: {
                  type: 'json_object' as const,
                },
              }),
        });

        const content = completion.choices[0]?.message?.content;
        if (!content) {
          throw new Error('Empty structured completion content');
        }
        return this.extractJsonPayload(content);
      })(),
      new Promise<never>((_, reject) => {
        setTimeout(() => {
          reject(new Error(`Rewrite generation timed out after ${this.timeoutMs}ms`));
        }, this.timeoutMs);
      }),
    ]);
  }

  private buildSuccessMeta(provider: RewriteExecutionMeta['provider'], model: string | null): RewriteExecutionMeta {
    return {
      provider,
      model,
      usedFallback: false,
      fallbackReason: null,
    };
  }

  private buildFallbackMeta(
    provider: RewriteExecutionMeta['provider'],
    model: string | null,
    fallbackReason: string,
  ): RewriteExecutionMeta {
    return {
      provider,
      model,
      usedFallback: true,
      fallbackReason,
    };
  }

  private buildDeterministicMeta(model: string): RewriteExecutionMeta {
    return {
      provider: null,
      model,
      usedFallback: false,
      fallbackReason: null,
    };
  }

  private async getRuntimeClient(): Promise<{
    client: OpenAI;
    model: string;
    provider: 'openai' | 'gemini' | 'deepseek' | 'doubao';
    fallbackReason: string | null;
  } | null> {
    const config = await this.runtimeModelSettingsService.getActiveModelConfig('document');
    const apiKey = config.apiKey?.trim() || process.env.OPENAI_API_KEY?.trim() || '';

    if (!apiKey) {
      return null;
    }

    if (config.provider === 'gemini') {
      this.logger.warn('Gemini is configured for document rewrite, but runtime rewrite currently supports OpenAI-compatible providers only. Falling back.');
      return null;
    }

    const baseURL = this.getOpenAiCompatibleBaseUrl(config.provider, config.baseUrl);
    return {
      client: new OpenAI({
        apiKey,
        baseURL,
      }),
      provider: config.provider,
      model: config.model?.trim() || process.env.OPENAI_REWRITE_MODEL || 'gpt-4.1-mini',
      fallbackReason: null,
    };
  }

  private getOpenAiCompatibleBaseUrl(
    provider: 'openai' | 'gemini' | 'deepseek' | 'doubao',
    configuredBaseUrl: string,
  ) {
    const cleaned = configuredBaseUrl.trim().replace(/\/+$/, '');
    switch (provider) {
      case 'openai':
        return cleaned || 'https://api.openai.com/v1';
      case 'deepseek':
        return cleaned.endsWith('/v1') ? cleaned : `${cleaned || 'https://api.deepseek.com'}/v1`;
      case 'doubao':
        return cleaned.endsWith('/api/v3') ? cleaned : `${cleaned || 'https://ark.cn-beijing.volces.com'}/api/v3`;
      case 'gemini':
        return cleaned;
    }
  }

  private extractJsonPayload(content: string) {
    const trimmed = content.trim();
    if (!trimmed) {
      throw new Error('Empty completion payload');
    }

    const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fencedMatch?.[1]) {
      return fencedMatch[1].trim();
    }

    const firstObject = trimmed.indexOf('{');
    const lastObject = trimmed.lastIndexOf('}');
    if (firstObject >= 0 && lastObject > firstObject) {
      return trimmed.slice(firstObject, lastObject + 1);
    }

    throw new Error('Model did not return valid JSON payload');
  }
}
