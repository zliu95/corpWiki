'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CheckSquare,
  Copy,
  Globe,
  KeyRound,
  Link2,
  Pencil,
  PlugZap,
  Plus,
  Shield,
  Trash2,
  Users,
  Square,
} from 'lucide-react';
import {
  createAccessToken,
  createTrustedSource,
  deleteTrustedSource,
  getBooks,
  getSettingsDashboard,
  revokeAccessToken,
  saveModelConfig,
  selectActiveModel,
  testModelConnection,
  updateAccessToken,
  updateRoleRows,
  type ModelConnectionTestResult,
  type SettingsDashboard,
  type SettingsProviderConfig,
  type SettingsTrustedSource,
} from '../../lib/api';
import { cn } from '../../lib/utils';

type SettingsSection = 'users' | 'sources' | 'apis' | 'auth';
type Provider = 'openai' | 'gemini' | 'deepseek' | 'doubao';
type ModelType = 'document' | 'image' | 'audio';

const SECTION_META: Array<{
  id: SettingsSection;
  label: string;
  icon: typeof Users;
}> = [
  { id: 'users', label: '用户权限管理', icon: Users },
  { id: 'sources', label: '可信信源管理', icon: Globe },
  { id: 'apis', label: 'API 接口管理', icon: PlugZap },
  { id: 'auth', label: 'API 授权管理', icon: Shield },
];

const EMPTY_DASHBOARD: SettingsDashboard = {
  trustedSources: [],
  modelProfiles: {
    document: [],
    image: [],
    audio: [],
  },
  selectedProviders: {
    document: 'openai',
    image: 'openai',
    audio: 'openai',
  },
  roleRows: [],
  accessTokens: [],
};

const PROVIDER_LABELS: Record<Provider, string> = {
  openai: 'OpenAI',
  gemini: 'Gemini',
  deepseek: 'DeepSeek',
  doubao: 'Doubao',
};

export function SettingsManager() {
  const [section, setSection] = useState<SettingsSection>('users');
  const [dashboard, setDashboard] = useState<SettingsDashboard>(EMPTY_DASHBOARD);
  const [roleRows, setRoleRows] = useState<SettingsDashboard['roleRows']>([]);
  const [accessTokens, setAccessTokens] = useState<SettingsDashboard['accessTokens']>([]);
  const [newTokenName, setNewTokenName] = useState('');
  const [tokenBookSelections, setTokenBookSelections] = useState<string[]>([]);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [createTokenOpen, setCreateTokenOpen] = useState(false);
  const [editingTokenId, setEditingTokenId] = useState<string | null>(null);
  const [editingTokenName, setEditingTokenName] = useState('');
  const [editingTokenStatus, setEditingTokenStatus] = useState<'ACTIVE' | 'REVOKED'>('ACTIVE');
  const [editingTokenBookSelections, setEditingTokenBookSelections] = useState<string[]>([]);
  const [newSourceName, setNewSourceName] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');
  const [connectionResults, setConnectionResults] = useState<Record<string, ModelConnectionTestResult | null>>({});
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [persistingSource, setPersistingSource] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<SettingsDashboard['selectedProviders']>({
    document: 'openai',
    image: 'openai',
    audio: 'openai',
  });
  const [modelConfigs, setModelConfigs] = useState<SettingsDashboard['modelProfiles']>({
    document: [],
    image: [],
    audio: [],
  });
  const [knowledgeBaseBooks, setKnowledgeBaseBooks] = useState<
    Array<{ id: string; name: string; publishAsKnowledgeBase?: boolean }>
  >([]);

  useEffect(() => {
    let ignore = false;
    async function load() {
      const result = await getSettingsDashboard();
      if (ignore) return;
      setDashboard(result);
      setSelectedProvider(result.selectedProviders);
      setModelConfigs(result.modelProfiles);
      setRoleRows(result.roleRows);
      setAccessTokens(result.accessTokens);
      const books = await getBooks();
      if (ignore) return;
      setKnowledgeBaseBooks(
        books.items.filter((item) => item.publishAsKnowledgeBase).map((item) => ({
          id: item.id,
          name: item.name,
          publishAsKnowledgeBase: item.publishAsKnowledgeBase,
        })),
      );
    }
    void load();
    return () => {
      ignore = true;
    };
  }, []);

  const activeProviderConfigs = useMemo(() => {
    const audioConfigs = modelConfigs.audio ?? [];
    return {
      document:
        modelConfigs.document.find((item) => item.provider === selectedProvider.document) ??
        modelConfigs.document[0],
      image:
        modelConfigs.image.find((item) => item.provider === selectedProvider.image) ??
        modelConfigs.image[0],
      audio:
        audioConfigs.find((item) => item.provider === selectedProvider.audio) ??
        audioConfigs[0],
    };
  }, [modelConfigs, selectedProvider]);

  function isActiveProvider(modelType: ModelType, provider: Provider) {
    return dashboard.selectedProviders[modelType] === provider;
  }

  function updateProviderConfig(
    modelType: ModelType,
    provider: Provider,
    patch: Partial<SettingsProviderConfig>,
  ) {
    setModelConfigs((current) => ({
      ...current,
      [modelType]: current[modelType].map((item) =>
        item.provider === provider ? { ...item, ...patch } : item,
      ),
    }));
  }

  async function handleAddTrustedSource() {
    if (!newSourceName.trim() || !newSourceUrl.trim()) {
      return;
    }
    setPersistingSource(true);
    try {
      const next = await createTrustedSource({
        name: newSourceName.trim(),
        url: newSourceUrl.trim(),
      });
      setDashboard((current) => ({ ...current, trustedSources: next }));
      setNewSourceName('');
      setNewSourceUrl('');
    } finally {
      setPersistingSource(false);
    }
  }

  async function handleSaveRoleRows() {
    setSavingKey('roles');
    try {
      const next = await updateRoleRows(roleRows);
      setRoleRows(next);
      setDashboard((current) => ({ ...current, roleRows: next }));
    } finally {
      setSavingKey(null);
    }
  }

  async function handleCreateAccessToken() {
    if (!newTokenName.trim()) return;
    setSavingKey('access-token:create');
    try {
      const result = await createAccessToken({
        name: newTokenName.trim(),
        scopes: ['knowledge_bases:read', 'mcp:read'],
        allowedBookIds: tokenBookSelections,
      });
      setAccessTokens(result.items);
      setDashboard((current) => ({ ...current, accessTokens: result.items }));
      setRevealedToken(result.createdToken);
      setNewTokenName('');
      setTokenBookSelections([]);
      setCreateTokenOpen(false);
    } finally {
      setSavingKey(null);
    }
  }

  async function handleUpdateAccessToken(
    id: string,
    patch: {
      name?: string;
      scopes?: string[];
      allowedBookIds?: string[];
      status?: 'ACTIVE' | 'REVOKED';
    },
  ) {
    setSavingKey(`access-token:${id}`);
    try {
      const next = await updateAccessToken(id, patch);
      setAccessTokens(next);
      setDashboard((current) => ({ ...current, accessTokens: next }));
    } finally {
      setSavingKey(null);
    }
  }

  async function handleRevokeAccessToken(id: string) {
    setSavingKey(`access-token:${id}:revoke`);
    try {
      const next = await revokeAccessToken(id);
      setAccessTokens(next);
      setDashboard((current) => ({ ...current, accessTokens: next }));
    } finally {
      setSavingKey(null);
    }
  }

  function openEditToken(token: SettingsDashboard['accessTokens'][number]) {
    setEditingTokenId(token.id);
    setEditingTokenName(token.name);
    setEditingTokenStatus(token.status);
    setEditingTokenBookSelections(token.allowedBookIds);
  }

  function closeEditToken() {
    setEditingTokenId(null);
    setEditingTokenName('');
    setEditingTokenStatus('ACTIVE');
    setEditingTokenBookSelections([]);
  }

  function toggleEditingTokenBookSelection(bookId: string) {
    setEditingTokenBookSelections((current) =>
      current.includes(bookId) ? current.filter((item) => item !== bookId) : [...current, bookId],
    );
  }

  async function handleSaveEditingToken() {
    if (!editingTokenId) return;
    await handleUpdateAccessToken(editingTokenId, {
      name: editingTokenName.trim(),
      allowedBookIds: editingTokenBookSelections,
      status: editingTokenStatus,
    });
    closeEditToken();
  }

  function toggleTokenBookSelection(bookId: string) {
    setTokenBookSelections((current) =>
      current.includes(bookId) ? current.filter((item) => item !== bookId) : [...current, bookId],
    );
  }

  function resolveBookName(bookId: string) {
    return knowledgeBaseBooks.find((book) => book.id === bookId)?.name ?? bookId;
  }

  async function handleCopyToken(token: string) {
    try {
      await navigator.clipboard.writeText(token);
    } catch {
      // noop
    }
  }

  async function handleDeleteTrustedSource(id: string) {
    setPersistingSource(true);
    try {
      const next = await deleteTrustedSource(id);
      setDashboard((current) => ({ ...current, trustedSources: next }));
    } finally {
      setPersistingSource(false);
    }
  }

  async function handleTestConnection(modelType: ModelType) {
    const config = activeProviderConfigs[modelType];
    if (!config) return;
    const testKey = `${modelType}:${config.provider}`;
    setTestingKey(testKey);
    try {
      const result = await testModelConnection({
        modelType,
        provider: config.provider,
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
        model: config.model,
      });
      setConnectionResults((current) => ({ ...current, [testKey]: result }));
    } finally {
      setTestingKey(null);
    }
  }

  async function handleSaveModelConfig(modelType: ModelType) {
    const config = activeProviderConfigs[modelType];
    if (!config) return;
    const saveKey = `config:${modelType}:${config.provider}`;
    setSavingKey(saveKey);
    try {
      const nextProfiles = await saveModelConfig({
        modelType,
        provider: config.provider,
        label: config.label,
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        model: config.model,
      });
      setModelConfigs(nextProfiles);
      setDashboard((current) => ({ ...current, modelProfiles: nextProfiles }));
    } finally {
      setSavingKey(null);
    }
  }

  async function handleConfirmActiveModel(modelType: ModelType) {
    const provider = selectedProvider[modelType];
    const saveKey = `active:${modelType}:${provider}`;
    setSavingKey(saveKey);
    try {
      const nextSelected = await selectActiveModel({
        modelType,
        provider,
      });
      setSelectedProvider(nextSelected);
      setDashboard((current) => ({ ...current, selectedProviders: nextSelected }));
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Settings</h2>
        <p className="text-slate-500 mt-1">管理用户权限、可信信源、模型接口与 API 授权。</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[240px_1fr] gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3">
          {SECTION_META.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setSection(item.id)}
                className={cn(
                  'w-full flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition-colors text-left',
                  section === item.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="space-y-6">
          {section === 'users' ? (
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <div className="text-lg font-semibold text-slate-900">用户权限管理</div>
                <p className="text-sm text-slate-500 mt-1">当前版本先提供角色矩阵配置台。</p>
              </div>
              <div className="divide-y divide-slate-100">
                {roleRows.map((row, index) => (
                  <div key={row.role} className="px-5 py-4 flex items-start justify-between gap-6">
                    <div className="grid flex-1 gap-3 md:grid-cols-[180px_120px_1fr]">
                      <input
                        value={row.role}
                        onChange={(event) =>
                          setRoleRows((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, role: event.target.value } : item,
                            ),
                          )
                        }
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                      <input
                        type="number"
                        value={row.users}
                        onChange={(event) =>
                          setRoleRows((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, users: Number(event.target.value || 0) }
                                : item,
                            ),
                          )
                        }
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                      <input
                        value={row.permissions}
                        onChange={(event) =>
                          setRoleRows((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, permissions: event.target.value }
                                : item,
                            ),
                          )
                        }
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="px-5 py-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={handleSaveRoleRows}
                  disabled={savingKey === 'roles'}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {savingKey === 'roles' ? 'Saving...' : 'Save Role Matrix'}
                </button>
              </div>
            </section>
          ) : null}

          {section === 'sources' ? (
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <div className="text-lg font-semibold text-slate-900">可信信源管理</div>
                <p className="text-sm text-slate-500 mt-1">维护系统允许抓取与纳入知识编纂的外部链接源。</p>
              </div>
              <div className="p-5 border-b border-slate-200 grid gap-3 md:grid-cols-[1fr_1.4fr_auto]">
                <input
                  value={newSourceName}
                  onChange={(event) => setNewSourceName(event.target.value)}
                  placeholder="信源名称"
                  className="rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                />
                <input
                  value={newSourceUrl}
                  onChange={(event) => setNewSourceUrl(event.target.value)}
                  placeholder="https://..."
                  className="rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={handleAddTrustedSource}
                  disabled={persistingSource}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  Add Source
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {dashboard.trustedSources.map((source: SettingsTrustedSource) => (
                  <div key={source.id} className="px-5 py-4 flex items-start justify-between gap-4">
                    <div>
                      <div className="font-medium text-slate-900">{source.name}</div>
                      <div className="mt-1 text-sm text-slate-500">{source.type}</div>
                    </div>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-1 text-sm text-indigo-600 hover:text-indigo-700 break-all"
                    >
                      {source.url}
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDeleteTrustedSource(source.id)}
                      disabled={persistingSource}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {section === 'apis' ? (
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <div className="text-lg font-semibold text-slate-900">API 接口管理</div>
                <p className="text-sm text-slate-500 mt-1">文档处理模型与图片识别模型分开配置。深色表示当前生效，浅色描边表示正在编辑但尚未确认。</p>
              </div>
              <div className="p-5 space-y-6">
                {(['document', 'image', 'audio'] as const).map((modelType) => {
                  const config = activeProviderConfigs[modelType];
                  if (!config) return null;
                  const testKey = `${modelType}:${config.provider}`;
                  const result = connectionResults[testKey];
                  const configSaveKey = `config:${modelType}:${config.provider}`;
                  const activeSaveKey = `active:${modelType}:${config.provider}`;
                  return (
                    <div key={modelType} className="rounded-xl border border-slate-200 p-5">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="font-semibold text-slate-900">
                            {modelType === 'document'
                              ? '文档处理模型'
                              : modelType === 'image'
                                ? '图片识别模型'
                                : '语音识别模型'}
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-full bg-slate-900 px-2.5 py-1 font-medium text-white">
                              Active · {PROVIDER_LABELS[dashboard.selectedProviders[modelType]]}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">
                              Editing · {PROVIDER_LABELS[selectedProvider[modelType]]}
                            </span>
                            {selectedProvider[modelType] !== dashboard.selectedProviders[modelType] ? (
                              <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700">
                                未确认
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2 max-w-[520px] justify-end">
                          {modelConfigs[modelType].map((item) => (
                            <button
                              key={item.provider}
                              type="button"
                              onClick={() =>
                                setSelectedProvider((current) => ({
                                  ...current,
                                  [modelType]: item.provider,
                                }))
                              }
                              className={cn(
                                'rounded-full px-3 py-1.5 text-sm font-medium border transition-colors',
                                isActiveProvider(modelType, item.provider)
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : selectedProvider[modelType] === item.provider
                                    ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50',
                              )}
                            >
                              <span>{PROVIDER_LABELS[item.provider]}</span>
                              {isActiveProvider(modelType, item.provider) ? (
                                <span className="ml-2 rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wide">
                                  Active
                                </span>
                              ) : null}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="mt-5 grid gap-4">
                        <label className="space-y-2">
                          <span className="text-sm font-medium text-slate-700">Model</span>
                          <input
                            value={config.model}
                            onChange={(event) =>
                              updateProviderConfig(modelType, config.provider, { model: event.target.value })
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                          />
                        </label>
                        <label className="space-y-2">
                          <span className="text-sm font-medium text-slate-700">Base URL</span>
                          <input
                            value={config.baseUrl}
                            onChange={(event) =>
                              updateProviderConfig(modelType, config.provider, { baseUrl: event.target.value })
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                          />
                        </label>
                        <label className="space-y-2">
                          <span className="text-sm font-medium text-slate-700">API Key</span>
                          <input
                            type="password"
                            value={config.apiKey}
                            onChange={(event) =>
                              updateProviderConfig(modelType, config.provider, { apiKey: event.target.value })
                            }
                            placeholder="Paste provider key..."
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                          />
                        </label>
                      </div>

                      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                        <div className="text-sm text-slate-500">
                          先保存连接参数，再点击确认，使当前编辑的模型正式生效。
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleTestConnection(modelType)}
                          disabled={testingKey === testKey}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
                        >
                          <PlugZap className="w-4 h-4" />
                          {testingKey === testKey ? 'Testing...' : 'Test Connection'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveModelConfig(modelType)}
                          disabled={savingKey === configSaveKey}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
                        >
                          <KeyRound className="w-4 h-4" />
                          {savingKey === configSaveKey ? 'Saving...' : 'Save Config'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConfirmActiveModel(modelType)}
                          disabled={savingKey === activeSaveKey}
                          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {savingKey === activeSaveKey ? 'Confirming...' : 'Confirm Active Model'}
                        </button>
                        </div>
                      </div>

                      {result ? (
                        <div
                          className={cn(
                            'mt-4 rounded-lg border px-4 py-3 text-sm',
                            result.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700',
                          )}
                        >
                          <div className="flex items-center gap-2 font-medium">
                            {result.ok ? <CheckCircle2 className="w-4 h-4" /> : <KeyRound className="w-4 h-4" />}
                            {result.message}
                          </div>
                          <div className="mt-1 text-xs opacity-80">
                            {result.endpoint ? `${result.endpoint} · ` : ''}
                            {result.latencyMs}ms
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {section === 'auth' ? (
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-lg font-semibold text-slate-900">API 授权管理</div>
                    <p className="text-sm text-slate-500 mt-1">创建访问知识库只读接口与 MCP 的 access token，并控制其作用范围。</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCreateTokenOpen(true)}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
                  >
                    <Plus className="w-4 h-4" />
                    New Token
                  </button>
                </div>
              </div>
              {revealedToken ? (
                <div className="mx-5 mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  <div className="flex items-center justify-between gap-3">
                    <div className="font-medium">Access token created</div>
                    <button
                      type="button"
                      onClick={() => handleCopyToken(revealedToken)}
                      className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-800"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </button>
                  </div>
                  <div className="mt-1 break-all font-mono text-xs">{revealedToken}</div>
                  <div className="mt-1 text-xs opacity-80">只会显示这一次，请立即保存。</div>
                </div>
              ) : null}
              <div className="divide-y divide-slate-100">
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-5 py-3 text-left font-medium">Token Name</th>
                        <th className="px-5 py-3 text-left font-medium">Preview</th>
                        <th className="px-5 py-3 text-left font-medium">Knowledge Bases</th>
                        <th className="px-5 py-3 text-left font-medium">Status</th>
                        <th className="px-5 py-3 text-left font-medium">Last Used</th>
                        <th className="px-5 py-3 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {accessTokens.map((token) => (
                        <tr key={token.id}>
                          <td className="px-5 py-4 font-medium text-slate-900">{token.name}</td>
                          <td className="px-5 py-4 font-mono text-xs text-slate-500">{token.tokenPreview}</td>
                          <td className="px-5 py-4">
                            <div className="flex flex-wrap gap-2">
                              {token.allowedBookIds.length === 0 ? (
                                <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-500">
                                  All published knowledge bases
                                </span>
                              ) : (
                                token.allowedBookIds.map((bookId) => (
                                  <span
                                    key={bookId}
                                    className="inline-flex rounded-full bg-indigo-50 px-3 py-1 text-xs text-indigo-700"
                                  >
                                    {resolveBookName(bookId)}
                                  </span>
                                ))
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            <span
                              className={cn(
                                'inline-flex rounded-full px-3 py-1 text-xs font-medium',
                                token.status === 'ACTIVE'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700',
                              )}
                            >
                              {token.status}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-slate-500">
                            {token.lastUsedAt ? new Date(token.lastUsedAt).toLocaleString() : 'Never'}
                          </td>
                          <td className="px-5 py-4">
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => openEditToken(token)}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                                title="Edit token"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRevokeAccessToken(token.id)}
                                disabled={savingKey === `access-token:${token.id}:revoke` || token.status === 'REVOKED'}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                                title="Delete token"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          ) : null}
        </div>
      </div>
      {editingTokenId ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <div className="text-lg font-semibold text-slate-900">Edit Access Token</div>
                <div className="mt-1 text-sm text-slate-500">修改 token 名称、可访问图书和状态。</div>
              </div>
              <button
                type="button"
                onClick={closeEditToken}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600"
              >
                Close
              </button>
            </div>
            <div className="space-y-5 px-5 py-5">
              <div>
                <div className="mb-2 text-sm font-medium text-slate-700">Token name</div>
                <input
                  value={editingTokenName}
                  onChange={(event) => setEditingTokenName(event.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <div className="mb-2 text-sm font-medium text-slate-700">Allowed knowledge bases</div>
                <div className="flex flex-wrap gap-2">
                  {knowledgeBaseBooks.length === 0 ? (
                    <div className="text-sm text-slate-400">No published knowledge bases available.</div>
                  ) : (
                    knowledgeBaseBooks.map((book) => {
                      const selected = editingTokenBookSelections.includes(book.id);
                      return (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() => toggleEditingTokenBookSelection(book.id)}
                          className={cn(
                            'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors',
                            selected
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300',
                          )}
                        >
                          {selected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                          {book.name}
                        </button>
                      );
                    })
                  )}
                </div>
                <div className="mt-2 text-xs text-slate-500">不选则代表允许访问全部已发布知识库。</div>
              </div>
              <div>
                <div className="mb-2 text-sm font-medium text-slate-700">Status</div>
                <select
                  value={editingTokenStatus}
                  onChange={(event) => setEditingTokenStatus(event.target.value as 'ACTIVE' | 'REVOKED')}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="REVOKED">REVOKED</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-3 border-t border-slate-200 px-5 py-4">
              <button
                type="button"
                onClick={closeEditToken}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEditingToken}
                disabled={savingKey === `access-token:${editingTokenId}`}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {savingKey === `access-token:${editingTokenId}` ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {createTokenOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <div className="text-lg font-semibold text-slate-900">Create Access Token</div>
                <div className="mt-1 text-sm text-slate-500">输入 token 名称，并选择可访问的知识库图书。</div>
              </div>
              <button
                type="button"
                onClick={() => setCreateTokenOpen(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600"
              >
                Close
              </button>
            </div>
            <div className="space-y-5 px-5 py-5">
              <div>
                <div className="mb-2 text-sm font-medium text-slate-700">Token name</div>
                <input
                  value={newTokenName}
                  onChange={(event) => setNewTokenName(event.target.value)}
                  placeholder="Token name"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <div className="mb-2 text-sm font-medium text-slate-700">Allowed knowledge bases</div>
                <div className="flex flex-wrap gap-2">
                  {knowledgeBaseBooks.length === 0 ? (
                    <div className="text-sm text-slate-400">No published knowledge bases available.</div>
                  ) : (
                    knowledgeBaseBooks.map((book) => {
                      const selected = tokenBookSelections.includes(book.id);
                      return (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() => toggleTokenBookSelection(book.id)}
                          className={cn(
                            'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors',
                            selected
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300',
                          )}
                        >
                          {selected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                          {book.name}
                        </button>
                      );
                    })
                  )}
                </div>
                <div className="mt-2 text-xs text-slate-500">不选则代表允许访问全部已发布知识库，并自动允许 MCP 只读访问。</div>
              </div>
            </div>
            <div className="flex justify-end gap-3 border-t border-slate-200 px-5 py-4">
              <button
                type="button"
                onClick={() => setCreateTokenOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateAccessToken}
                disabled={savingKey === 'access-token:create'}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {savingKey === 'access-token:create' ? 'Creating...' : 'Create Token'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
