'use client';

import { useEffect } from 'react';
import { X, Lock, Unlock, Trash2, AlertTriangle, Loader2 } from 'lucide-react';
import type { Allocation, Rejected } from '@/lib/types';
import { formatCompact, formatInr, formatNumber, formatReasonCode, formatScore } from '@/lib/format';

function isAllocation(c: Allocation | Rejected): c is Allocation {
  return 'posts' in c;
}

export function CreatorDrawer({
  creator,
  isLocked,
  isDecided,
  busy,
  onClose,
  onToggleLock,
  onRemove,
}: {
  creator: Allocation | Rejected | null;
  isLocked: boolean;
  isDecided: boolean;
  busy: boolean;
  onClose: () => void;
  onToggleLock: (creatorId: string) => void;
  onRemove: (creatorId: string) => void;
}) {
  useEffect(() => {
    if (!creator) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [creator, onClose]);

  if (!creator) return null;

  const allocated = isAllocation(creator);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Creator details for ${creator.name}`}
        className="w-full max-w-md h-full overflow-y-auto p-6 bg-[var(--paper)] border-l border-[var(--line)] shadow-xl flex flex-col justify-between gap-6"
      >
        <div className="space-y-6">
          <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] pb-4">
            <div>
              <h3 className="font-serif font-semibold text-2xl text-[var(--ink)]">{creator.name}</h3>
              {allocated ? (
                <p className="text-xs text-[var(--ink-soft)] capitalize mt-0.5">
                  {creator.band} · {formatCompact(creator.followers)} followers
                </p>
              ) : (
                <span className="inline-block mt-1 rounded-[var(--radius-s)] bg-[#B3261E]/10 text-[#B3261E] px-2.5 py-0.5 text-xs font-medium">
                  {formatReasonCode(creator.reason_code)}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="p-1.5 rounded-[var(--radius-s)] hover:bg-[var(--surface)] text-[var(--ink-soft)] hover:text-[var(--ink)] transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {allocated ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="sketch-surface p-3.5">
                <div className="text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">Allocation</div>
                <div className="text-lg font-semibold tabular-nums mt-0.5 text-[var(--ink)]">
                  {formatInr(creator.cost_inr)}
                </div>
                <div className="text-xs text-[var(--ink-soft)]">
                  {creator.posts} post{creator.posts > 1 ? 's' : ''} @ {formatInr(creator.price_per_post_inr)}
                </div>
              </div>
              <div className="sketch-surface p-3.5">
                <div className="text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">Scores</div>
                <div className="text-sm font-medium tabular-nums mt-1 text-[var(--ink)]">
                  Fit: {formatScore(creator.fit_score)}
                </div>
                <div className="text-sm font-medium tabular-nums text-[var(--ink)]">
                  Trust: {formatScore(creator.trust_score)}
                </div>
              </div>
            </div>
          ) : (
            <div className="sketch-surface p-4 space-y-1 text-sm tabular-nums text-[var(--ink)]">
              <div>Predicted median views per post: {formatNumber(creator.predicted_median_views)}</div>
              <div>Fit score: {formatScore(creator.fit_score)}</div>
              <div>Trust score: {formatScore(creator.trust_score)}</div>
            </div>
          )}

          {allocated && (
            <div className="space-y-2">
              <h4 className="text-xs font-medium uppercase tracking-wider text-[var(--ink-soft)]">
                Predicted views per post
              </h4>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="sketch-surface p-3">
                  <div className="text-[11px] text-[var(--ink-soft)]">Low</div>
                  <div className="text-sm font-semibold tabular-nums mt-0.5 text-[var(--ink)]">
                    {formatNumber(creator.views_per_post.low)}
                  </div>
                </div>
                <div className="rounded-[var(--radius-m)] bg-[var(--pencil)]/10 border border-[var(--pencil)]/40 p-3">
                  <div className="text-[11px] text-[var(--pencil)] font-medium">Median</div>
                  <div className="text-sm font-semibold tabular-nums text-[var(--pencil)] mt-0.5">
                    {formatNumber(creator.views_per_post.median)}
                  </div>
                </div>
                <div className="sketch-surface p-3">
                  <div className="text-[11px] text-[var(--ink-soft)]">High</div>
                  <div className="text-sm font-semibold tabular-nums mt-0.5 text-[var(--ink)]">
                    {formatNumber(creator.views_per_post.high)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {allocated && creator.flags.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-medium uppercase tracking-wider text-[#A65F00]">
                Audit warnings
              </h4>
              <div className="space-y-2">
                {creator.flags.map((f, idx) => (
                  <div
                    key={idx}
                    className="rounded-[var(--radius-m)] border border-[#A65F00]/30 bg-[#A65F00]/5 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center gap-1.5 font-medium text-[#A65F00]">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{f.type} ({f.severity})</span>
                    </div>
                    <p className="text-[var(--ink)]">{f.detail}</p>
                    {f.evidence_post_ids.length > 0 && (
                      <p className="text-[var(--ink-soft)]">
                        Posts: {f.evidence_post_ids.join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {allocated && !isDecided && (
          <div className="border-t border-[var(--line)] pt-4 flex items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => onToggleLock(creator.creator_id)}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-[var(--radius-m)] border border-[var(--pencil)] text-[var(--pencil)] px-4 h-10 text-sm font-medium hover:bg-[var(--pencil)]/10 disabled:opacity-50 transition"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : isLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              {isLocked ? 'Unlock' : 'Lock creator'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onRemove(creator.creator_id)}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-[var(--radius-m)] border border-[#B3261E]/40 text-[#B3261E] px-4 h-10 text-sm font-medium hover:bg-[#B3261E]/5 disabled:opacity-50 transition"
            >
              <Trash2 className="w-4 h-4" />
              Remove
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
