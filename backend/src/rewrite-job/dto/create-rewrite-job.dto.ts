import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';

export const REWRITE_CONTENT_MODES = [
  'knowledge_compile',
  'source_preserving',
] as const;

export const REWRITE_STRUCTURE_MODES = [
  'ai_planned',
  'source_headings',
  'single_entry',
] as const;

export type RewriteContentMode = (typeof REWRITE_CONTENT_MODES)[number];
export type RewriteStructureMode = (typeof REWRITE_STRUCTURE_MODES)[number];

export class CreateRewriteJobDto {
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  trustedDocumentIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  entryIds?: string[];

  @IsOptional()
  @IsBoolean()
  includeNewEntries = true;

  @IsOptional()
  @IsIn(REWRITE_CONTENT_MODES)
  contentMode?: RewriteContentMode = 'knowledge_compile';

  @IsOptional()
  @IsIn(REWRITE_STRUCTURE_MODES)
  structureMode?: RewriteStructureMode = 'ai_planned';
}
