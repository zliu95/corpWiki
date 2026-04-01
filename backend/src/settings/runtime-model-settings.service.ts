import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_MODEL_PROFILES,
  DEFAULT_SELECTED_PROVIDERS,
  MODEL_PROFILES_KEY,
  SELECTED_PROVIDERS_KEY,
  type ModelProfiles,
  type ModelType,
  type ProviderConfig,
  type SelectedProviders,
} from './settings.constants';

@Injectable()
export class RuntimeModelSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getActiveModelConfig(modelType: ModelType): Promise<ProviderConfig> {
    const [profiles, selected] = await Promise.all([
      this.getSetting<ModelProfiles>(MODEL_PROFILES_KEY, DEFAULT_MODEL_PROFILES),
      this.getSetting<SelectedProviders>(SELECTED_PROVIDERS_KEY, DEFAULT_SELECTED_PROVIDERS),
    ]);

    const selectedProvider = selected[modelType];
    const config =
      profiles[modelType].find((item) => item.provider === selectedProvider) ??
      profiles[modelType][0];

    return config;
  }

  private async getSetting<T>(key: string, fallback: T): Promise<T> {
    const record = await this.prisma.appSetting.findUnique({
      where: { key },
    });

    if (!record) {
      return fallback;
    }

    return record.value as T;
  }
}
