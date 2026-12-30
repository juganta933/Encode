'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { Rejected } from '@/lib/types';
import { formatNumber, formatReasonCode, formatScore } from '@/lib/format';

export function RejectedList({
  rejected,
  onSelect,
}: {
  rejected: Rejected[];
  onSelect: (creator: Rejected) => void;
}) {
  const [open, setOpen] = useState(false);

  if (rejected.length === 0) return null;

  return (
    <section className="sketch-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full px-5 sm:px-6 py-4 flex items-center justify-between text-left hover:bg-[var(--surface)] transition"
      >
        <div>
          <h2 className="font-serif font-semibold text-xl text-[var(--ink)]">
            Rejected creators ({rejected.length})
          </h2>
          <p className="text-xs text-[var(--ink-soft)]">
            Creators excluded by safety, trust, fit, or manager rules.
          </p>
        </div>
        {open ? (
          <ChevronUp className="w-5 h-5 text-[var(--ink-soft)]" />
        ) : (
          <ChevronDown className="w-5 h-5 text-[var(--ink-soft)]" />
        )}
      </button>

      {open && (
        <div className="border-t border-[var(--line)] divide-y divide-[var(--line)]">
          {rejected.map((r) => (
            <button
              key={r.creator_id}
              type="button"
              onClick={() => onSelect(r)}
              className="w-full text-left px-5 sm:px-6 py-3 hover:bg-[var(--surface)] transition flex flex-wrap items-center justify-between gap-2"
            >
              <div>
                <div className="text-sm font-medium text-[var(--ink)]">{r.name}</div>
                <div className="text-xs text-[var(--ink-soft)] tabular-nums">
                  Median {formatNumber(r.predicted_median_views)} views/post · Fit {formatScore(r.fit_score)} · Trust {formatScore(r.trust_score)}
                </div>
              </div>
              <span className="inline-flex items-center rounded-[var(--radius-s)] bg-[#B3261E]/10 text-[#B3261E] px-2.5 py-1 text-xs font-medium">
                {formatReasonCode(r.reason_code)}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
