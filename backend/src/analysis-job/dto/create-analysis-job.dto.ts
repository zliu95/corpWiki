import { ArrayUnique, IsArray, IsOptional, IsUUID } from 'class-validator';

export class CreateAnalysisJobDto {
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  trustedDocumentIds?: string[];
}

