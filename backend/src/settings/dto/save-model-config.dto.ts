import { IsIn, IsOptional, IsString } from 'class-validator';

export class SaveModelConfigDto {
  @IsIn(['document', 'image', 'audio'])
  modelType!: 'document' | 'image' | 'audio';

  @IsIn(['openai', 'gemini', 'deepseek', 'doubao'])
  provider!: 'openai' | 'gemini' | 'deepseek' | 'doubao';

  @IsString()
  label!: string;

  @IsString()
  baseUrl!: string;

  @IsString()
  model!: string;

  @IsOptional()
  @IsString()
  apiKey?: string;
}
