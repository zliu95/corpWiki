import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAccessTokenDto } from './dto/create-access-token.dto';
import { CreateTrustedSourceDto } from './dto/create-trusted-source.dto';
import { SaveModelConfigDto } from './dto/save-model-config.dto';
import { SelectActiveModelDto } from './dto/select-active-model.dto';
import { TestModelConnectionDto } from './dto/test-model-connection.dto';
import { UpdateAccessTokenDto } from './dto/update-access-token.dto';
import { UpdateRoleRowsDto } from './dto/update-role-rows.dto';
import {
  ACCESS_TOKENS_KEY,
  DEFAULT_ACCESS_TOKENS,
  DEFAULT_MODEL_PROFILES,
  DEFAULT_ROLE_ROWS,
  DEFAULT_SELECTED_PROVIDERS,
  DEFAULT_TRUSTED_SOURCES,
  MODEL_PROFILES_KEY,
  ROLE_ROWS_KEY,
  SELECTED_PROVIDERS_KEY,
  TRUSTED_SOURCES_KEY,
  type AccessTokenRecord,
  type ModelProfiles,
  type ProviderName,
  type RoleRow,
  type TrustedSourceRecord,
} from './settings.constants';

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboardSettings() {
    const [trustedSources, rawModelProfiles, rawSelectedProviders, roleRows, accessTokens] = await Promise.all([
      this.getSetting(TRUSTED_SOURCES_KEY, DEFAULT_TRUSTED_SOURCES),
      this.getSetting(MODEL_PROFILES_KEY, DEFAULT_MODEL_PROFILES),
      this.getSetting(SELECTED_PROVIDERS_KEY, DEFAULT_SELECTED_PROVIDERS),
      this.getSetting<RoleRow[]>(ROLE_ROWS_KEY, DEFAULT_ROLE_ROWS),
      this.getSetting<AccessTokenRecord[]>(ACCESS_TOKENS_KEY, DEFAULT_ACCESS_TOKENS),
    ]);

    const modelProfiles = this.mergeModelProfiles(rawModelProfiles);
    const selectedProviders = this.mergeSelectedProviders(rawSelectedProviders);

    return {
      trustedSources,
      modelProfiles,
      selectedProviders,
      roleRows,
      accessTokens: accessTokens.map((item) => this.toAccessTokenView(item)),
    };
  }

  async updateRoleRows(input: UpdateRoleRowsDto) {
    await this.saveSetting(ROLE_ROWS_KEY, input.items);
    return input.items;
  }

  async createAccessToken(input: CreateAccessTokenDto) {
    const current = await this.getSetting<AccessTokenRecord[]>(ACCESS_TOKENS_KEY, DEFAULT_ACCESS_TOKENS);
    const rawToken = `kb_${randomUUID().replace(/-/g, '')}`;
    const scopes = this.normalizeStringList(
      input.scopes && input.scopes.length > 0
        ? input.scopes
        : ['knowledge_bases:read', 'mcp:read'],
    );
    const record: AccessTokenRecord = {
      id: `token-${randomUUID()}`,
      name: input.name.trim(),
      tokenHash: this.hashToken(rawToken),
      tokenPreview: this.maskToken(rawToken),
      scopes,
      allowedBookIds: this.normalizeStringList(input.allowedBookIds ?? []),
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    };

    const next = [record, ...current];
    await this.saveSetting(ACCESS_TOKENS_KEY, next);

    return {
      items: next.map((item) => this.toAccessTokenView(item)),
      createdToken: rawToken,
      createdRecord: this.toAccessTokenView(record),
    };
  }

  async updateAccessToken(id: string, input: UpdateAccessTokenDto) {
    const current = await this.getSetting<AccessTokenRecord[]>(ACCESS_TOKENS_KEY, DEFAULT_ACCESS_TOKENS);
    const next = current.map((item) =>
      item.id === id
        ? {
            ...item,
            ...(input.name !== undefined ? { name: input.name.trim() } : {}),
            ...(input.scopes !== undefined
              ? { scopes: this.normalizeStringList(input.scopes) }
              : {}),
            ...(input.allowedBookIds !== undefined
              ? { allowedBookIds: this.normalizeStringList(input.allowedBookIds) }
              : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
          }
        : item,
    );
    await this.saveSetting(ACCESS_TOKENS_KEY, next);
    return next.map((item) => this.toAccessTokenView(item));
  }

  async revokeAccessToken(id: string) {
    return this.updateAccessToken(id, { status: 'REVOKED' });
  }

  async validateAccessToken(rawToken: string, requiredScope: string) {
    const token = rawToken.trim();
    if (!token) {
      throw new UnauthorizedException('Missing access token');
    }

    const tokens = await this.getSetting<AccessTokenRecord[]>(ACCESS_TOKENS_KEY, DEFAULT_ACCESS_TOKENS);
    const tokenHash = this.hashToken(token);
    const matched = tokens.find((item) => item.tokenHash === tokenHash && item.status === 'ACTIVE');

    if (!matched) {
      throw new UnauthorizedException('Invalid access token');
    }

    if (!matched.scopes.includes(requiredScope)) {
      throw new UnauthorizedException(`Access token does not allow ${requiredScope}`);
    }

    const next = tokens.map((item) =>
      item.id === matched.id ? { ...item, lastUsedAt: new Date().toISOString() } : item,
    );
    await this.saveSetting(ACCESS_TOKENS_KEY, next);

    return {
      id: matched.id,
      name: matched.name,
      scopes: matched.scopes,
      allowedBookIds: matched.allowedBookIds,
    };
  }

  async validateKnowledgeBaseAccessToken(rawToken: string) {
    return this.validateAccessToken(rawToken, 'knowledge_bases:read');
  }

  async addTrustedSource(input: CreateTrustedSourceDto) {
    const current = await this.getSetting(TRUSTED_SOURCES_KEY, DEFAULT_TRUSTED_SOURCES);
    const next: TrustedSourceRecord[] = [
      {
        id: `source-${randomUUID()}`,
        name: input.name.trim(),
        type: '外部链接',
        url: input.url.trim(),
      },
      ...current,
    ];

    await this.saveSetting(TRUSTED_SOURCES_KEY, next);
    return next;
  }

  async removeTrustedSource(id: string) {
    const current = await this.getSetting(TRUSTED_SOURCES_KEY, DEFAULT_TRUSTED_SOURCES);
    const next = current.filter((item) => item.id !== id);
    await this.saveSetting(TRUSTED_SOURCES_KEY, next);
    return next;
  }

  async saveModelConfig(input: SaveModelConfigDto) {
    const profiles = this.mergeModelProfiles(
      await this.getSetting(MODEL_PROFILES_KEY, DEFAULT_MODEL_PROFILES),
    );
    const group = profiles[input.modelType] ?? [];
    const nextGroup = group.some((item) => item.provider === input.provider)
      ? group.map((item) =>
          item.provider === input.provider
            ? {
                provider: input.provider,
                label: input.label.trim(),
                baseUrl: input.baseUrl.trim(),
                model: input.model.trim(),
                apiKey: input.apiKey?.trim() ?? '',
              }
            : item,
        )
      : [
          ...group,
          {
            provider: input.provider,
            label: input.label.trim(),
            baseUrl: input.baseUrl.trim(),
            model: input.model.trim(),
            apiKey: input.apiKey?.trim() ?? '',
          },
        ];

    const nextProfiles: ModelProfiles = {
      ...profiles,
      [input.modelType]: nextGroup,
    };

    await this.saveSetting(MODEL_PROFILES_KEY, nextProfiles);
    return nextProfiles;
  }

  async selectActiveModel(input: SelectActiveModelDto) {
    const selected = this.mergeSelectedProviders(
      await this.getSetting(SELECTED_PROVIDERS_KEY, DEFAULT_SELECTED_PROVIDERS),
    );
    const next = {
      ...selected,
      [input.modelType]: input.provider,
    };
    await this.saveSetting(SELECTED_PROVIDERS_KEY, next);
    return next;
  }

  async testModelConnection(input: TestModelConnectionDto) {
    const startedAt = Date.now();
    const provider = input.provider as ProviderName;
    const apiKey = input.apiKey?.trim();
    const model = input.model?.trim() || null;

    if (!apiKey) {
      return {
        ok: false,
        provider,
        modelType: input.modelType,
        model,
        endpoint: null,
        latencyMs: 0,
        message: 'Missing API key.',
      };
    }

    const request = this.buildProviderRequest(provider, apiKey, input.baseUrl);

    try {
      const response = await fetch(request.url, {
        method: 'GET',
        headers: request.headers,
        signal: AbortSignal.timeout(8000),
      });

      const latencyMs = Date.now() - startedAt;
      const text = await response.text();
      const preview = text.slice(0, 240);

      return {
        ok: response.ok,
        provider,
        modelType: input.modelType,
        model,
        endpoint: request.url,
        latencyMs,
        message: response.ok
          ? `Connection succeeded${model ? ` for ${model}` : ''}.`
          : `Connection failed with ${response.status}.`,
        responsePreview: preview,
      };
    } catch (error) {
      return {
        ok: false,
        provider,
        modelType: input.modelType,
        model,
        endpoint: request.url,
        latencyMs: Date.now() - startedAt,
        message:
          error instanceof Error ? error.message : 'Connection test failed unexpectedly.',
      };
    }
  }

  private async getSetting<T>(key: string, fallback: T): Promise<T> {
    const record = await this.prisma.appSetting.findUnique({
      where: { key },
    });

    if (!record) {
      await this.prisma.appSetting.upsert({
        where: { key },
        update: {},
        create: {
          key,
          value: fallback as never,
        },
      });
      return fallback;
    }

    return record.value as T;
  }

  private async saveSetting<T>(key: string, value: T) {
    await this.prisma.appSetting.upsert({
      where: { key },
      update: {
        value: value as never,
      },
      create: {
        key,
        value: value as never,
      },
    });
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private maskToken(token: string) {
    return `${token.slice(0, 10)}...${token.slice(-4)}`;
  }

  private normalizeStringList(values: string[]) {
    return Array.from(
      new Set(
        values
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    );
  }

  private toAccessTokenView(record: AccessTokenRecord) {
    return {
      id: record.id,
      name: record.name,
      tokenPreview: record.tokenPreview,
      scopes: record.scopes,
      allowedBookIds: record.allowedBookIds,
      status: record.status,
      createdAt: record.createdAt,
      lastUsedAt: record.lastUsedAt ?? null,
    };
  }

  private buildProviderRequest(provider: ProviderName, apiKey: string, baseUrl?: string) {
    switch (provider) {
      case 'openai': {
        const root = (baseUrl?.trim() || 'https://api.openai.com').replace(/\/+$/, '');
        return {
          url: `${root}/v1/models`,
          headers: {
            Authorization: `Bearer ${apiKey}`,
          } as Record<string, string>,
        };
      }
      case 'deepseek': {
        const root = (baseUrl?.trim() || 'https://api.deepseek.com').replace(/\/+$/, '');
        return {
          url: `${root}/v1/models`,
          headers: {
            Authorization: `Bearer ${apiKey}`,
          } as Record<string, string>,
        };
      }
      case 'doubao': {
        const root = (baseUrl?.trim() || 'https://ark.cn-beijing.volces.com').replace(/\/+$/, '');
        return {
          url: `${root}/api/v3/models`,
          headers: {
            Authorization: `Bearer ${apiKey}`,
          } as Record<string, string>,
        };
      }
      case 'gemini': {
        const root = (
          baseUrl?.trim() || 'https://generativelanguage.googleapis.com'
        ).replace(/\/+$/, '');
        return {
          url: `${root}/v1beta/models?key=${encodeURIComponent(apiKey)}`,
          headers: {} as Record<string, string>,
        };
      }
    }
  }

  private mergeModelProfiles(input: ModelProfiles) {
    return {
      document: input?.document?.length ? input.document : DEFAULT_MODEL_PROFILES.document,
      image: input?.image?.length ? input.image : DEFAULT_MODEL_PROFILES.image,
      audio: input?.audio?.length ? input.audio : DEFAULT_MODEL_PROFILES.audio,
    } satisfies ModelProfiles;
  }

  private mergeSelectedProviders(input: Partial<typeof DEFAULT_SELECTED_PROVIDERS>) {
    return {
      ...DEFAULT_SELECTED_PROVIDERS,
      ...input,
    };
  }
}
