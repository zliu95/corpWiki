import { Injectable, NotFoundException } from '@nestjs/common';
import { BookStatus } from '@prisma/client';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { EvidenceService } from '../evidence/evidence.service';
import { EntryService } from '../entry/entry.service';
import { PrismaService } from '../prisma/prisma.service';
import { AskQuestionDto } from '../qa/dto/ask-question.dto';
import { QaService } from '../qa/qa.service';
import { SearchFragmentsDto } from '../search/dto/search-fragments.dto';
import { SearchService } from '../search/search.service';
import { TocService } from '../toc/toc.service';

@Injectable()
export class KnowledgeBaseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tocService: TocService,
    private readonly entryService: EntryService,
    private readonly searchService: SearchService,
    private readonly qaService: QaService,
    private readonly evidenceService: EvidenceService,
  ) {}

  async listPublishedKnowledgeBases(query: PaginationQueryDto, allowedBookIds: string[] = []) {
    const skip = (query.page - 1) * query.pageSize;
    const where = {
      status: BookStatus.ACTIVE,
      publishAsKnowledgeBase: true,
      ...(allowedBookIds.length > 0 ? { id: { in: allowedBookIds } } : {}),
    } as const;

    const [items, total, entryCounts] = await this.prisma.$transaction([
      this.prisma.book.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip,
        take: query.pageSize,
      }),
      this.prisma.book.count({ where }),
      this.prisma.entry.groupBy({
        by: ['bookId'],
        where: {
          book: {
            status: BookStatus.ACTIVE,
            publishAsKnowledgeBase: true,
            ...(allowedBookIds.length > 0 ? { id: { in: allowedBookIds } } : {}),
          },
        },
        orderBy: {
          bookId: 'asc',
        },
        _count: {
          _all: true,
        },
      }),
    ]);

    const entryCountMap = new Map(
      entryCounts.map((item) => [
        item.bookId,
        typeof item._count === 'object' && item._count && '_all' in item._count
          ? item._count._all ?? 0
          : 0,
      ]),
    );

    return {
      items: items.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        updatedAt: item.updatedAt,
        entryCount: entryCountMap.get(item.id) ?? 0,
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getKnowledgeBase(bookId: string, allowedBookIds: string[] = []) {
    const book = await this.assertPublishedKnowledgeBase(bookId, allowedBookIds);
    return {
      id: book.id,
      name: book.name,
      description: book.description,
      updatedAt: book.updatedAt,
      publishToReader: book.publishToReader,
      publishAsKnowledgeBase: book.publishAsKnowledgeBase,
    };
  }

  async getKnowledgeBaseToc(bookId: string, allowedBookIds: string[] = []) {
    await this.assertPublishedKnowledgeBase(bookId, allowedBookIds);
    return this.tocService.getBookToc(bookId);
  }

  async listKnowledgeBaseEntries(
    bookId: string,
    query: PaginationQueryDto,
    allowedBookIds: string[] = [],
  ) {
    await this.assertPublishedKnowledgeBase(bookId, allowedBookIds);
    return this.entryService.listEntries(bookId, query);
  }

  async getKnowledgeBaseEntry(bookId: string, entryId: string, allowedBookIds: string[] = []) {
    await this.assertPublishedKnowledgeBase(bookId, allowedBookIds);
    const entry = await this.entryService.getEntry(entryId);

    if (entry.bookId !== bookId) {
      throw new NotFoundException(`Entry ${entryId} not found in knowledge base ${bookId}`);
    }

    return entry;
  }

  async getKnowledgeBaseEntryParagraphs(
    bookId: string,
    entryId: string,
    allowedBookIds: string[] = [],
  ) {
    const entry = await this.getKnowledgeBaseEntry(bookId, entryId, allowedBookIds);
    return {
      bookId,
      entryId,
      title: entry.title,
      paragraphs: entry.paragraphs,
    };
  }

  async getKnowledgeBaseEvidenceSet(
    bookId: string,
    evidenceSetId: string,
    allowedBookIds: string[] = [],
  ) {
    await this.assertPublishedKnowledgeBase(bookId, allowedBookIds);

    const binding = await this.prisma.paragraphEvidenceBinding.findFirst({
      where: {
        evidenceSetId,
        paragraphVersion: {
          paragraphBlock: {
            entry: {
              bookId,
            },
          },
        },
      },
      select: { id: true },
    });

    if (!binding) {
      throw new NotFoundException(`Evidence set ${evidenceSetId} not found in knowledge base ${bookId}`);
    }

    return this.evidenceService.getEvidenceSet(evidenceSetId);
  }

  async searchKnowledgeBaseFragments(
    bookId: string,
    query: SearchFragmentsDto,
    allowedBookIds: string[] = [],
  ) {
    await this.assertPublishedKnowledgeBase(bookId, allowedBookIds);
    return this.searchService.searchFragments({
      ...query,
      bookId,
    });
  }

  async answerKnowledgeBaseQuestion(
    bookId: string,
    query: AskQuestionDto,
    allowedBookIds: string[] = [],
  ) {
    await this.assertPublishedKnowledgeBase(bookId, allowedBookIds);
    return this.qaService.answerQuestion({
      ...query,
      bookId,
    });
  }

  private async assertPublishedKnowledgeBase(bookId: string, allowedBookIds: string[] = []) {
    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
    });

    const denied = allowedBookIds.length > 0 && !allowedBookIds.includes(bookId);
    if (!book || book.status !== BookStatus.ACTIVE || !book.publishAsKnowledgeBase || denied) {
      throw new NotFoundException(`Knowledge base ${bookId} not found`);
    }

    return book;
  }
}
