import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class ListReviewTasksDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  bookId?: string;

  @IsOptional()
  @IsEnum(['pending', 'approved', 'rejected'])
  status?: 'pending' | 'approved' | 'rejected';

  @IsOptional()
  @IsEnum(['entry_title_revision', 'paragraph_version', 'trusted_document'])
  targetType?: 'entry_title_revision' | 'paragraph_version' | 'trusted_document';
}

