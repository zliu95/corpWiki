import { IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { IsInt, IsUUID } from 'class-validator';

export class AskQuestionDto {
  @IsString()
  @Length(1, 5000)
  question!: string;

  @IsOptional()
  @IsUUID()
  bookId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  limit = 5;
}

