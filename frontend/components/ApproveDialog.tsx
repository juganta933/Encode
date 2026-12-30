'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck, X, Loader2 } from 'lucide-react';
import { formatInr } from '@/lib/format';

export function ApproveDialog({
  open,
  decision,
  spentInr,
  creatorCount,
  submitting,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  decision: 'approved' | 'rejected';
  spentInr: number;
  creatorCount: number;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: (email?: string) => void;
}) {
  const [email, setEmail] = useState('');
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onCancel]);

  if (!open) return null;

  const isApprove = decision === 'approved';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="approve-dialog-title"
        className="rounded-[var(--radius-m)] bg-[var(--paper)] border border-[var(--line)] shadow-xl max-w-md w-full p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-[var(--radius-m)] flex items-center justify-center ${
                isApprove ? 'bg-[var(--pencil)]/10 text-[var(--pencil)]' : 'bg-[#B3261E]/10 text-[#B3261E]'
              }`}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 id="approve-dialog-title" className="font-serif font-semibold text-2xl text-[var(--ink)]">
              {isApprove ? 'Approve this plan?' : 'Reject this plan?'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="p-1 rounded-[var(--radius-s)] hover:bg-[var(--surface)] text-[var(--ink-soft)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="sketch-surface p-4 space-y-1 text-sm">
          <div className="flex justify-between">
            <span className="text-[var(--ink-soft)]">Total spend</span>
            <span className="font-semibold tabular-nums text-[var(--ink)]">{formatInr(spentInr)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--ink-soft)]">Chosen creators</span>
            <span className="font-semibold tabular-nums text-[var(--ink)]">{creatorCount}</span>
          </div>
        </div>

        {isApprove && (
          <div className="space-y-1.5">
            <label htmlFor="approve-email" className="block text-xs font-medium text-[var(--ink-soft)]">
              Send approved plan to email (optional)
            </label>
            <input
              id="approve-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
              className="w-full rounded-[var(--radius-m)] bg-[var(--paper)] border border-[var(--line)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--pencil)]"
            />
          </div>
        )}

        <p className="text-xs text-[var(--ink-soft)]">
          {isApprove
            ? 'Confirming records your approval. No payment is made from this tool.'
            : 'Confirming marks this plan as rejected. You can still start a new brief.'}
        </p>

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="px-4 h-9 rounded-[var(--radius-m)] border border-[var(--line)] text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface)] transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(email.trim() || undefined)}
            disabled={submitting}
            className={`inline-flex items-center gap-2 px-5 h-9 rounded-[var(--radius-m)] text-sm font-medium text-white transition disabled:opacity-50 ${
              isApprove ? 'bg-[var(--pencil)] hover:opacity-90' : 'bg-[#B3261E] hover:opacity-90'
            }`}
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {submitting ? 'Saving...' : isApprove ? 'Confirm approval' : 'Confirm rejection'}
          </button>
        </div>
      </div>
    </div>
  );
}
