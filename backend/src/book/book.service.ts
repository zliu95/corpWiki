import { Injectable, NotFoundException } from '@nestjs/common';
import { BookStatus, JobStatus, Prisma, ReviewTargetType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateBookDto } from './dto/create-book.dto';
import { UpdateBookDto } from './dto/update-book.dto';

@Injectable()
export class BookService {
  constructor(private readonly prisma: PrismaService) {}

  async createBook(createdById: string, dto: CreateBookDto) {
    const data: Prisma.BookUncheckedCreateInput = {
      name: dto.name,
      description: dto.description,
      status: BookStatus.ACTIVE,
      publishToReader: dto.publishToReader ?? false,
      publishAsKnowledgeBase: dto.publishAsKnowledgeBase ?? false,
      createdById,
    };

    return this.prisma.book.create({
      data,
    });
  }

  async listBooks(query: PaginationQueryDto) {
    const skip = (query.page - 1) * query.pageSize;

    const [items, total, activeRewriteGroups] = await this.prisma.$transaction([
      this.prisma.book.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
      }),
      this.prisma.book.count(),
      this.prisma.rewriteJob.groupBy({
        by: ['bookId'],
        where: {
          status: {
            in: [JobStatus.PENDING, JobStatus.RUNNING],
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
    const activeRewriteMap = new Map(
      activeRewriteGroups.map((group) => [
        group.bookId,
        typeof group._count === 'object' && group._count && '_all' in group._count
          ? group._count._all ?? 0
          : 0,
      ]),
    );

    return {
      items: items.map((item) => ({
        ...item,
        taskLocked: (activeRewriteMap.get(item.id) ?? 0) > 0,
        taskLockReason:
          (activeRewriteMap.get(item.id) ?? 0) > 0 ? 'Rewrite jobs are currently running.' : null,
        activeRewriteJobCount: activeRewriteMap.get(item.id) ?? 0,
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getBook(id: string) {
    const [book, activeRewriteJobCount] = await Promise.all([
      this.prisma.book.findUnique({
        where: { id },
      }),
      this.prisma.rewriteJob.count({
        where: {
          bookId: id,
          status: {
            in: [JobStatus.PENDING, JobStatus.RUNNING],
          },
        },
      }),
    ]);

    if (!book) {
      throw new NotFoundException(`Book ${id} not found`);
    }

    return {
      ...book,
      taskLocked: activeRewriteJobCount > 0,
      taskLockReason: activeRewriteJobCount > 0 ? 'Rewrite jobs are currently running.' : null,
      activeRewriteJobCount,
    };
  }

  async updateBook(id: string, dto: UpdateBookDto) {
    await this.getBook(id);

    const data: Prisma.BookUncheckedUpdateInput = {
      name: dto.name,
      description: dto.description,
      publishToReader: dto.publishToReader,
      publishAsKnowledgeBase: dto.publishAsKnowledgeBase,
    };

    return this.prisma.book.update({
      where: { id },
      data,
    });
  }

  async deleteBook(id: string) {
    await this.getBook(id);

    return this.prisma.$transaction(async (tx) => {
      const entries = await tx.entry.findMany({
        where: { bookId: id },
        select: { id: true },
      });
      const entryIds = entries.map((entry) => entry.id);

      const [titleRevisions, paragraphBlocks] = await Promise.all([
        entryIds.length
          ? tx.entryTitleRevision.findMany({
              where: { entryId: { in: entryIds } },
              select: { id: true },
            })
          : Promise.resolve([]),
        entryIds.length
          ? tx.paragraphBlock.findMany({
              where: { entryId: { in: entryIds } },
              select: { id: true },
            })
          : Promise.resolve([]),
      ]);

      const paragraphBlockIds = paragraphBlocks.map((block) => block.id);
      const titleRevisionIds = titleRevisions.map((revision) => revision.id);

      const paragraphVersions = paragraphBlockIds.length
        ? await tx.paragraphVersion.findMany({
            where: { paragraphBlockId: { in: paragraphBlockIds } },
            select: { id: true },
          })
        : [];
      const paragraphVersionIds = paragraphVersions.map((version) => version.id);

      const evidenceSetLinks = paragraphVersionIds.length
        ? await tx.paragraphEvidenceBinding.findMany({
            where: { paragraphVersionId: { in: paragraphVersionIds } },
            select: { evidenceSetId: true },
          })
        : [];
      const evidenceSetIds = [...new Set(evidenceSetLinks.map((item) => item.evidenceSetId))];

      await tx.reviewTask.deleteMany({
        where: {
          OR: [
            { bookId: id },
            titleRevisionIds.length
              ? {
                  targetType: ReviewTargetType.ENTRY_TITLE_REVISION,
                  targetId: { in: titleRevisionIds },
                }
              : undefined,
            paragraphVersionIds.length
              ? {
                  targetType: ReviewTargetType.PARAGRAPH_VERSION,
                  targetId: { in: paragraphVersionIds },
                }
              : undefined,
          ].filter(Boolean) as object[],
        },
      });

      if (paragraphVersionIds.length) {
        await tx.paragraphEvidenceBinding.deleteMany({
          where: { paragraphVersionId: { in: paragraphVersionIds } },
        });
      }

      if (evidenceSetIds.length) {
        await tx.evidenceSetFragment.deleteMany({
          where: { evidenceSetId: { in: evidenceSetIds } },
        });
        await tx.evidenceSet.deleteMany({
          where: { id: { in: evidenceSetIds } },
        });
      }

      await tx.book.delete({
        where: { id },
      });

      return { id };
    });
  }
}
