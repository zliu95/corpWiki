import { IsString, IsUrl } from 'class-validator';

export class CreateTrustedSourceDto {
  @IsString()
  name!: string;

  @IsUrl({
    require_tld: false,
  })
  url!: string;
}
