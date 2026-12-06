'use client';

import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type FeedbackTone = 'success' | 'error' | 'info';

export function InAppToast({
  message,
  tone = 'info',
  onClose,
}: {
  message: string;
  tone?: FeedbackTone;
  onClose: () => void;
}) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'error' ? AlertCircle : Info;

  return (
    <div className={`app-toast app-toast-${tone}`} role="status">
      <Icon className="h-4 w-4 shrink-0" />
      <span>{message}</span>
      <button type="button" onClick={onClose} aria-label="Dismiss notification">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function InAppConfirm({
  title,
  message,
  confirmLabel = 'Confirm',
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  // Escape cancels the dialog
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="modal-backdrop app-confirm-backdrop">
      <div className="app-confirm-card" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <div className="app-confirm-icon"><AlertCircle className="h-5 w-5" /></div>
        <h3 id="confirm-title">{title}</h3>
        <p>{message}</p>
        <div className="app-confirm-actions">
          <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn-danger" onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
