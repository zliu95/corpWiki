import { Injectable } from '@nestjs/common';
import { EntryStatus, ParagraphBlockStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SearchService } from '../search/search.service';
import { AskQuestionDto } from './dto/ask-question.dto';

type ApprovedParagraphResult = {
  entryId: string;
  entryTitle: string;
  paragraphBlockId: string;
  paragraphVersionId: string;
  orderIndex: number;
  content: string;
  evidenceSetIds: string[];
  score: number;
};

@Injectable()
export class QaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly searchService: SearchService,
  ) {}

  async answerQuestion(dto: AskQuestionDto) {
    const approvedParagraphs = await this.searchApprovedParagraphs(dto);
    const supportingFragments = dto.question.trim()
      ? await this.searchService.searchFragments({
          query: dto.question,
          bookId: dto.bookId,
          limit: Math.min(dto.limit, 5),
        })
      : { query: dto.question, items: [] };

    if (!approvedParagraphs.length) {
      return {
        question: dto.question,
        answer:
          'No approved knowledge content matched this question in the current scope.',
        items: [],
        supportingFragments: supportingFragments.items,
      };
    }

    const answer = this.composeAnswer(approvedParagraphs.slice(0, 3));

    return {
      question: dto.question,
      answer,
      items: approvedParagraphs.map((item) => ({
        entryId: item.entryId,
        entryTitle: item.entryTitle,
        paragraphBlockId: item.paragraphBlockId,
        paragraphVersionId: item.paragraphVersionId,
        orderIndex: item.orderIndex,
        content: item.content,
        evidenceSetIds: item.evidenceSetIds,
        score: item.score,
      })),
      supportingFragments: supportingFragments.items,
    };
  }

  private async searchApprovedParagraphs(dto: AskQuestionDto) {
    const normalizedQuestion = dto.question.trim();
    const terms = this.tokenize(normalizedQuestion);

    const blocks = await this.prisma.paragraphBlock.findMany({
      where: {
        status: ParagraphBlockStatus.ACTIVE,
        entry: {
          bookId: dto.bookId,
          status: EntryStatus.ACTIVE,
        },
        latestApprovedVersion: {
          isNot: null,
        },
      },
      include: {
        entry: {
          include: {
            latestApprovedTitleRevision: true,
          },
        },
        latestApprovedVersion: {
          include: {
            evidenceBindings: true,
          },
        },
      },
      take: 200,
    });

    const scored: ApprovedParagraphResult[] = blocks
      .map((block) => {
        const version = block.latestApprovedVersion;
        if (!version) {
          return null;
        }

        const title = block.entry.latestApprovedTitleRevision?.title ?? 'Untitled Entry';
        const score = this.scoreMatch(
          normalizedQuestion,
          terms,
          title,
          version.content,
        );

        if (score <= 0) {
          return null;
        }

        return {
          entryId: block.entryId,
          entryTitle: title,
          paragraphBlockId: block.id,
          paragraphVersionId: version.id,
          orderIndex: block.orderIndex,
          content: version.content,
          evidenceSetIds: version.evidenceBindings.map((binding) => binding.evidenceSetId),
          score,
        };
      })
      .filter((item): item is ApprovedParagraphResult => Boolean(item))
      .sort((left, right) => right.score - left.score || left.orderIndex - right.orderIndex)
      .slice(0, dto.limit);

    return scored;
  }

  private composeAnswer(items: ApprovedParagraphResult[]) {
    return items
      .map((item, index) => `${index + 1}. ${item.entryTitle}: ${item.content}`)
      .join('\n\n');
  }

  private tokenize(question: string) {
    return Array.from(
      new Set(
        question
          .toLowerCase()
          .split(/[\s,.;:!?()[\]{}"']+/)
          .map((part) => part.trim())
          .filter((part) => part.length >= 2),
      ),
    );
  }

  private scoreMatch(
    question: string,
    terms: string[],
    title: string,
    content: string,
  ) {
    const normalizedTitle = title.toLowerCase();
    const normalizedContent = content.toLowerCase();
    let score = 0;

    if (normalizedTitle.includes(question.toLowerCase())) {
      score += 10;
    }

    if (normalizedContent.includes(question.toLowerCase())) {
      score += 8;
    }

    for (const term of terms) {
      if (normalizedTitle.includes(term)) {
        score += 3;
      }

      if (normalizedContent.includes(term)) {
        score += 2;
      }
    }

    return score;
  }
}

