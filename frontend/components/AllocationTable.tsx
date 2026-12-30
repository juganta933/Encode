'use client';

import { Lock, AlertTriangle } from 'lucide-react';
import type { Allocation } from '@/lib/types';
import { formatCompact, formatInr, formatNumber, formatScore } from '@/lib/format';

export function AllocationTable({
  allocations,
  lockedIds,
  addedIds,
  onSelect,
}: {
  allocations: Allocation[];
  lockedIds: string[];
  addedIds: string[];
  onSelect: (creator: Allocation) => void;
}) {
  const lockedSet = new Set(lockedIds);
  const addedSet = new Set(addedIds);

  return (
    <section className="sketch-card overflow-hidden">
      <div className="px-5 sm:px-6 py-4 border-b border-[var(--line)] flex items-center justify-between">
        <div>
          <h2 className="font-serif font-semibold text-xl sm:text-2xl text-[var(--ink)]">
            Chosen creators
          </h2>
          <p className="text-xs text-[var(--ink-soft)]">
            Click any creator to inspect predicted views per post, flags, or lock/remove them.
          </p>
        </div>
      </div>

      {/* Desktop table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--line)] text-xs font-medium text-[var(--ink-soft)] bg-[var(--surface)]">
              <th className="py-3 px-6">Creator</th>
              <th className="py-3 px-3">Band</th>
              <th className="py-3 px-3 text-right">Posts</th>
              <th className="py-3 px-3 text-right">Cost</th>
              <th className="py-3 px-3 text-right">Predicted views / post</th>
              <th className="py-3 px-3 text-right">Fit</th>
              <th className="py-3 px-6 text-right">Trust</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)] text-sm">
            {allocations.map((a) => (
              <tr
                key={a.creator_id}
                onClick={() => onSelect(a)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(a);
                  }
                }}
                className="hover:bg-[var(--surface)] cursor-pointer transition focus:outline-none focus:bg-[var(--surface)]"
              >
                <td className="py-3.5 px-6">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-[var(--ink)]">{a.name}</span>
                    {lockedSet.has(a.creator_id) && (
                      <span
                        title="Locked by manager"
                        className="inline-flex items-center gap-1 rounded-[var(--radius-s)] bg-[var(--pencil)]/10 text-[var(--pencil)] px-2 py-0.5 text-[11px] font-medium"
                      >
                        <Lock className="w-3 h-3" />
                        Locked
                      </span>
                    )}
                    {addedSet.has(a.creator_id) && (
                      <span className="inline-flex items-center rounded-[var(--radius-s)] bg-[var(--marker)]/70 text-[var(--ink)] px-2 py-0.5 text-[11px] font-medium">
                        Added
                      </span>
                    )}
                    {a.flags.length > 0 && (
                      <AlertTriangle className="w-3.5 h-3.5 text-[#A65F00]" aria-label="Has warnings" />
                    )}
                  </div>
                  <div className="text-xs text-[var(--ink-soft)] tabular-nums">
                    {formatCompact(a.followers)} followers
                  </div>
                </td>
                <td className="py-3.5 px-3 capitalize text-[var(--ink-soft)]">{a.band}</td>
                <td className="py-3.5 px-3 text-right tabular-nums">{a.posts}</td>
                <td className="py-3.5 px-3 text-right tabular-nums font-medium">{formatInr(a.cost_inr)}</td>
                <td className="py-3.5 px-3 text-right tabular-nums">
                  {formatNumber(a.views_per_post.median)}
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums">{formatScore(a.fit_score)}</td>
                <td className="py-3.5 px-6 text-right tabular-nums">{formatScore(a.trust_score)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked cards */}
      <div className="md:hidden divide-y divide-[var(--line)]">
        {allocations.map((a) => (
          <button
            key={a.creator_id}
            type="button"
            onClick={() => onSelect(a)}
            className="w-full text-left p-4 hover:bg-[var(--surface)] transition space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-medium text-[var(--ink)]">{a.name}</div>
              <div className="font-semibold tabular-nums text-[var(--ink)]">{formatInr(a.cost_inr)}</div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ink-soft)] tabular-nums">
              <span className="capitalize">{a.band}</span>
              <span>{a.posts} post{a.posts > 1 ? 's' : ''}</span>
              <span>{formatNumber(a.views_per_post.median)} views/post</span>
              <span>Fit {formatScore(a.fit_score)}</span>
              <span>Trust {formatScore(a.trust_score)}</span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
