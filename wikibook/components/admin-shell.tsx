'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FileText, LayoutDashboard, Library, LogOut, Settings, Workflow } from 'lucide-react';
import { cn } from '../lib/utils';

export function AdminShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  const navItems = [
    {
      href: '/admin',
      label: 'Books & Entries',
      icon: Library,
      active: pathname === '/admin' || pathname.startsWith('/admin/books/'),
    },
    {
      href: '/admin/documents',
      label: 'Documents',
      icon: FileText,
      active: pathname === '/admin/documents',
    },
    {
      href: '/admin/jobs',
      label: 'Jobs',
      icon: Workflow,
      active: pathname === '/admin/jobs',
    },
  ];

  return (
    <div className="flex h-screen bg-slate-50 text-slate-900 font-sans overflow-hidden">
      <aside className="w-64 bg-slate-900 text-slate-300 flex flex-col shrink-0">
        <div className="p-6 border-b border-slate-800">
          <div className="flex items-center gap-2 text-white font-bold text-lg">
            <LayoutDashboard className="w-5 h-5 text-indigo-400" />
            Admin Console
          </div>
          <div className="mt-1 text-sm text-slate-400">WikiBook Management</div>
        </div>

        <nav className="flex-1 p-4 space-y-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                  item.active
                    ? 'bg-indigo-500/10 text-indigo-400'
                    : 'hover:bg-slate-800 hover:text-white',
                )}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2">
          <Link
            href="/admin/settings"
            className={cn(
              'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
              pathname === '/admin/settings'
                ? 'bg-indigo-500/10 text-indigo-400'
                : 'text-slate-400 hover:bg-slate-800 hover:text-white',
            )}
          >
            <Settings className="w-4 h-4" />
            Settings
          </Link>
          <Link
            href="/"
            className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Exit to Reader
          </Link>
        </div>
      </aside>

      <div className="flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}
