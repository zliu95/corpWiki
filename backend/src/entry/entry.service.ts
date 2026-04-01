import { Injectable, NotFoundException } from '@nestjs/common';
import { ParagraphBlockStatus, Prisma, RevisionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

@Injectable()
export class EntryService {
  constructor(private readonly prisma: PrismaService) {}

  async listEntries(bookId: string, query: PaginationQueryDto) {
    const skip = (query.page - 1) * query.pageSize;

    const [entries, total] = await this.prisma.$transaction([
      this.prisma.entry.findMany({
        where: { bookId },
        orderBy: [
          { parentEntryId: 'asc' },
          { orderIndex: 'asc' },
          { updatedAt: 'desc' },
        ],
        skip,
        take: query.pageSize,
        include: {
          latestApprovedTitleRevision: true,
          titleRevisions: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
          paragraphBlocks: {
            where: { status: ParagraphBlockStatus.ACTIVE },
            select: {
              id: true,
              latestApprovedVersionId: true,
              versions: {
                where: {
                  status: RevisionStatus.PENDING_REVIEW,
                },
                select: { id: true },
              },
            },
          },
          childEntries: {
            select: { id: true },
          },
        },
      }),
      this.prisma.entry.count({
        where: { bookId },
      }),
    ]);

    return {
      items: entries.map((entry) => {
        const approvedParagraphCount = entry.paragraphBlocks.filter(
          (block) => block.latestApprovedVersionId,
        ).length;
        const pendingParagraphCount = entry.paragraphBlocks.filter(
          (block) => !block.latestApprovedVersionId && block.versions.length > 0,
        ).length;

        return {
          id: entry.id,
          parentEntryId: entry.parentEntryId,
          entryType: entry.entryType,
          content: entry.content,
          title:
            entry.latestApprovedTitleRevision?.title ??
            entry.titleRevisions[0]?.title ??
            'Untitled Entry',
          status: entry.status,
          paragraphCount: approvedParagraphCount,
          pendingParagraphCount,
          childCount: entry.childEntries.length,
          updatedAt: entry.updatedAt,
        };
      }),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getEntry(entryId: string) {
    const entry = await this.prisma.entry.findUnique({
      where: { id: entryId },
      include: {
        latestApprovedTitleRevision: true,
        titleRevisions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        paragraphBlocks: {
          where: { status: ParagraphBlockStatus.ACTIVE },
          orderBy: { orderIndex: 'asc' },
          include: {
            latestApprovedVersion: {
              include: {
                evidenceBindings: {
                  include: {
                    evidenceSet: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!entry) {
      throw new NotFoundException(`Entry ${entryId} not found`);
    }

    return {
      id: entry.id,
      bookId: entry.bookId,
      parentEntryId: entry.parentEntryId,
      entryType: entry.entryType,
      content: entry.content,
      title:
        entry.latestApprovedTitleRevision?.title ??
        entry.titleRevisions[0]?.title ??
        'Untitled Entry',
      status: entry.status,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      paragraphs: entry.paragraphBlocks
        .filter((block) => block.latestApprovedVersion)
        .map((block) => ({
          blockId: block.id,
          versionId: block.latestApprovedVersion!.id,
          orderIndex: block.orderIndex,
          blockType: block.blockType,
          content: block.latestApprovedVersion!.content,
          evidenceSetIds: block.latestApprovedVersion!.evidenceBindings.map(
            (binding) => binding.evidenceSetId,
          ),
          updatedAt:
            block.latestApprovedVersion!.reviewedAt ??
            block.latestApprovedVersion!.createdAt,
        })),
    };
  }

  async getEntryHistory(entryId: string) {
    const entry = await this.prisma.entry.findUnique({
      where: { id: entryId },
      include: {
        titleRevisions: {
          orderBy: { createdAt: 'desc' },
        },
        paragraphBlocks: {
          orderBy: { orderIndex: 'asc' },
          include: {
            latestApprovedVersion: true,
            versions: {
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
    });

    if (!entry) {
      throw new NotFoundException(`Entry ${entryId} not found`);
    }

    return {
      entryId: entry.id,
      titleHistory: entry.titleRevisions.map((revision) => ({
        id: revision.id,
        title: revision.title,
        status: revision.status,
        createdAt: revision.createdAt,
        reviewedAt: revision.reviewedAt,
      })),
      paragraphHistories: entry.paragraphBlocks.map((block) => ({
        blockId: block.id,
        latestApprovedVersionId: block.latestApprovedVersionId,
        versions: block.versions.map((version) => ({
          id: version.id,
          status: version.status,
          changeType: version.changeType,
          createdAt: version.createdAt,
          reviewedAt: version.reviewedAt,
        })),
      })),
    };
  }

  async getParagraphHistory(blockId: string) {
    const block = await this.prisma.paragraphBlock.findUnique({
      where: { id: blockId },
      include: {
        versions: {
          orderBy: { createdAt: 'desc' },
          include: {
            evidenceBindings: true,
          },
        },
      },
    });

    if (!block) {
      throw new NotFoundException(`Paragraph block ${blockId} not found`);
    }

    return {
      blockId: block.id,
      latestApprovedVersionId: block.latestApprovedVersionId,
      versions: block.versions.map((version) => ({
        id: version.id,
        status: version.status,
        changeType: version.changeType,
        content: version.content,
        createdAt: version.createdAt,
        reviewedAt: version.reviewedAt,
        evidenceSetIds: version.evidenceBindings.map((binding) => binding.evidenceSetId),
      })),
    };
  }

  async getEntryReview(entryId: string) {
    const entry = await this.prisma.entry.findUnique({
      where: { id: entryId },
      include: {
        latestApprovedTitleRevision: true,
        titleRevisions: {
          where: {
            status: RevisionStatus.PENDING_REVIEW,
          },
          orderBy: { createdAt: 'desc' },
        },
        paragraphBlocks: {
          where: { status: ParagraphBlockStatus.ACTIVE },
          orderBy: { orderIndex: 'asc' },
          include: {
            latestApprovedVersion: true,
            versions: {
              where: {
                status: RevisionStatus.PENDING_REVIEW,
              },
              orderBy: { createdAt: 'desc' },
              include: {
                evidenceBindings: true,
              },
            },
          },
        },
      },
    });

    if (!entry) {
      throw new NotFoundException(`Entry ${entryId} not found`);
    }

    const currentTitle = entry.latestApprovedTitleRevision?.title ?? 'Untitled Entry';

    return {
      entryId: entry.id,
      parentEntryId: entry.parentEntryId,
      entryType: entry.entryType,
      currentTitle,
      pendingTitleRevisions: entry.titleRevisions.map((revision) => ({
        id: revision.id,
        title: revision.title,
        status: revision.status,
        createdAt: revision.createdAt,
        reviewedAt: revision.reviewedAt,
      })),
      currentParagraphs: entry.paragraphBlocks.map((block) => ({
        blockId: block.id,
        currentVersionId: block.latestApprovedVersionId,
        orderIndex: block.orderIndex,
        content: block.latestApprovedVersion?.content ?? null,
      })),
      pendingParagraphVersions: entry.paragraphBlocks.flatMap((block) =>
        block.versions.map((version) => {
          const evidenceSetIds = version.evidenceBindings.map(
            (binding) => binding.evidenceSetId,
          );
          return {
            versionId: version.id,
            blockId: block.id,
            changeType: version.changeType,
            content: version.content,
            inheritedEvidenceSetIds: [],
            newEvidenceSetIds: evidenceSetIds,
            createdAt: version.createdAt,
          };
        }),
      ),
    };
  }
}
