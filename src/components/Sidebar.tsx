'use client';

import React from 'react';
import { 
  LayoutDashboard, 
  Table2, 
  ChartColumn,
  Landmark, 
  Mail, 
  Users, 
  History,
  Sparkles
} from 'lucide-react';

export type ActiveTab = 'overview' | 'ledger' | 'analytics' | 'accounts' | 'emails' | 'household' | 'sync_logs';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  accountsCount: number;
  transactionsCount: number;
  connectedEmailsCount: number;
  householdMembersCount: number;
}

const NAV_ITEMS: { id: ActiveTab; label: string; icon: React.ElementType }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'ledger', label: 'Transactions', icon: Table2 },
  { id: 'analytics', label: 'Insights', icon: ChartColumn },
  { id: 'accounts', label: 'Accounts', icon: Landmark },
  { id: 'emails', label: 'Email Sync', icon: Mail },
  { id: 'household', label: 'Family', icon: Users },
  { id: 'sync_logs', label: 'Activity', icon: History },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  accountsCount,
  transactionsCount,
  connectedEmailsCount,
  householdMembersCount,
}: SidebarProps) {
  const getBadge = (id: ActiveTab): string | null => {
    switch (id) {
      case 'ledger': return transactionsCount > 0 ? `${transactionsCount}` : null;
      case 'accounts': return accountsCount > 0 ? `${accountsCount}` : null;
      case 'emails': return connectedEmailsCount > 0 ? `${connectedEmailsCount}` : null;
      case 'household': return householdMembersCount > 0 ? `${householdMembersCount}` : null;
      default: return null;
    }
  };

  return (
    <aside
      className="w-full lg:w-[240px] shrink-0 flex flex-col border-r border-[var(--border-primary)] bg-[var(--bg-surface-1)]"
      style={{ minHeight: 'calc(100vh - 60px)' }}
    >
      {/* Navigation */}
      <nav className="flex flex-col gap-0.5 p-3 pt-5">
        <span className="label-xs px-3 mb-2">Navigation</span>
        {NAV_ITEMS.map((item, idx) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const badge = getBadge(item.id);

          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`group flex items-center justify-between w-full rounded-xl px-3 py-[9px] text-[12.5px] font-medium transition-all duration-200 relative ${
                isActive
                  ? 'text-[var(--text-primary)] bg-[var(--bg-hover-strong)] shadow-[inset_0_0_0_1px_rgba(137,146,255,0.12)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {/* Active indicator */}
              {isActive && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-gradient-to-b from-indigo-400 to-violet-500" />
              )}
              
              <div className="flex items-center gap-2.5">
                <Icon
                  className={`h-[15px] w-[15px] transition-colors duration-200 ${
                    isActive ? 'text-[var(--accent-indigo)]' : 'text-[var(--text-tertiary)] group-hover:text-[var(--text-secondary)]'
                  }`}
                  strokeWidth={isActive ? 2.2 : 1.8}
                />
                <span className={isActive ? 'font-semibold' : ''}>{item.label}</span>
              </div>
              {badge && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md min-w-[20px] text-center transition-all duration-200 ${
                  isActive
                    ? 'bg-[var(--accent-indigo)] text-[var(--text-primary)] shadow-sm shadow-indigo-500/20'
                    : 'bg-[var(--bg-surface-2)] text-[var(--text-tertiary)]'
                }`}>
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Status Card */}
      <div className="mt-auto p-3 pb-5">
        <div className="p-4 rounded-2xl relative overflow-hidden border border-[var(--border-primary)] bg-[var(--bg-surface-0)]">
          {/* Subtle gradient overlay */}
          <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/5 to-violet-500/5 pointer-events-none" />
          
          <div className="relative flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-50" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span className="text-[11px] font-bold text-emerald-400 tracking-tight">Daily Sync Active</span>
            </div>
            <p className="text-[10.5px] text-[var(--text-muted)] leading-[1.5]">
              Background worker scans inboxes for new bank statements nightly.
            </p>
            <div className="flex items-center justify-between pt-2.5 mt-1 border-t border-[var(--border-primary)]">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3 w-3 text-[var(--accent-indigo)]" />
                <span className="text-[10px] text-[var(--text-muted)]">Engine</span>
              </div>
              <span className="text-[10px] font-bold mono-num text-[var(--accent-indigo)]">AI parsing</span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
