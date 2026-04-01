import { Controller, Get, Param } from '@nestjs/common';
import { EvidenceService } from './evidence.service';

@Controller()
export class EvidenceController {
  constructor(private readonly evidenceService: EvidenceService) {}

  @Get('paragraph-versions/:id/evidence')
  getParagraphVersionEvidence(@Param('id') id: string) {
    return this.evidenceService.getParagraphVersionEvidence(id);
  }

  @Get('evidence-sets/:id')
  getEvidenceSet(@Param('id') id: string) {
    return this.evidenceService.getEvidenceSet(id);
  }

  @Get('trusted-document-fragments/:id')
  getTrustedDocumentFragment(@Param('id') id: string) {
    return this.evidenceService.getTrustedDocumentFragment(id);
  }
}

