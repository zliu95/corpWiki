import { IsOptional, IsString, Length } from 'class-validator';

export class CreateTrustedDocumentDto {
  @IsString()
  @Length(1, 255)
  title!: string;

  @IsOptional()
  @IsString()
  documentType?: string;
}

