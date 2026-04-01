import { Injectable } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { KnowledgeBaseService } from '../knowledge-base/knowledge-base.service';

type McpCallArgs = Record<string, unknown>;
type McpToolResult =
  | {
      tool: string;
      isError: false;
      content: Array<{ type: 'json'; json: unknown }>;
    }
  | {
      tool: string;
      isError: true;
      content: Array<{ type: 'text'; text: string }>;
      error: {
        code: string;
        message: string;
      };
    };

@Injectable()
export class McpService {
  constructor(private readonly knowledgeBaseService: KnowledgeBaseService) {}

  listTools() {
    return {
      tools: [
        {
          name: 'list_knowledge_bases',
          description: 'List published knowledge bases available to this token.',
          inputSchema: {
            type: 'object',
            properties: {
              page: { type: 'number' },
              pageSize: { type: 'number' },
            },
          },
        },
        {
          name: 'get_knowledge_base',
          description: 'Get basic metadata for a published knowledge base.',
          inputSchema: {
            type: 'object',
            required: ['bookId'],
            properties: {
              bookId: { type: 'string' },
            },
          },
        },
        {
          name: 'get_knowledge_base_toc',
          description: 'Get the table of contents for a published knowledge base.',
          inputSchema: {
            type: 'object',
            required: ['bookId'],
            properties: {
              bookId: { type: 'string' },
            },
          },
        },
        {
          name: 'get_knowledge_base_entry',
          description: 'Get a published entry from a knowledge base.',
          inputSchema: {
            type: 'object',
            required: ['bookId', 'entryId'],
            properties: {
              bookId: { type: 'string' },
              entryId: { type: 'string' },
            },
          },
        },
        {
          name: 'get_entry_paragraphs',
          description: 'Get published paragraph blocks for a knowledge base entry.',
          inputSchema: {
            type: 'object',
            required: ['bookId', 'entryId'],
            properties: {
              bookId: { type: 'string' },
              entryId: { type: 'string' },
            },
          },
        },
        {
          name: 'get_evidence_set',
          description: 'Get a published evidence set from a knowledge base.',
          inputSchema: {
            type: 'object',
            required: ['bookId', 'evidenceSetId'],
            properties: {
              bookId: { type: 'string' },
              evidenceSetId: { type: 'string' },
            },
          },
        },
        {
          name: 'search_knowledge_base',
          description: 'Semantic search over a published knowledge base.',
          inputSchema: {
            type: 'object',
            required: ['bookId', 'query'],
            properties: {
              bookId: { type: 'string' },
              query: { type: 'string' },
            },
          },
        },
        {
          name: 'ask_knowledge_base',
          description: 'Question answering over approved content in a published knowledge base.',
          inputSchema: {
            type: 'object',
            required: ['bookId', 'question'],
            properties: {
              bookId: { type: 'string' },
              question: { type: 'string' },
            },
          },
        },
      ],
    };
  }

  async callTool(
    name: string,
    args: McpCallArgs,
    allowedBookIds: string[],
  ): Promise<McpToolResult> {
    try {
      let payload: unknown;

      switch (name) {
      case 'list_knowledge_bases':
        payload = await this.knowledgeBaseService.listPublishedKnowledgeBases(
          {
            page: this.asNumber(args.page, 1),
            pageSize: this.asNumber(args.pageSize, 20),
          } as PaginationQueryDto,
          allowedBookIds,
        );
        break;
      case 'get_knowledge_base':
        payload = await this.knowledgeBaseService.getKnowledgeBase(
          this.asString(args.bookId),
          allowedBookIds,
        );
        break;
      case 'get_knowledge_base_toc':
        payload = await this.knowledgeBaseService.getKnowledgeBaseToc(
          this.asString(args.bookId),
          allowedBookIds,
        );
        break;
      case 'get_knowledge_base_entry':
        payload = await this.knowledgeBaseService.getKnowledgeBaseEntry(
          this.asString(args.bookId),
          this.asString(args.entryId),
          allowedBookIds,
        );
        break;
      case 'get_entry_paragraphs':
        payload = await this.knowledgeBaseService.getKnowledgeBaseEntryParagraphs(
          this.asString(args.bookId),
          this.asString(args.entryId),
          allowedBookIds,
        );
        break;
      case 'get_evidence_set':
        payload = await this.knowledgeBaseService.getKnowledgeBaseEvidenceSet(
          this.asString(args.bookId),
          this.asString(args.evidenceSetId),
          allowedBookIds,
        );
        break;
      case 'search_knowledge_base':
        payload = await this.knowledgeBaseService.searchKnowledgeBaseFragments(
          this.asString(args.bookId),
          {
            query: this.asString(args.query),
            limit: this.asNumber(args.limit, 5),
          },
          allowedBookIds,
        );
        break;
      case 'ask_knowledge_base':
        payload = await this.knowledgeBaseService.answerKnowledgeBaseQuestion(
          this.asString(args.bookId),
          {
            question: this.asString(args.question),
            limit: this.asNumber(args.limit, 5),
          },
          allowedBookIds,
        );
        break;
      default:
        return {
          tool: name,
          isError: true,
          content: [
            {
              type: 'text',
              text: `Tool ${name} is not available.`,
            },
          ],
          error: {
            code: 'tool_not_found',
            message: `Tool ${name} is not available.`,
          },
        };
    }

      return {
        tool: name,
        isError: false,
        content: [
          {
            type: 'json',
            json: payload,
          },
        ],
      };
    } catch (error) {
      return {
        tool: name,
        isError: true,
        content: [
          {
            type: 'text',
            text: error instanceof Error ? error.message : 'Tool call failed.',
          },
        ],
        error: {
          code: 'tool_call_failed',
          message: error instanceof Error ? error.message : 'Tool call failed.',
        },
      };
    }
  }

  private asString(value: unknown) {
    return typeof value === 'string' ? value : '';
  }

  private asNumber(value: unknown, fallback: number) {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  }
}
