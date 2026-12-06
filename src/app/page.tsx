'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { Header } from '@/components/Header';
import { Sidebar, ActiveTab } from '@/components/Sidebar';
import { DashboardOverview } from '@/components/DashboardOverview';
import { TransactionLedger } from '@/components/TransactionLedger';
import { BankAccountsManager } from '@/components/BankAccountsManager';
import { InsightsAnalytics } from '@/components/InsightsAnalytics';
import { EmailConnectManager } from '@/components/EmailConnectManager';
import { FamilyHouseholdManager } from '@/components/FamilyHouseholdManager';
import { StatementUploadModal } from '@/components/StatementUploadModal';
import { SettingsModal } from '@/components/SettingsModal';
import { AuthModal } from '@/components/AuthModal';
import { AuthScreen } from '@/components/AuthScreen';

import {
  UserProfile,
  BankAccount,
  Transaction,
  Household,
  GmailConnection,
  SyncLog,
  HouseholdRole,
  StatementProcessResult,
} from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import {
  loadWorkspace,
  updateProfile,
  createAccount,
  updateAccount,
  deleteAccount,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  createHousehold,
  inviteMember,
  removeMember,
  addConnection,
  deleteConnection,
  type AccountPayload,
  type Workspace,
} from '@/lib/supabase/workspace';
import { formatDate } from '@/lib/utils';
import { History, CheckCircle2, AlertTriangle, AlertCircle, Mail, FileText, Layers, Loader2, RefreshCw } from 'lucide-react';
import { InAppConfirm, InAppToast, FeedbackTone } from '@/components/InAppFeedback';

const NAV_TABS: ActiveTab[] = ['overview', 'ledger', 'accounts', 'emails', 'household', 'sync_logs'];

function BootScreen({ label }: { label: string }) {
  return (
    <div className="app-shell min-h-screen flex items-center justify-center bg-[var(--bg-app)] text-[var(--text-primary)]">
      <div className="flex flex-col items-center gap-4">
        <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
          <Loader2 className="h-6 w-6 text-white animate-spin" />
        </div>
        <p className="text-[12px] text-[var(--text-muted)]">{label}</p>
      </div>
    </div>
  );
}

export default function Home() {
  const supabaseRef = useRef<SupabaseClient | null>(null);
  const getSupabase = useCallback((): SupabaseClient => {
    if (!supabaseRef.current) supabaseRef.current = createClient();
    return supabaseRef.current;
  }, []);

  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  const [user, setUser] = useState<UserProfile | null>(null);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [accounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [gmailConnections, setGmailConnections] = useState<GmailConnection[]>([]);
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([]);
  const [lastInvite, setLastInvite] = useState<{ householdId: string; code: string } | null>(null);

  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: FeedbackTone } | null>(null);
  const [pendingAccountDelete, setPendingAccountDelete] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: FeedbackTone = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ message, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4600);
  }, []);

  // Land back on the Google panel after the OAuth redirect and report the result.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get('google');
    if (!result) return;

    window.history.replaceState({}, '', window.location.pathname);
    const timer = window.setTimeout(() => {
      setActiveTab('emails');
      if (result === 'connected') {
        showToast('Google connected. Gmail and Drive are ready to check.', 'success');
      } else {
        showToast(`Google connection failed: ${params.get('reason') || 'unknown error'}`, 'error');
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, [showToast]);

  const applyWorkspace = useCallback((workspace: Workspace) => {
    setUser(workspace.user);
    setHouseholds(workspace.households);
    setBankAccounts(workspace.accounts);
    setTransactions(workspace.transactions);
    setGmailConnections(workspace.connections);
    setSyncLogs(workspace.syncLogs);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    const workspace = await loadWorkspace(getSupabase());
    if (workspace) applyWorkspace(workspace);
  }, [applyWorkspace, getSupabase]);

  // Supabase auth session (cookie-backed) + subscription.
  useEffect(() => {
    const supabase = getSupabase();
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setAuthReady(true);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setUser(null);
        setHouseholds([]);
        setBankAccounts([]);
        setTransactions([]);
        setGmailConnections([]);
        setSyncLogs([]);
        setLastInvite(null);
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [getSupabase]);

  // Load the ledger whenever a session appears.
  useEffect(() => {
    if (!authReady || !session) return;

    let active = true;

    const load = async () => {
      setIsLoading(true);
      setLoadError(null);

      try {
        const workspace = await loadWorkspace(getSupabase());
        if (active && workspace) applyWorkspace(workspace);
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : 'Could not load your ledger.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, [authReady, session, applyWorkspace, getSupabase]);

  // Keyboard shortcuts: 1–6 jump between tabs (ignored while typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      const idx = Number(e.key);
      if (!Number.isInteger(idx) || idx < 1 || idx > NAV_TABS.length) return;
      setActiveTab(NAV_TABS[idx - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const activeHousehold = households.find((h) => h.id === user?.activeHouseholdId) || households[0] || null;

  /** Runs a mutation, reloads the workspace and reports failures with a toast. */
  const runMutation = useCallback(
    async (action: () => Promise<void>, successMessage?: string) => {
      try {
        await action();
        await refreshWorkspace();
        if (successMessage) showToast(successMessage, 'success');
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Something went wrong.', 'error');
        throw error;
      }
    },
    [refreshWorkspace, showToast]
  );

  const handleUpdateUser = async (updatedUser: UserProfile) => {
    await runMutation(
      () =>
        updateProfile(getSupabase(), {
          name: updatedUser.name,
          baseCurrency: updatedUser.baseCurrency,
          currencySymbol: updatedUser.currencySymbol,
          dateFormat: updatedUser.dateFormat,
        }),
      'Preferences saved.'
    );
  };

  const handleSelectHousehold = async (householdId: string) => {
    await runMutation(() => updateProfile(getSupabase(), { activeHouseholdId: householdId }));
  };

  const handleAddTransaction = async (newTxn: Partial<Transaction>) => {
    await runMutation(() => createTransaction(getSupabase(), newTxn).then(() => undefined), 'Transaction added.');
  };

  const handleUpdateTransaction = async (updatedTxn: Transaction) => {
    await runMutation(() => updateTransaction(getSupabase(), updatedTxn));
  };

  const handleDeleteTransaction = async (txnId: string) => {
    await runMutation(() => deleteTransaction(getSupabase(), txnId));
  };

  const handleAddAccount = async (newAcc: Partial<BankAccount>) => {
    if (!user) return;
    const payload: AccountPayload = {
      bankName: newAcc.bankName || 'New Bank',
      accountNumberMask: newAcc.accountNumberMask || 'XXXX-XXXX-0000',
      accountType: newAcc.accountType || 'savings',
      ifscCode: newAcc.ifscCode || '',
      isCreditCard: Boolean(newAcc.isCreditCard),
      autoSweepEnabled: Boolean(newAcc.autoSweepEnabled),
      isShared: newAcc.isShared !== undefined ? newAcc.isShared : true,
      currentBalance: newAcc.currentBalance ?? 0,
      sweepBalance: newAcc.sweepBalance ?? 0,
      color: newAcc.color || '#4F46E5',
      pdfPassword: newAcc.pdfPassword?.trim() || undefined,
      householdId: newAcc.householdId !== undefined ? newAcc.householdId : user.activeHouseholdId ?? null,
    };

    await runMutation(
      () => createAccount(payload).then(() => undefined),
      `${payload.bankName} was added to your ledger.`
    );
  };

  const handleUpdateAccount = async (updatedAcc: BankAccount) => {
    await runMutation(
      () =>
        updateAccount(updatedAcc.id, {
          bankName: updatedAcc.bankName,
          accountNumberMask: updatedAcc.accountNumberMask,
          accountType: updatedAcc.accountType,
          ifscCode: updatedAcc.ifscCode || '',
          isCreditCard: updatedAcc.isCreditCard,
          autoSweepEnabled: updatedAcc.autoSweepEnabled,
          isShared: updatedAcc.isShared,
          currentBalance: updatedAcc.currentBalance,
          sweepBalance: updatedAcc.sweepBalance ?? 0,
          color: updatedAcc.color,
          householdId: updatedAcc.householdId ?? null,
          pdfPassword: updatedAcc.pdfPassword?.trim() || undefined,
        }).then(() => undefined),
      `${updatedAcc.bankName} updated.`
    );
  };

  const handleDeleteAccount = (accId: string) => setPendingAccountDelete(accId);

  const confirmDeleteAccount = async () => {
    if (!pendingAccountDelete) return;
    const target = accounts.find((a) => a.id === pendingAccountDelete);
    const id = pendingAccountDelete;
    setPendingAccountDelete(null);

    await runMutation(
      () => deleteAccount(getSupabase(), id),
      target ? `${target.bankName} and its linked transactions were deleted.` : 'Bank account deleted.'
    );
  };

  const handleStatementProcessed = async (result: StatementProcessResult) => {
    await refreshWorkspace();
    showToast(result.message, result.success ? 'success' : 'error');
  };

  const handleAddConnection = async (conn: Partial<GmailConnection> & { appPassword?: string }) => {
    const email = (conn.emailAddress || '').trim().toLowerCase();
    if (!email) {
      showToast('Enter an email address to connect.', 'error');
      return;
    }

    await runMutation(
      async () => {
        await addConnection(getSupabase(), {
          emailAddress: email,
          provider: conn.provider || 'gmail_app_password',
          appPassword: conn.appPassword,
        });
      },
      `${email} is connected.`
    );
  };

  const handleDeleteConnection = async (id: string) => {
    await runMutation(() => deleteConnection(getSupabase(), id), 'Inbox disconnected.');
  };

  const handleSyncConnection = async (id: string, opts?: { silent?: boolean }): Promise<boolean> => {
    const target = gmailConnections.find((c) => c.id === id);
    if (!target) return false;

    try {
      const res = await fetch('/api/email/scan-inbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionId: id, emailAddress: target.emailAddress }),
      });
      const data = await res.json();
      await refreshWorkspace();

      if (!opts?.silent) {
        showToast(data.message || 'Inbox scan finished.', data.configured === false ? 'info' : 'success');
      }
      return res.ok;
    } catch (error) {
      if (!opts?.silent) {
        showToast(`Sync failed: ${error instanceof Error ? error.message : 'network error'}`, 'error');
      }
      return false;
    }
  };

  const handleSyncAll = async () => {
    if (gmailConnections.length === 0) {
      showToast('Connect at least one inbox before running a sync.', 'info');
      setActiveTab('emails');
      return;
    }

    setIsSyncing(true);
    let ok = 0;
    for (const conn of gmailConnections) {
      if (await handleSyncConnection(conn.id, { silent: true })) ok += 1;
    }
    setIsSyncing(false);
    showToast(
      `Scanned ${ok}/${gmailConnections.length} inboxes.`,
      ok === gmailConnections.length ? 'info' : 'error'
    );
  };

  const handleCreateHousehold = async (name: string) => {
    await runMutation(() => createHousehold(getSupabase(), name).then(() => undefined), `${name} was created.`);
  };

  const handleInviteMember = async (householdId: string, email: string, role: HouseholdRole) => {
    const normalized = email.trim().toLowerCase();
    try {
      const code = await inviteMember(getSupabase(), householdId, normalized, role);
      setLastInvite({ householdId, code });
      await refreshWorkspace();
      showToast(`Invitation for ${normalized} created. Share the invite link.`, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not create the invitation.', 'error');
    }
  };

  const handleRemoveMember = async (householdId: string, memberId: string) => {
    const target = households.find((h) => h.id === householdId);
    const member = target?.members.find((m) => m.id === memberId);
    if (member?.role === 'owner') {
      showToast('The household owner cannot be removed.', 'error');
      return;
    }

    await runMutation(
      () => removeMember(getSupabase(), memberId),
      member ? `${member.name} was removed from ${target?.name}.` : 'Member removed.'
    );
  };

  const handleSignOut = () => {
    setUser(null);
    setHouseholds([]);
    setBankAccounts([]);
    setTransactions([]);
    setGmailConnections([]);
    setSyncLogs([]);
    setLastInvite(null);
  };

  if (!authReady) return <BootScreen label="Connecting to Supabase…" />;

  if (!session) {
    return <AuthScreen />;
  }

  if (isLoading && !user) return <BootScreen label="Loading your ledger…" />;

  if (loadError) {
    return (
      <div className="app-shell min-h-screen flex items-center justify-center p-6">
        <div className="glass-elevated rounded-3xl max-w-md w-full p-6 flex flex-col gap-4 text-xs">
          <div className="p-4 rounded-xl border bg-[var(--debit-bg)] border-[var(--debit-border)] text-rose-300 flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
          <button
            className="btn-primary w-full"
            onClick={() => {
              setLoadError(null);
              setIsLoading(true);
              refreshWorkspace()
                .catch((error: unknown) =>
                  setLoadError(error instanceof Error ? error.message : 'Could not load your ledger.')
                )
                .finally(() => setIsLoading(false));
            }}
          >
            <RefreshCw className="h-4 w-4" />
            <span>Retry</span>
          </button>
          <button className="btn-secondary w-full" onClick={() => getSupabase().auth.signOut()}>
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="app-shell min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] flex flex-col">
      <Header
        user={user}
        households={households}
        activeHousehold={activeHousehold}
        onSelectHousehold={handleSelectHousehold}
        onOpenSettings={() => setIsSettingsModalOpen(true)}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        onOpenUpload={() => setIsUploadModalOpen(true)}
        onSyncAll={handleSyncAll}
        isSyncing={isSyncing}
      />

      <div className="flex-1 flex flex-col lg:flex-row relative">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          accountsCount={accounts.length}
          transactionsCount={transactions.length}
          connectedEmailsCount={gmailConnections.length}
          householdMembersCount={activeHousehold?.members.length || 0}
        />

        <main className="flex-1 p-6 lg:p-8 w-full overflow-y-auto min-h-[calc(100vh-60px)]">
          {activeTab === 'overview' && (
            <DashboardOverview
              user={user}
              accounts={accounts}
              transactions={transactions}
              activeHousehold={activeHousehold}
              onOpenUpload={() => setIsUploadModalOpen(true)}
              onOpenAddAccount={() => {
                setActiveTab('accounts');
              }}
              onViewLedger={() => setActiveTab('ledger')}
            />
          )}

          {activeTab === 'ledger' && (
            <TransactionLedger
              user={user}
              accounts={accounts}
              transactions={transactions}
              onUpdateTransaction={handleUpdateTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onAddTransaction={handleAddTransaction}
              onOpenUpload={() => setIsUploadModalOpen(true)}
            />
          )}

          {activeTab === 'analytics' && (
            <InsightsAnalytics user={user} transactions={transactions} accounts={accounts} />
          )}

          {activeTab === 'accounts' && (
            <BankAccountsManager
              user={user}
              accounts={accounts}
              onAddAccount={handleAddAccount}
              onUpdateAccount={handleUpdateAccount}
              onDeleteAccount={handleDeleteAccount}
            />
          )}

          {activeTab === 'emails' && (
            <EmailConnectManager
              connections={gmailConnections}
              onAddConnection={handleAddConnection}
              onDeleteConnection={handleDeleteConnection}
              onSyncConnection={handleSyncConnection}
              isSyncing={isSyncing}
            />
          )}

          {activeTab === 'household' && (
            <FamilyHouseholdManager
              user={user}
              households={households}
              activeHousehold={activeHousehold}
              inviteCode={lastInvite && lastInvite.householdId === activeHousehold?.id ? lastInvite.code : null}
              onSelectHousehold={handleSelectHousehold}
              onCreateHousehold={handleCreateHousehold}
              onInviteMember={handleInviteMember}
              onRemoveMember={handleRemoveMember}
            />
          )}

          {activeTab === 'sync_logs' && (
            <div className="flex flex-col gap-6 animate-fade-in-up">
              <div>
                <h2 className="heading-lg text-[var(--text-primary)] flex items-center gap-2.5">
                  <div className="tab-icon-box">
                    <History />
                  </div>
                  <span>Sync Activity &amp; Audit Logs</span>
                </h2>
                <p className="text-[12px] text-[var(--text-muted)] mt-1">
                  Audit trail of statement discoveries, AI parsing runs, and daily scheduled syncs.
                </p>
              </div>

              <div className="activity-summary-grid">
                <div className="activity-summary-card activity-summary-blue">
                  <span>Sync status</span>
                  <strong>Active</strong>
                  <small>Daily background scan enabled</small>
                </div>
                <div className="activity-summary-card activity-summary-teal">
                  <span>Connected inboxes</span>
                  <strong>{gmailConnections.length}</strong>
                  <small>Ready for statement discovery</small>
                </div>
                <div className="activity-summary-card activity-summary-amber">
                  <span>Audit entries</span>
                  <strong>{syncLogs.length}</strong>
                  <small>Imports and sync events recorded</small>
                </div>
              </div>

              <div className="activity-log-card p-6 rounded-2xl glass-card flex flex-col gap-3">
                {syncLogs.length === 0 ? (
                  <div className="activity-empty-state">
                    <div className="activity-empty-icon">
                      <History className="h-5 w-5" />
                    </div>
                    <h3>No sync activity yet</h3>
                    <p>Your statement imports, inbox scans, and scheduled syncs will appear here.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-primary)]">
                    {syncLogs.map((log) => (
                      <div key={log.id} className="sync-log-row flex items-start justify-between gap-4 text-xs">
                        <div className="flex items-start gap-3.5 min-w-0">
                          <div
                            className={`sync-log-icon ${
                              log.status === 'success'
                                ? 'sync-log-icon-success'
                                : log.status === 'warning'
                                ? 'sync-log-icon-warning'
                                : 'sync-log-icon-error'
                            }`}
                          >
                            {log.status === 'success' ? (
                              <CheckCircle2 className="h-4 w-4" />
                            ) : log.status === 'warning' ? (
                              <AlertTriangle className="h-4 w-4" />
                            ) : (
                              <AlertCircle className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--text-primary)] leading-snug">{log.message}</p>
                            <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                              <span className="sync-log-source">
                                <Mail className="h-3 w-3" />
                                {log.emailAddress}
                              </span>
                              <span className="text-[var(--border-secondary)]">·</span>
                              <span className="text-[10.5px] text-[var(--text-muted)]">
                                {formatDate(log.timestamp.split('T')[0])} at{' '}
                                {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 mt-2">
                              <span className="sync-log-stat">
                                <FileText className="h-3 w-3" />
                                {log.statementsFound} statement{log.statementsFound === 1 ? '' : 's'}
                              </span>
                              <span className="sync-log-stat">
                                <Layers className="h-3 w-3" />
                                {log.transactionsExtracted} transaction{log.transactionsExtracted === 1 ? '' : 's'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <span
                          className={`badge sync-log-status ${
                            log.status === 'success'
                              ? 'badge-emerald'
                              : log.status === 'warning'
                              ? 'badge-amber'
                              : 'badge-rose'
                          } text-[10px]`}
                        >
                          {log.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      <StatementUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        accounts={accounts}
        onProcessed={handleStatementProcessed}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        user={user}
        onSaveUser={handleUpdateUser}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        user={user}
        onSignedOut={handleSignOut}
        dismissible
      />

      {toast && <InAppToast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}

      {pendingAccountDelete && (
        <InAppConfirm
          title="Delete this account?"
          message="This will also remove every transaction linked to the account. This action cannot be undone."
          confirmLabel="Delete Account"
          onConfirm={confirmDeleteAccount}
          onCancel={() => setPendingAccountDelete(null)}
        />
      )}
    </div>
  );
}
