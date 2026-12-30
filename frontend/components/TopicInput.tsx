'use client';

import { useState, type KeyboardEvent } from 'react';
import { X, Plus } from 'lucide-react';

type TopicInputProps = {
  id: string;
  label: string;
  placeholder: string;
  values: string[];
  onChange: (next: string[]) => void;
  hint?: string;
  error?: string;
};

export function TopicInput({
  id,
  label,
  placeholder,
  values,
  onChange,
  hint,
  error,
}: TopicInputProps) {
  const [draft, setDraft] = useState('');

  const addTag = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    if (!values.some((v) => v.toLowerCase() === clean.toLowerCase())) {
      onChange([...values, clean]);
    }
    setDraft('');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(draft);
    } else if (e.key === 'Backspace' && !draft && values.length > 0) {
      onChange(values.slice(0, -1));
    }
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[13px] font-medium text-[var(--ink-soft)]">
        {label}
      </label>
      <div
        className={`flex flex-wrap items-center gap-2 rounded-[var(--radius-m)] bg-[var(--paper)] px-3 py-2 border transition focus-within:border-[var(--pencil)] ${
          error ? 'border-[#B3261E]' : 'border-[var(--line)] hover:border-[var(--ink-soft)]/50'
        }`}
      >
        {values.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-s)] bg-[var(--surface)] text-[var(--ink)] px-2.5 py-1 text-xs font-medium border border-[var(--line)] hover:border-[var(--pencil)] transition"
          >
            {tag}
            <button
              type="button"
              onClick={() => onChange(values.filter((v) => v !== tag))}
              aria-label={`Remove ${tag}`}
              className="text-[var(--ink-soft)] hover:text-[var(--ink)] focus:outline-none"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => addTag(draft)}
          placeholder={values.length === 0 ? placeholder : 'Add another…'}
          className="flex-1 min-w-[140px] bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-soft)]/60 focus:outline-none py-0.5"
        />
        {draft.trim() && (
          <button
            type="button"
            onClick={() => addTag(draft)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--pencil)] hover:opacity-80"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        )}
      </div>
      {error ? (
        <p className="text-xs text-[#B3261E]">{error}</p>
      ) : hint ? (
        <p className="text-xs text-[var(--ink-soft)]">{hint}</p>
      ) : null}
    </div>
  );
}
