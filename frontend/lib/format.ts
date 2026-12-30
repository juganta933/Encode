export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-IN').format(n);
}

export function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function formatScore(score: number): string {
  return `${Math.round(score * 100)}%`;
}

export function formatReasonCode(code: string): string {
  switch (code) {
    case 'BANNED_BY_MANAGER':
      return 'Removed by manager';
    case 'EXCLUDED_CONTENT':
      return 'Excluded content found';
    case 'LOW_TRUST':
      return 'Low trust score';
    case 'LOW_FIT':
      return 'Low brief fit';
    default:
      return code;
  }
}
