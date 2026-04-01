import { IsOptional, IsString } from 'class-validator';

export class CreateSourceAssetDto {
  @IsOptional()
  @IsString()
  originUri?: string;
}

