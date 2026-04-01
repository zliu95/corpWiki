import { Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  ReviewDecision,
  ReviewTargetType,
  ReviewTaskStatus,
  RevisionStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ListReviewTasksDto } from './dto/list-review-tasks.dto';

@Injectable()
export class ReviewService {
  constructor(private readonly prisma: PrismaService) {}

  async listReviewTasks(query: ListReviewTasksDto) {
    const skip = (query.page - 1) * query.pageSize;
    const where: Prisma.ReviewTaskWhereInput = {
      bookId: query.bookId,
      status: query.status
        ? this.mapReviewTaskStatus(query.status)
        : undefined,
      targetType: query.targetType
        ? this.mapTargetType(query.targetType)
        : undefined,
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.reviewTask.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
      }),
      this.prisma.reviewTask.count({ where }),
    ]);

    const entryTitleRevisionIds = items
      .filter((item) => item.targetType === ReviewTargetType.ENTRY_TITLE_REVISION)
      .map((item) => item.targetId);
    const paragraphVersionIds = items
      .filter((item) => item.targetType === ReviewTargetType.PARAGRAPH_VERSION)
      .map((item) => item.targetId);
    const trustedDocumentIds = items
      .filter((item) => item.targetType === ReviewTargetType.TRUSTED_DOCUMENT)
      .map((item) => item.targetId);

    const [titleRevisions, paragraphVersions, trustedDocuments] = await Promise.all([
      entryTitleRevisionIds.length
        ? this.prisma.entryTitleRevision.findMany({
            where: { id: { in: entryTitleRevisionIds } },
            select: {
              id: true,
              title: true,
              entryId: true,
            },
          })
        : [],
      paragraphVersionIds.length
        ? this.prisma.paragraphVersion.findMany({
            where: { id: { in: paragraphVersionIds } },
            select: {
              id: true,
              paragraphBlock: {
                select: {
                  entryId: true,
                },
              },
            },
          })
        : [],
      trustedDocumentIds.length
        ? this.prisma.trustedDocument.findMany({
            where: { id: { in: trustedDocumentIds } },
            select: {
              id: true,
              title: true,
            },
          })
        : [],
    ]);

    const titleRevisionMap = new Map(
      titleRevisions.map((revision) => [revision.id, revision]),
    );
    const paragraphVersionMap = new Map(
      paragraphVersions.map((version) => [version.id, version]),
    );
    const trustedDocumentMap = new Map(
      trustedDocuments.map((document) => [document.id, document]),
    );

    return {
      items: items.map((item) => {
        const titleRevision = titleRevisionMap.get(item.targetId);
        const paragraphVersion = paragraphVersionMap.get(item.targetId);
        const trustedDocument = trustedDocumentMap.get(item.targetId);

        return {
          ...item,
          relatedEntryId:
            titleRevision?.entryId ?? paragraphVersion?.paragraphBlock.entryId ?? null,
          targetLabel: titleRevision?.title ?? trustedDocument?.title ?? null,
        };
      }),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async approveEntryTitleRevision(id: string, reviewerId: string, comment?: string) {
    const revision = await this.prisma.entryTitleRevision.findUnique({
      where: { id },
      include: {
        entry: true,
      },
    });

    if (!revision) {
      throw new NotFoundException(`Entry title revision ${id} not found`);
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.entryTitleRevision.updateMany({
        where: {
          entryId: revision.entryId,
          status: RevisionStatus.APPROVED,
        },
        data: {
          status: RevisionStatus.ARCHIVED,
          archivedAt: new Date(),
        },
      });

      const approvedRevision = await tx.entryTitleRevision.update({
        where: { id },
        data: {
          status: RevisionStatus.APPROVED,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
          reviewComment: comment,
        },
      });

      await tx.entry.update({
        where: { id: revision.entryId },
        data: {
          latestApprovedTitleRevisionId: approvedRevision.id,
        },
      });

      await this.markReviewTask(
        tx,
        ReviewTargetType.ENTRY_TITLE_REVISION,
        id,
        ReviewTaskStatus.APPROVED,
        ReviewDecision.APPROVE,
        reviewerId,
        comment,
      );

      await tx.auditLog.create({
        data: {
          actorId: reviewerId,
          action: 'entry_title_revision.approve',
          targetType: 'entry_title_revision',
          targetId: id,
          payload: { comment: comment ?? null },
        },
      });

      return approvedRevision;
    });
  }

  async rejectEntryTitleRevision(id: string, reviewerId: string, comment?: string) {
    const revision = await this.prisma.entryTitleRevision.findUnique({
      where: { id },
    });

    if (!revision) {
      throw new NotFoundException(`Entry title revision ${id} not found`);
    }

    return this.prisma.$transaction(async (tx) => {
      const rejectedRevision = await tx.entryTitleRevision.update({
        where: { id },
        data: {
          status: RevisionStatus.REJECTED,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
          reviewComment: comment,
        },
      });

      await this.markReviewTask(
        tx,
        ReviewTargetType.ENTRY_TITLE_REVISION,
        id,
        ReviewTaskStatus.REJECTED,
        ReviewDecision.REJECT,
        reviewerId,
        comment,
      );

      await tx.auditLog.create({
        data: {
          actorId: reviewerId,
          action: 'entry_title_revision.reject',
          targetType: 'entry_title_revision',
          targetId: id,
          payload: { comment: comment ?? null },
        },
      });

      return rejectedRevision;
    });
  }

  async approveParagraphVersion(id: string, reviewerId: string, comment?: string) {
    const version = await this.prisma.paragraphVersion.findUnique({
      where: { id },
    });

    if (!version) {
      throw new NotFoundException(`Paragraph version ${id} not found`);
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.paragraphVersion.updateMany({
        where: {
          paragraphBlockId: version.paragraphBlockId,
          status: RevisionStatus.APPROVED,
        },
        data: {
          status: RevisionStatus.ARCHIVED,
          archivedAt: new Date(),
        },
      });

      const approvedVersion = await tx.paragraphVersion.update({
        where: { id },
        data: {
          status: RevisionStatus.APPROVED,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
          reviewComment: comment,
        },
      });

      await tx.paragraphBlock.update({
        where: { id: version.paragraphBlockId },
        data: {
          latestApprovedVersionId: approvedVersion.id,
        },
      });

      await this.markReviewTask(
        tx,
        ReviewTargetType.PARAGRAPH_VERSION,
        id,
        ReviewTaskStatus.APPROVED,
        ReviewDecision.APPROVE,
        reviewerId,
        comment,
      );

      await tx.auditLog.create({
        data: {
          actorId: reviewerId,
          action: 'paragraph_version.approve',
          targetType: 'paragraph_version',
          targetId: id,
          payload: { comment: comment ?? null },
        },
      });

      return approvedVersion;
    });
  }

  async rejectParagraphVersion(id: string, reviewerId: string, comment?: string) {
    const version = await this.prisma.paragraphVersion.findUnique({
      where: { id },
    });

    if (!version) {
      throw new NotFoundException(`Paragraph version ${id} not found`);
    }

    return this.prisma.$transaction(async (tx) => {
      const rejectedVersion = await tx.paragraphVersion.update({
        where: { id },
        data: {
          status: RevisionStatus.REJECTED,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
          reviewComment: comment,
        },
      });

      await this.markReviewTask(
        tx,
        ReviewTargetType.PARAGRAPH_VERSION,
        id,
        ReviewTaskStatus.REJECTED,
        ReviewDecision.REJECT,
        reviewerId,
        comment,
      );

      await tx.auditLog.create({
        data: {
          actorId: reviewerId,
          action: 'paragraph_version.reject',
          targetType: 'paragraph_version',
          targetId: id,
          payload: { comment: comment ?? null },
        },
      });

      return rejectedVersion;
    });
  }

  private async markReviewTask(
    tx: Prisma.TransactionClient,
    targetType: ReviewTargetType,
    targetId: string,
    status: ReviewTaskStatus,
    decision: ReviewDecision,
    reviewerId: string,
    comment?: string,
  ) {
    await tx.reviewTask.updateMany({
      where: {
        targetType,
        targetId,
        status: ReviewTaskStatus.PENDING,
      },
      data: {
        status,
        decision,
        reviewerId,
        comment,
        reviewedAt: new Date(),
      },
    });
  }

  private mapReviewTaskStatus(value: 'pending' | 'approved' | 'rejected') {
    switch (value) {
      case 'approved':
        return ReviewTaskStatus.APPROVED;
      case 'rejected':
        return ReviewTaskStatus.REJECTED;
      default:
        return ReviewTaskStatus.PENDING;
    }
  }

  private mapTargetType(
    value: 'entry_title_revision' | 'paragraph_version' | 'trusted_document',
  ) {
    switch (value) {
      case 'entry_title_revision':
        return ReviewTargetType.ENTRY_TITLE_REVISION;
      case 'paragraph_version':
        return ReviewTargetType.PARAGRAPH_VERSION;
      default:
        return ReviewTargetType.TRUSTED_DOCUMENT;
    }
  }
}
