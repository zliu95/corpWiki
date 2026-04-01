export type ProviderName = 'openai' | 'gemini' | 'deepseek' | 'doubao';
export type ModelType = 'document' | 'image' | 'audio';

export type TrustedSourceRecord = {
  id: string;
  name: string;
  type: '外部链接';
  url: string;
};

export type ProviderConfig = {
  provider: ProviderName;
  label: string;
  baseUrl: string;
  apiKey: string;
  model: string;
};

export type SelectedProviders = Record<ModelType, ProviderName>;
export type ModelProfiles = Record<ModelType, ProviderConfig[]>;

export type RoleRow = {
  role: string;
  users: number;
  permissions: string;
};

export type AccessTokenRecord = {
  id: string;
  name: string;
  tokenHash: string;
  tokenPreview: string;
  scopes: string[];
  allowedBookIds: string[];
  status: 'ACTIVE' | 'REVOKED';
  createdAt: string;
  lastUsedAt?: string | null;
};

export const TRUSTED_SOURCES_KEY = 'trusted_sources';
export const MODEL_PROFILES_KEY = 'model_profiles';
export const SELECTED_PROVIDERS_KEY = 'selected_model_providers';
export const ROLE_ROWS_KEY = 'role_rows';
export const ACCESS_TOKENS_KEY = 'access_tokens';

export const DEFAULT_TRUSTED_SOURCES: TrustedSourceRecord[] = [
  {
    id: 'source-google-ads-help',
    name: 'Google Ads Help',
    type: '外部链接',
    url: 'https://support.google.com/google-ads/',
  },
  {
    id: 'source-amazon-ads',
    name: 'Amazon Ads Learning Console',
    type: '外部链接',
    url: 'https://advertising.amazon.com/',
  },
];

export const DEFAULT_MODEL_PROFILES: ModelProfiles = {
  document: [
    {
      provider: 'openai',
      label: 'OpenAI',
      baseUrl: 'https://api.openai.com',
      apiKey: '',
      model: 'gpt-4.1-mini',
    },
    {
      provider: 'gemini',
      label: 'Gemini',
      baseUrl: 'https://generativelanguage.googleapis.com',
      apiKey: '',
      model: 'gemini-2.5-flash',
    },
    {
      provider: 'deepseek',
      label: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com',
      apiKey: '',
      model: 'deepseek-chat',
    },
    {
      provider: 'doubao',
      label: 'Doubao',
      baseUrl: 'https://ark.cn-beijing.volces.com',
      apiKey: '',
      model: 'doubao-seed-1-6-flash-250715',
    },
  ],
  image: [
    {
      provider: 'openai',
      label: 'OpenAI Vision',
      baseUrl: 'https://api.openai.com',
      apiKey: '',
      model: 'gpt-4.1-mini',
    },
    {
      provider: 'gemini',
      label: 'Gemini Vision',
      baseUrl: 'https://generativelanguage.googleapis.com',
      apiKey: '',
      model: 'gemini-2.5-flash',
    },
    {
      provider: 'deepseek',
      label: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com',
      apiKey: '',
      model: 'deepseek-chat',
    },
    {
      provider: 'doubao',
      label: 'Doubao Vision',
      baseUrl: 'https://ark.cn-beijing.volces.com',
      apiKey: '',
      model: 'doubao-vision-pro-32k',
    },
  ],
  audio: [
    {
      provider: 'openai',
      label: 'OpenAI Audio',
      baseUrl: 'https://api.openai.com',
      apiKey: '',
      model: 'gpt-4o-mini-transcribe',
    },
    {
      provider: 'gemini',
      label: 'Gemini Audio',
      baseUrl: 'https://generativelanguage.googleapis.com',
      apiKey: '',
      model: 'gemini-2.5-flash',
    },
    {
      provider: 'deepseek',
      label: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com',
      apiKey: '',
      model: 'deepseek-chat',
    },
    {
      provider: 'doubao',
      label: 'Doubao Audio',
      baseUrl: 'https://ark.cn-beijing.volces.com',
      apiKey: '',
      model: 'doubao-seed-1-6-flash-250715',
    },
  ],
};

export const DEFAULT_SELECTED_PROVIDERS: SelectedProviders = {
  document: 'openai',
  image: 'openai',
  audio: 'openai',
};

export const DEFAULT_ROLE_ROWS: RoleRow[] = [
  { role: 'Admin', users: 2, permissions: '系统全局配置、审核、发布、接口管理' },
  { role: 'Editor', users: 6, permissions: 'Book 管理、文档关联、触发 rewrite、审核草稿' },
  { role: 'Viewer', users: 18, permissions: '阅读知识库、问答查询、查看原文出处' },
];

export const DEFAULT_ACCESS_TOKENS: AccessTokenRecord[] = [];
