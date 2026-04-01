import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EntryType, RevisionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookNodeDto } from './dto/create-book-node.dto';
import { UpdateBookNodeDto } from './dto/update-book-node.dto';

export type TocNode = {
  id: string;
  parentEntryId: string | null;
  entryType: EntryType;
  title: string;
  content: string | null;
  orderIndex: number;
  children: TocNode[];
};

@Injectable()
export class TocService {
  constructor(private readonly prisma: PrismaService) {}

  async getBookToc(bookId: string) {
    await this.assertBookExists(bookId);

    const nodes = await this.prisma.entry.findMany({
      where: { bookId },
      orderBy: [{ parentEntryId: 'asc' }, { orderIndex: 'asc' }, { createdAt: 'asc' }],
      include: {
        latestApprovedTitleRevision: true,
        titleRevisions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    return this.buildTree(nodes);
  }

  async createBookNode(
    bookId: string,
    createdById: string,
    dto: CreateBookNodeDto,
  ) {
    await this.assertBookExists(bookId);
    await this.validateEntryParent(bookId, dto.parentEntryId);

    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.entry.create({
        data: {
          bookId,
          parentEntryId: dto.parentEntryId ?? null,
          entryType: this.mapEntryType(dto.entryType),
          content: dto.content ?? null,
          orderIndex: dto.orderIndex,
          createdById,
        },
      });

      const titleRevision = await tx.entryTitleRevision.create({
        data: {
          entryId: entry.id,
          title: dto.title,
          status: RevisionStatus.APPROVED,
          createdById,
          reviewedById: createdById,
          reviewedAt: new Date(),
        },
      });

      return tx.entry.update({
        where: { id: entry.id },
        data: {
          latestApprovedTitleRevisionId: titleRevision.id,
        },
        include: {
          latestApprovedTitleRevision: true,
        },
      });
    });
  }

  async updateBookNode(id: string, updatedById: string, dto: UpdateBookNodeDto) {
    const node = await this.prisma.entry.findUnique({
      where: { id },
    });

    if (!node) {
      throw new NotFoundException(`Entry ${id} not found`);
    }

    await this.validateEntryParent(
      node.bookId,
      dto.parentEntryId === undefined ? node.parentEntryId : dto.parentEntryId,
      id,
    );

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.entry.update({
        where: { id },
        data: {
          parentEntryId:
            dto.parentEntryId === undefined ? undefined : dto.parentEntryId,
          entryType:
            dto.entryType === undefined
              ? undefined
              : this.mapEntryType(dto.entryType),
          content: dto.content === undefined ? undefined : dto.content,
          orderIndex: dto.orderIndex,
        },
      });

      if (dto.title && dto.title.trim().length > 0) {
        const titleRevision = await tx.entryTitleRevision.create({
          data: {
            entryId: id,
            title: dto.title,
            status: RevisionStatus.APPROVED,
            createdById: updatedById,
            reviewedById: updatedById,
            reviewedAt: new Date(),
          },
        });

        await tx.entry.update({
          where: { id },
          data: {
            latestApprovedTitleRevisionId: titleRevision.id,
          },
        });
      }

      return updated;
    });
  }

  async deleteBookNode(id: string) {
    const node = await this.prisma.entry.findUnique({
      where: { id },
      include: {
        childEntries: {
          select: { id: true },
          take: 1,
        },
        paragraphBlocks: {
          select: { id: true },
          take: 1,
        },
      },
    });

    if (!node) {
      throw new NotFoundException(`Entry ${id} not found`);
    }

    if (node.childEntries.length) {
      throw new BadRequestException('entry has child entries and cannot be deleted');
    }

    if (node.paragraphBlocks.length) {
      throw new BadRequestException('entry has paragraph blocks and cannot be deleted');
    }

    return this.prisma.entry.delete({
      where: { id },
    });
  }

  private async assertBookExists(bookId: string) {
    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true },
    });

    if (!book) {
      throw new NotFoundException(`Book ${bookId} not found`);
    }
  }

  private async validateEntryParent(
    bookId: string,
    parentEntryId: string | null | undefined,
    currentEntryId?: string,
  ) {
    if (parentEntryId) {
      const parent = await this.prisma.entry.findUnique({
        where: { id: parentEntryId },
      });

      if (!parent || parent.bookId !== bookId) {
        throw new BadRequestException('parentEntryId is invalid for this book');
      }

      if (currentEntryId && parent.id === currentEntryId) {
        throw new BadRequestException('entry cannot be its own parent');
      }

      if (currentEntryId) {
        let cursorParentId = parent.parentEntryId;

        while (cursorParentId) {
          if (cursorParentId === currentEntryId) {
            throw new BadRequestException(
              'entry cannot be moved under one of its descendants',
            );
          }

          const cursor = await this.prisma.entry.findUnique({
            where: { id: cursorParentId },
            select: { parentEntryId: true },
          });

          cursorParentId = cursor?.parentEntryId ?? null;
        }
      }
    }
  }

  private mapEntryType(
    value: EntryType | 'folder' | 'section' | 'entry',
  ) {
    if (Object.values(EntryType).includes(value as EntryType)) {
      return value as EntryType;
    }

    switch (value) {
      case 'folder':
        return EntryType.FOLDER;
      case 'section':
        return EntryType.SECTION;
      default:
        return EntryType.ENTRY;
    }
  }

  private buildTree(
    nodes: Array<{
      id: string;
      parentEntryId: string | null;
      entryType: EntryType;
      content: string | null;
      orderIndex: number;
      latestApprovedTitleRevision: { title: string } | null;
      titleRevisions: Array<{ title: string }>;
    }>,
  ) {
    const map = new Map<string, TocNode>();
    const roots: TocNode[] = [];

    for (const node of nodes) {
      map.set(node.id, {
        id: node.id,
        parentEntryId: node.parentEntryId,
        entryType: node.entryType,
        title:
          node.latestApprovedTitleRevision?.title ??
          node.titleRevisions[0]?.title ??
          'Untitled Entry',
        content: node.content,
        orderIndex: node.orderIndex,
        children: [],
      });
    }

    for (const node of nodes) {
      const current = map.get(node.id)!;
      if (node.parentEntryId) {
        const parent = map.get(node.parentEntryId);
        if (parent) {
          parent.children.push(current);
          continue;
        }
      }

      roots.push(current);
    }

    const sortNodes = (items: TocNode[]) => {
      items.sort((a, b) => a.orderIndex - b.orderIndex);
      for (const item of items) {
        sortNodes(item.children);
      }
    };

    sortNodes(roots);
    return roots;
  }
}
