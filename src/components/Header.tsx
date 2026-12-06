'use client';

import React from 'react';
import { Building2, RefreshCw, Users, Plus, Settings2 } from 'lucide-react';
import { UserProfile, Household } from '@/lib/types';
import { Dropdown } from '@/components/Dropdown';

interface HeaderProps {
  user: UserProfile;
  households: Household[];
  activeHousehold: Household | null;
  onSelectHousehold: (householdId: string) => void;
  onOpenSettings: () => void;
  onOpenAuth: () => void;
  onOpenUpload: () => void;
  onSyncAll: () => void;
  isSyncing: boolean;
}

export function Header({
  user,
  households,
  activeHousehold,
  onSelectHousehold,
  onOpenSettings,
  onOpenAuth,
  onOpenUpload,
  onSyncAll,
  isSyncing,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 w-full glass" style={{ borderTop: 'none', borderLeft: 'none', borderRight: 'none' }}>
      <div className="flex items-center justify-between h-[60px] px-6 lg:px-10">
        {/* Left: Brand */}
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <Building2 className="h-[17px] w-[17px] text-white" strokeWidth={2.5} />
            </div>
            {/* Pulsing online dot */}
            <span className="absolute -bottom-[1px] -right-[1px] flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-50" />
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-400 border-[1.5px] border-[var(--bg-surface-0)]" />
            </span>
          </div>
          <div className="hidden sm:block">
            <h1 className="text-[15px] font-bold tracking-tight text-[var(--text-primary)] leading-none">
              Hisaab
            </h1>
            <p className="text-[10px] text-[var(--text-muted)] leading-none mt-0.5 tracking-wide">Financial Ledger</p>
          </div>
        </div>

        {/* Center: Household Selector */}
        <div className="hidden md:flex items-center">
          <div className="household-pill flex items-center surface-1 h-[40px] w-[280px]">
            <span className="flex items-center pl-4" aria-hidden="true">
              <Users className="h-4 w-4 text-[var(--accent-indigo)] shrink-0" />
            </span>
            <Dropdown
              ariaLabel="Active household"
              placeholder="Select household"
              align="left"
              variant="bare"
              className="flex-1"
              value={activeHousehold?.id || ''}
              onChange={onSelectHousehold}
              options={households.map((h) => ({
                value: h.id,
                label: h.name,
                hint: `${h.members.length} member${h.members.length === 1 ? '' : 's'}`,
              }))}
            />
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5">
          <button onClick={onOpenSettings} className="btn-ghost" aria-label="Open preferences" title="Preferences">
            <Settings2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Preferences</span>
          </button>

          <div className="w-px h-5 bg-[var(--border-primary)] mx-1 hidden sm:block" />

          {/* Daily Sync */}
          <button onClick={onSyncAll} disabled={isSyncing} className="btn-ghost">
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin text-[var(--accent-indigo)]' : ''}`} />
            <span className="hidden sm:inline">{isSyncing ? 'Syncing…' : 'Sync'}</span>
          </button>

          {/* Parse Statement CTA */}
          <button onClick={onOpenUpload} className="btn-primary">
            <Plus className="h-3.5 w-3.5" />
            <span>Parse Statement</span>
          </button>

          {/* Avatar */}
          <div className="pl-2 ml-1 border-l border-[var(--border-primary)]">
            <button
              onClick={onOpenAuth}
              className="flex items-center gap-2 p-1 rounded-xl hover:bg-[var(--bg-hover)] transition-colors duration-200"
            >
              <div className="h-8 w-8 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center font-bold text-[11px] text-white ring-2 ring-[var(--bg-surface-0)] ring-offset-1 ring-offset-transparent">
                {user.name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
              <div className="hidden lg:block text-left">
                <p className="text-[11px] font-semibold text-[var(--text-primary)] leading-none tracking-tight">{user.name}</p>
                <p className="text-[10px] text-[var(--text-muted)] leading-none mt-1">{user.email}</p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
