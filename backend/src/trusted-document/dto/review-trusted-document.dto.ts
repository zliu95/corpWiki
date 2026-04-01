import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ReviewTrustedDocumentDto {
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  comment?: string;
}

