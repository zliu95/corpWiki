import { IsIn } from 'class-validator';

export class SelectActiveModelDto {
  @IsIn(['document', 'image', 'audio'])
  modelType!: 'document' | 'image' | 'audio';

  @IsIn(['openai', 'gemini', 'deepseek', 'doubao'])
  provider!: 'openai' | 'gemini' | 'deepseek' | 'doubao';
}
