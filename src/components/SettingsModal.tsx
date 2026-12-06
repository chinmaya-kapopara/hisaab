'use client';

import React, { useState, useEffect } from 'react';
import { X, Check, AlertCircle, SlidersHorizontal } from 'lucide-react';
import { UserProfile } from '@/lib/types';
import { Dropdown } from '@/components/Dropdown';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile;
  onSaveUser: (user: UserProfile) => void;
}

export function SettingsModal({ isOpen, onClose, user, onSaveUser }: SettingsModalProps) {
  const [currencySymbol, setCurrencySymbol] = useState(user.currencySymbol || '₹');
  const [dateFormat, setDateFormat] = useState(user.dateFormat || 'DD/MM/YYYY');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Sync form fields to the latest saved values whenever the modal opens; Esc closes.
  useEffect(() => {
    if (!isOpen) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrencySymbol(user.currencySymbol || '₹');
    setDateFormat(user.dateFormat || 'DD/MM/YYYY');
    setSavedSuccess(false);
    setSaveError(null);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setIsSaving(true);

    try {
      await onSaveUser({
        ...user,
        currencySymbol,
        dateFormat,
      });

      setSavedSuccess(true);
      setTimeout(() => {
        setSavedSuccess(false);
        onClose();
      }, 900);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save your preferences.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card settings-modal w-full max-w-lg glass-elevated rounded-3xl overflow-hidden shadow-2xl flex flex-col animate-scale-in">
        {/* Header */}
        <div className="modal-header p-6 border-b border-[var(--border-primary)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 text-[var(--accent-indigo)] border border-indigo-500/20">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div>
              <h3 className="heading-md text-[var(--text-primary)]">Preferences</h3>
              <p className="text-[11px] text-[var(--text-muted)]">Currency and date display</p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSave} className="modal-body p-6 flex flex-col text-xs">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="settings-label block mb-1.5" htmlFor="settings-currency">
                Currency Symbol
              </label>
              <Dropdown
                ariaLabel="Currency symbol"
                value={currencySymbol}
                onChange={setCurrencySymbol}
                options={[
                  { value: '₹', label: '₹', hint: 'INR · Rupee' },
                  { value: '$', label: '$', hint: 'USD · Dollar' },
                  { value: '€', label: '€', hint: 'EUR · Euro' },
                  { value: '£', label: '£', hint: 'GBP · Pound' },
                  { value: 'AED', label: 'AED', hint: 'Dirham' },
                ]}
              />
            </div>

            <div>
              <label className="settings-label block mb-1.5" htmlFor="settings-dateformat">
                Date Display Format
              </label>
              <Dropdown
                ariaLabel="Date display format"
                value={dateFormat}
                onChange={setDateFormat}
                options={[
                  { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY' },
                  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD' },
                  { value: 'MM/DD/YYYY', label: 'MM/DD/YYYY' },
                ]}
              />
            </div>
          </div>

          {saveError && (
            <div className="settings-test-result settings-test-result-bad border flex items-center gap-2 mt-4">
              <AlertCircle />
              <span>{saveError}</span>
            </div>
          )}

          {/* Save Button */}
          <div className="settings-save-row">
            <button type="submit" disabled={isSaving} className="btn-primary settings-save-btn w-full">
              {savedSuccess ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Saved Successfully!</span>
                </>
              ) : (
                <span>{isSaving ? 'Saving…' : 'Save Preferences'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
