import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { CreateAccessTokenDto } from './dto/create-access-token.dto';
import { CreateTrustedSourceDto } from './dto/create-trusted-source.dto';
import { SaveModelConfigDto } from './dto/save-model-config.dto';
import { SelectActiveModelDto } from './dto/select-active-model.dto';
import { TestModelConnectionDto } from './dto/test-model-connection.dto';
import { UpdateAccessTokenDto } from './dto/update-access-token.dto';
import { UpdateRoleRowsDto } from './dto/update-role-rows.dto';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  getDashboardSettings() {
    return this.settingsService.getDashboardSettings();
  }

  @Post('trusted-sources')
  addTrustedSource(@Body() dto: CreateTrustedSourceDto) {
    return this.settingsService.addTrustedSource(dto);
  }

  @Delete('trusted-sources/:id')
  removeTrustedSource(@Param('id') id: string) {
    return this.settingsService.removeTrustedSource(id);
  }

  @Put('role-rows')
  updateRoleRows(@Body() dto: UpdateRoleRowsDto) {
    return this.settingsService.updateRoleRows(dto);
  }

  @Post('access-tokens')
  createAccessToken(@Body() dto: CreateAccessTokenDto) {
    return this.settingsService.createAccessToken(dto);
  }

  @Put('access-tokens/:id')
  updateAccessToken(@Param('id') id: string, @Body() dto: UpdateAccessTokenDto) {
    return this.settingsService.updateAccessToken(id, dto);
  }

  @Delete('access-tokens/:id')
  revokeAccessToken(@Param('id') id: string) {
    return this.settingsService.revokeAccessToken(id);
  }

  @Put('model-configs')
  saveModelConfig(@Body() dto: SaveModelConfigDto) {
    return this.settingsService.saveModelConfig(dto);
  }

  @Post('model-configs/select')
  selectActiveModel(@Body() dto: SelectActiveModelDto) {
    return this.settingsService.selectActiveModel(dto);
  }

  @Post('model-connections/test')
  testModelConnection(@Body() dto: TestModelConnectionDto) {
    return this.settingsService.testModelConnection(dto);
  }
}
