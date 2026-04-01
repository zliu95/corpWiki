import { IsIn, IsOptional, IsString } from 'class-validator';

export class TestModelConnectionDto {
  @IsIn(['document', 'image', 'audio'])
  modelType!: 'document' | 'image' | 'audio';

  @IsIn(['openai', 'gemini', 'deepseek', 'doubao'])
  provider!: 'openai' | 'gemini' | 'deepseek' | 'doubao';

  @IsOptional()
  @IsString()
  baseUrl?: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsString()
  model?: string;
}
