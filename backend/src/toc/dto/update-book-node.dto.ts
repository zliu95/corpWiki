import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Length } from 'class-validator';

export class UpdateBookNodeDto {
  @IsOptional()
  @IsUUID()
  parentEntryId?: string | null;

  @IsOptional()
  @IsEnum(['folder', 'section', 'entry'])
  entryType?: 'folder' | 'section' | 'entry';

  @IsOptional()
  @IsString()
  @Length(1, 255)
  title?: string;

  @IsOptional()
  @IsString()
  content?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  orderIndex?: number;
}
