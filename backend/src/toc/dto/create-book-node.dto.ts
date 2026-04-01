import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Length } from 'class-validator';

export class CreateBookNodeDto {
  @IsOptional()
  @IsUUID()
  parentEntryId?: string;

  @IsEnum(['folder', 'section', 'entry'])
  entryType!: 'folder' | 'section' | 'entry';

  @IsString()
  @Length(1, 255)
  title!: string;

  @IsOptional()
  @IsString()
  content?: string;

  @Type(() => Number)
  @IsInt()
  orderIndex!: number;
}
