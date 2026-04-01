import { IsBoolean, IsOptional, IsString, Length, MaxLength } from 'class-validator';

export class CreateBookDto {
  @IsString()
  @Length(1, 255)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsBoolean()
  publishToReader?: boolean;

  @IsOptional()
  @IsBoolean()
  publishAsKnowledgeBase?: boolean;
}
