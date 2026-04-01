import { Type } from 'class-transformer';
import { IsArray, IsInt, IsString, ValidateNested } from 'class-validator';

class RoleRowDto {
  @IsString()
  role!: string;

  @IsInt()
  users!: number;

  @IsString()
  permissions!: string;
}

export class UpdateRoleRowsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RoleRowDto)
  items!: RoleRowDto[];
}
