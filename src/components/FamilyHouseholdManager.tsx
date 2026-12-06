'use client';

import React, { useState } from 'react';
import { 
  Users, 
  Plus, 
  Trash2, 
  Copy, 
  Check, 
  UserCheck, 
  Shield, 
  Eye,
  Crown,
  X,
  Lightbulb
} from 'lucide-react';
import { Household, HouseholdMember, HouseholdRole, UserProfile } from '@/lib/types';
import { Dropdown } from '@/components/Dropdown';

/* One icon + one label per role — all chips are the same width, so the column stays in line */
const ROLE_META = {
  owner: { label: 'Owner', Icon: Crown, hint: 'Owns this entity and cannot be removed' },
  admin: { label: 'Admin', Icon: Shield, hint: 'Can manage accounts and members' },
  member: { label: 'Member', Icon: UserCheck, hint: 'Can add and edit ledger rows' },
  viewer: { label: 'Viewer', Icon: Eye, hint: 'Read-only access to this entity' },
} as const;

interface FamilyHouseholdManagerProps {
  user: UserProfile;
  households: Household[];
  activeHousehold: Household | null;
  inviteCode?: string | null;
  onSelectHousehold: (id: string) => void;
  onCreateHousehold: (name: string) => void;
  onInviteMember: (householdId: string, email: string, role: HouseholdRole) => void;
  onRemoveMember: (householdId: string, memberId: string) => void;
}

export function FamilyHouseholdManager({
  user,
  households,
  activeHousehold,
  inviteCode,
  onSelectHousehold,
  onCreateHousehold,
  onInviteMember,
  onRemoveMember,
}: FamilyHouseholdManagerProps) {
  const [newHouseholdName, setNewHouseholdName] = useState('');
  const [isCreatingHousehold, setIsCreatingHousehold] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<HouseholdRole>('member');
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCreateNew = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHouseholdName.trim()) return;
    onCreateHousehold(newHouseholdName.trim());
    setNewHouseholdName('');
    setIsCreatingHousehold(false);
  };

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !activeHousehold) return;
    onInviteMember(activeHousehold.id, inviteEmail.trim(), inviteRole);
    setInviteEmail('');
  };

  const copyInviteLink = () => {
    if (!activeHousehold) return;
    const link = inviteCode
      ? `${window.location.origin}/join?code=${inviteCode}`
      : `${window.location.origin}/join`;
    const markCopied = () => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(markCopied).catch(() => {
        // Fallback for denied clipboard permission: legacy execCommand path
        try {
          const ta = document.createElement('textarea');
          ta.value = link;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          markCopied();
        } catch {
          setCopiedLink(false);
        }
      });
    } else {
      markCopied();
    }
  };

  return (
    <div className="flex flex-col gap-7 animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="heading-lg text-[var(--text-primary)] flex items-center gap-2.5">
            <div className="tab-icon-box">
              <Users />
            </div>
            <span>Family & Household Entities</span>
          </h2>
          <p className="text-[12px] text-[var(--text-muted)] mt-1.5 ml-[44px]">
            Create shared groups to view joint account balances, track household budgets, and collaborate on remarks.
          </p>
        </div>

        <button
          onClick={() => setIsCreatingHousehold(!isCreatingHousehold)}
          className="btn-primary"
        >
          {isCreatingHousehold ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          <span>{isCreatingHousehold ? 'Cancel' : 'Create New Entity'}</span>
        </button>
      </div>

      {/* Create Household Modal Form */}
      {isCreatingHousehold && (
        <form onSubmit={handleCreateNew} className="inline-action-panel p-5 rounded-2xl glass-card border border-[var(--border-accent)] flex flex-col gap-4 animate-scale-in shadow-xl">
          <h3 className="heading-md text-[var(--text-primary)]">Create New Entity / Household Group</h3>
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <input
              type="text"
              placeholder="e.g. Kapopara Family Ledger, Joint House Budget"
              value={newHouseholdName}
              onChange={(e) => setNewHouseholdName(e.target.value)}
              required
              className="input-field text-xs flex-1"
            />
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="submit"
                className="btn-primary"
              >
                Create
              </button>
              <button
                type="button"
                onClick={() => setIsCreatingHousehold(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Active Household Overview */}
      {activeHousehold && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Members List */}
          <div className="family-members-card lg:col-span-2 p-6 rounded-2xl glass-card border border-[var(--border-primary)] flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="heading-md text-[var(--text-primary)]">{activeHousehold.name}</h3>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {activeHousehold.members.length} members with shared ledger permissions
                </p>
              </div>

              <button
                onClick={copyInviteLink}
                className="btn-secondary"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedLink ? 'Link Copied!' : 'Copy Invite Link'}</span>
              </button>
            </div>

            {/* Members List */}
            <div>
              <div className="member-list-head">
                <span>Member</span>
                <span>Role</span>
              </div>
              <div className="divide-y divide-[var(--border-primary)]">
              {activeHousehold.members.map((member) => {
                const role = ROLE_META[member.role];
                const RoleIcon = role.Icon;
                return (
                <div key={member.id} className="family-member-row py-3.5 flex items-center justify-between gap-4 group">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center font-bold text-[11px] text-[var(--text-primary)] shadow-md transition-transform duration-200 group-hover:scale-105">
                      {member.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-[12px] font-bold text-[var(--text-primary)]">{member.name}</h4>
                        {member.userId === user.id && (
                          <span className="badge badge-indigo text-[9px]">You</span>
                        )}
                      </div>
                      <p className="text-[10.5px] text-[var(--text-muted)] mt-0.5">{member.email}</p>
                    </div>
                  </div>

                  <div className="member-meta">
                    <span className={`role-chip role-chip--${member.role}`} title={role.hint}>
                      <RoleIcon />
                      <span>{role.label}</span>
                    </span>

                    <span className="member-action-slot">
                      {member.role !== 'owner' && (
                        <button
                          onClick={() => onRemoveMember(activeHousehold.id, member.id)}
                          className="member-remove"
                          title="Remove member"
                          aria-label={`Remove ${member.name}`}
                        >
                          <Trash2 />
                        </button>
                      )}
                    </span>
                  </div>
                </div>
                );
              })}
              </div>
            </div>
          </div>

          {/* Right 1 Col: Invite Form */}
          <div className="family-invite-card p-6 rounded-2xl glass-card border border-[var(--border-primary)] flex flex-col justify-between gap-4">
            <div>
              <h3 className="heading-md text-[var(--text-primary)] mb-1">Invite Family Member</h3>
              <p className="text-[11px] text-[var(--text-muted)] mb-5">
                Grant view or edit access to accounts in this entity.
              </p>

              <form onSubmit={handleInvite} className="flex flex-col gap-3 text-xs">
                <div>
                  <label className="block text-[var(--text-secondary)] font-medium mb-1.5">Email Address</label>
                  <input
                    type="email"
                    placeholder="family.member@gmail.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    required
                    className="input-field text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-medium mb-1.5">Role &amp; Permission</label>
                  <Dropdown
                    ariaLabel="Role and permission"
                    value={inviteRole}
                    onChange={(v) => setInviteRole(v as HouseholdRole)}
                    options={[
                      { value: 'member', label: 'Member', hint: 'Edit & add rows' },
                      { value: 'admin', label: 'Admin', hint: 'Manage accounts' },
                      { value: 'viewer', label: 'Viewer', hint: 'Read-only' },
                    ]}
                  />
                </div>

                <button
                  type="submit"
                  className="btn-primary w-full mt-2"
                >
                  Send Invitation
                </button>
              </form>
            </div>

            <div className="family-invite-tip p-3 rounded-xl bg-[var(--bg-surface-0)] border border-[var(--border-primary)] text-[10.5px] text-[var(--text-muted)] leading-relaxed flex items-start gap-2">
              <Lightbulb className="h-3.5 w-3.5 text-[var(--accent-indigo)] shrink-0 mt-[1px]" />
              <span>Members with <strong className="text-[var(--text-secondary)]">Viewer</strong> role can inspect monthly household finances without editing figures.</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
