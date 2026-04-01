import React, { useState } from 'react';
import { Users, Link as LinkIcon, Webhook, Shield, Key } from 'lucide-react';
import { cn } from '../../lib/utils';

export function SettingsManager() {
  const [activeTab, setActiveTab] = useState<'permissions' | 'sources' | 'api' | 'api-auth'>('permissions');

  return (
    <div className="p-8 max-w-6xl mx-auto flex gap-8">
      {/* Sidebar */}
      <div className="w-64 shrink-0">
        <h2 className="text-2xl font-bold text-slate-900 mb-6">Settings</h2>
        <nav className="space-y-1">
          <button
            onClick={() => setActiveTab('permissions')}
            className={cn("w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors", activeTab === 'permissions' ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100")}
          >
            <Users className="w-4 h-4" /> User Permissions
          </button>
          <button
            onClick={() => setActiveTab('sources')}
            className={cn("w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors", activeTab === 'sources' ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100")}
          >
            <LinkIcon className="w-4 h-4" /> Trusted Sources
          </button>
          <button
            onClick={() => setActiveTab('api')}
            className={cn("w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors", activeTab === 'api' ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100")}
          >
            <Webhook className="w-4 h-4" /> API Keys
          </button>
          <button
            onClick={() => setActiveTab('api-auth')}
            className={cn("w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors", activeTab === 'api-auth' ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100")}
          >
            <Key className="w-4 h-4" /> API Authorization
          </button>
        </nav>
      </div>

      {/* Content */}
      <div className="flex-1 bg-white rounded-xl border border-slate-200 shadow-sm p-6 min-h-[600px]">
        {activeTab === 'permissions' && (
          <div>
            <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2"><Shield className="w-5 h-5 text-indigo-500"/> Role & Permissions</h3>
            <p className="text-sm text-slate-500 mb-6">Manage who has access to the admin console and what actions they can perform.</p>
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 border border-slate-100 rounded-lg bg-slate-50">
                <div>
                  <p className="font-medium text-slate-900">Admin Users</p>
                  <p className="text-sm text-slate-500">Full access to all settings and document management.</p>
                </div>
                <button className="px-3 py-1.5 bg-white border border-slate-200 rounded-md text-sm font-medium hover:bg-slate-50">Manage</button>
              </div>
              <div className="flex items-center justify-between p-4 border border-slate-100 rounded-lg bg-slate-50">
                <div>
                  <p className="font-medium text-slate-900">Editors</p>
                  <p className="text-sm text-slate-500">Can review and approve AI generated entries.</p>
                </div>
                <button className="px-3 py-1.5 bg-white border border-slate-200 rounded-md text-sm font-medium hover:bg-slate-50">Manage</button>
              </div>
            </div>
          </div>
        )}
        {activeTab === 'sources' && (
          <div>
            <h3 className="text-lg font-bold text-slate-900 mb-4">Trusted Sources</h3>
            <p className="text-sm text-slate-500 mb-6">Configure external links, domains, and integrations that are automatically trusted by the system.</p>
            <div className="p-8 text-center border-2 border-dashed border-slate-200 rounded-xl">
              <p className="text-slate-500">No external sources configured yet.</p>
              <button className="mt-4 px-4 py-2 bg-indigo-50 text-indigo-600 rounded-lg text-sm font-medium hover:bg-indigo-100">Add Source</button>
            </div>
          </div>
        )}
        {activeTab === 'api' && (
          <div>
            <h3 className="text-lg font-bold text-slate-900 mb-4">API Keys</h3>
            <p className="text-sm text-slate-500 mb-6">Manage API keys for external integrations and AI models.</p>
            <div className="space-y-4">
              <div className="p-4 border border-slate-200 rounded-lg">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <p className="font-medium text-slate-900">Gemini API Key</p>
                    <p className="text-sm text-slate-500">Used for content recognition and entry generation.</p>
                  </div>
                  <span className="px-2 py-1 bg-emerald-100 text-emerald-700 text-xs font-bold rounded uppercase">Active</span>
                </div>
                <div className="flex gap-2 mt-4">
                  <input type="password" value="************************" readOnly className="flex-1 bg-slate-50 border border-slate-200 rounded-md px-3 py-1.5 text-sm text-slate-500 outline-none" />
                  <button className="px-3 py-1.5 bg-slate-900 text-white rounded-md text-sm font-medium hover:bg-slate-800">Update</button>
                </div>
              </div>
            </div>
          </div>
        )}
        {activeTab === 'api-auth' && (
          <div>
            <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2"><Key className="w-5 h-5 text-indigo-500"/> API Authorization Management</h3>
            <p className="text-sm text-slate-500 mb-6">Manage third-party applications authorized to access your WikiBook API.</p>
            <div className="space-y-4">
              <div className="p-4 border border-slate-200 rounded-lg flex justify-between items-center">
                <div>
                  <p className="font-medium text-slate-900">Enterprise Search Portal</p>
                  <p className="text-sm text-slate-500">Read-only access to trusted documents and entries.</p>
                </div>
                <button className="px-3 py-1.5 text-red-600 bg-red-50 hover:bg-red-100 rounded-md text-sm font-medium transition-colors">Revoke Access</button>
              </div>
              <div className="p-4 border border-slate-200 rounded-lg flex justify-between items-center">
                <div>
                  <p className="font-medium text-slate-900">HR Sync Bot</p>
                  <p className="text-sm text-slate-500">Write access to upload new HR policy documents.</p>
                </div>
                <button className="px-3 py-1.5 text-red-600 bg-red-50 hover:bg-red-100 rounded-md text-sm font-medium transition-colors">Revoke Access</button>
              </div>
              <button className="mt-4 px-4 py-2 border border-dashed border-slate-300 text-slate-600 rounded-lg text-sm font-medium hover:bg-slate-50 w-full transition-colors">
                + Create New OAuth Application
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
