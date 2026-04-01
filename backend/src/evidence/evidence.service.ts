import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class EvidenceService {
  constructor(private readonly prisma: PrismaService) {}

  async getEvidenceSet(id: string) {
    const evidenceSet = await this.prisma.evidenceSet.findUnique({
      where: { id },
      include: {
        fragments: {
          orderBy: { orderIndex: 'asc' },
          include: {
            trustedDocumentFragment: {
              include: {
                trustedDocument: true,
              },
            },
          },
        },
      },
    });

    if (!evidenceSet) {
      throw new NotFoundException(`Evidence set ${id} not found`);
    }

    return {
      id: evidenceSet.id,
      name: evidenceSet.name,
      explanation: evidenceSet.explanation,
      confidence: evidenceSet.confidence,
        fragments: evidenceSet.fragments.map((link) => ({
          fragmentId: link.trustedDocumentFragment.id,
          trustedDocumentId: link.trustedDocumentFragment.trustedDocumentId,
          trustedDocumentTitle: link.trustedDocumentFragment.trustedDocument.title,
          content: link.trustedDocumentFragment.content,
          locator: link.trustedDocumentFragment.locator,
          locatorRef: link.trustedDocumentFragment.locatorRef,
          headingPath: link.trustedDocumentFragment.headingPath,
          artifactRefs: link.trustedDocumentFragment.artifactRefs,
        })),
      };
  }

  async getParagraphVersionEvidence(paragraphVersionId: string) {
    const paragraphVersion = await this.prisma.paragraphVersion.findUnique({
      where: { id: paragraphVersionId },
      include: {
        evidenceBindings: {
          include: {
            evidenceSet: {
              include: {
                fragments: {
                  orderBy: { orderIndex: 'asc' },
                  include: {
                    trustedDocumentFragment: {
                      include: {
                        trustedDocument: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!paragraphVersion) {
      throw new NotFoundException(
        `Paragraph version ${paragraphVersionId} not found`,
      );
    }

    const rewriteJobPayload =
      paragraphVersion.sourceRewriteJobId
        ? await this.prisma.rewriteJob.findUnique({
            where: { id: paragraphVersion.sourceRewriteJobId },
            select: { payload: true },
          })
        : null;

    return {
      paragraphVersionId: paragraphVersion.id,
      evidenceSets: await Promise.all(
        paragraphVersion.evidenceBindings.map(async (binding) => {
          const fragments = binding.evidenceSet.fragments.map((link) =>
            this.serializeFragment(link.trustedDocumentFragment),
          );

          const recoveredFragments = fragments.length
            ? fragments
            : await this.recoverEvidenceFragments({
                paragraphVersionId: paragraphVersion.id,
                paragraphContent: paragraphVersion.content,
                evidenceExplanation: binding.evidenceSet.explanation,
                rewritePayload: rewriteJobPayload?.payload ?? null,
              });

          return {
            id: binding.evidenceSet.id,
            bindingType: binding.bindingType,
            name: binding.evidenceSet.name,
            explanation: binding.evidenceSet.explanation,
            confidence: binding.evidenceSet.confidence,
            fragments: recoveredFragments,
          };
        }),
      ),
    };
  }

  async getTrustedDocumentFragment(id: string) {
    const fragment = await this.prisma.trustedDocumentFragment.findUnique({
      where: { id },
      include: {
        trustedDocument: true,
      },
    });

    if (!fragment) {
      throw new NotFoundException(`Trusted document fragment ${id} not found`);
    }

    return {
      id: fragment.id,
      trustedDocumentId: fragment.trustedDocumentId,
      trustedDocumentTitle: fragment.trustedDocument.title,
      fragmentType: fragment.fragmentType,
      content: fragment.content,
      summary: fragment.summary,
      locator: fragment.locator,
      locatorRef: fragment.locatorRef,
      headingPath: fragment.headingPath,
      artifactRefs: fragment.artifactRefs,
      tokenCount: fragment.tokenCount,
      createdAt: fragment.createdAt,
      updatedAt: fragment.updatedAt,
    };
  }

  private serializeFragment(fragment: {
    id: string;
    trustedDocumentId: string;
    content: string;
    locator: unknown;
    locatorRef: string | null;
    headingPath: unknown;
    artifactRefs: unknown;
    trustedDocument: { title: string };
  }) {
    return {
      fragmentId: fragment.id,
      trustedDocumentId: fragment.trustedDocumentId,
      trustedDocumentTitle: fragment.trustedDocument.title,
      content: fragment.content,
      locator: fragment.locator as Record<string, unknown>,
      locatorRef: fragment.locatorRef,
      headingPath: fragment.headingPath,
      artifactRefs: fragment.artifactRefs,
    };
  }

  private async recoverEvidenceFragments(input: {
    paragraphVersionId: string;
    paragraphContent: string;
    evidenceExplanation: string | null;
    rewritePayload: unknown;
  }) {
    const planSource = this.findRewriteDraftForParagraphVersion(
      input.rewritePayload,
      input.paragraphVersionId,
    );

    const candidateFragmentIds = [...new Set(planSource?.fragmentIds ?? [])].filter(Boolean);
    if (candidateFragmentIds.length > 0) {
      const exactFragments = await this.prisma.trustedDocumentFragment.findMany({
        where: { id: { in: candidateFragmentIds } },
        include: { trustedDocument: true },
      });

      if (exactFragments.length > 0) {
        return exactFragments.map((fragment) => this.serializeFragment(fragment));
      }
    }

    const trustedDocumentId = planSource?.trustedDocumentId ?? null;
    if (!trustedDocumentId) {
      return [];
    }

    const currentFragments = await this.prisma.trustedDocumentFragment.findMany({
      where: { trustedDocumentId },
      include: { trustedDocument: true },
      orderBy: [{ sequenceIndex: 'asc' }, { createdAt: 'asc' }],
      take: 80,
    });

    if (!currentFragments.length) {
      return [];
    }

    const queryTerms = this.tokenize(
      [input.paragraphContent, input.evidenceExplanation ?? ''].join('\n'),
    );
    const scored = currentFragments
      .map((fragment) => ({
        fragment,
        score: this.scoreFragment(fragment.content, queryTerms),
      }))
      .sort((left, right) => right.score - left.score)
      .slice(0, 3)
      .filter((item) => item.score > 0);

    return scored.map((item) => this.serializeFragment(item.fragment));
  }

  private findRewriteDraftForParagraphVersion(
    payload: unknown,
    paragraphVersionId: string,
  ): {
    trustedDocumentId: string | null;
    fragmentIds: string[];
  } | null {
    const data = (payload ?? {}) as {
      newEntryDrafts?: Array<{
        trustedDocumentId?: string | null;
        paragraphVersionIds?: string[] | null;
        fragmentIds?: string[] | null;
      }>;
    };

    for (const draft of data.newEntryDrafts ?? []) {
      if ((draft.paragraphVersionIds ?? []).includes(paragraphVersionId)) {
        return {
          trustedDocumentId: draft.trustedDocumentId ?? null,
          fragmentIds: (draft.fragmentIds ?? []).filter(Boolean),
        };
      }
    }

    return null;
  }

  private tokenize(text: string) {
    return text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
      .split(/\s+/)
      .map((item) => item.trim())
      .filter((item) => item.length >= 2);
  }

  private scoreFragment(content: string, terms: string[]) {
    if (!terms.length) {
      return 0;
    }

    const normalized = content.toLowerCase();
    let score = 0;
    for (const term of terms) {
      if (normalized.includes(term)) {
        score += term.length >= 4 ? 3 : 1;
      }
    }
    return score;
  }
}
