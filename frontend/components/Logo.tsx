import Link from 'next/link';

export function Logo({ subtitle }: { subtitle?: string }) {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5 sm:gap-3 group focus:outline-none min-w-0">
      <div className="w-9 h-9 shrink-0 rounded-[var(--radius-m)] border border-[var(--line)] bg-[var(--surface)] flex items-center justify-center group-hover:border-[var(--pencil)] transition">
        <svg width="22" height="22" viewBox="0 0 100 100" fill="none" aria-hidden="true">
          <path
            d="M50 12 L80 48 L66 78 H34 L20 48 Z"
            fill="var(--pencil)"
            stroke="var(--pencil)"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <circle cx="50" cy="56" r="6" fill="var(--paper)" />
          <path
            d="M35 88 H65"
            stroke="var(--pencil)"
            strokeWidth="6"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <div className="min-w-0">
        <div className="font-serif font-semibold text-lg sm:text-xl leading-none tracking-tight text-[var(--ink)] group-hover:text-[var(--pencil)] transition whitespace-nowrap">
          Spend It Right
        </div>
        {subtitle && (
          <div className="text-[11px] sm:text-xs text-[var(--ink-soft)] mt-0.5 truncate">{subtitle}</div>
        )}
      </div>
    </Link>
  );
}
