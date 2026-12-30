'use client';

import { useState, type FormEvent } from 'react';
import { Send, MessageSquare, ChevronDown, Loader2 } from 'lucide-react';
import type { ChatMessage } from '@/lib/types';

const SUGGESTIONS = [
  'What if the budget is 6 lakh?',
  'Summarize this plan',
  'Approve this plan',
];

export function ChatPanel({
  messages,
  sending,
  onSend,
}: {
  messages: ChatMessage[];
  sending: boolean;
  onSend: (text: string) => void;
}) {
  const [input, setInput] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setInput('');
    onSend(trimmed);
  };

  const chatBody = (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3.5 border-b border-[var(--line)] flex items-center justify-between">
        <div>
          <h2 className="font-serif font-semibold text-xl text-[var(--ink)]">Ask about this plan</h2>
          <p className="text-[11px] text-[var(--ink-soft)]">
            Try a budget in lakh, a creator name, or &ldquo;approve&rdquo;.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="md:hidden p-1.5 rounded-[var(--radius-s)] hover:bg-[var(--surface)] text-[var(--ink-soft)]"
          aria-label="Close chat"
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[220px] max-h-[420px] md:max-h-[calc(100vh-270px)]">
        {messages.length === 0 ? (
          <div className="space-y-2 pt-2">
            <p className="text-xs text-[var(--ink-soft)]">Suggestions:</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSend(s)}
                  className="text-left text-xs rounded-[var(--radius-s)] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-[var(--ink)] hover:border-[var(--pencil)] hover:text-[var(--pencil)] transition"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-[var(--radius-m)] px-3.5 py-2.5 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[var(--pencil)] text-[var(--paper)] ml-6'
                  : 'bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)] mr-4'
              }`}
            >
              {m.text}
            </div>
          ))
        )}
        {sending && (
          <div className="inline-flex items-center gap-2 text-xs text-[var(--ink-soft)] px-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--pencil)]" />
            Thinking…
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-3 border-t border-[var(--line)] flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask or re-plan…"
          disabled={sending}
          className="flex-1 rounded-[var(--radius-m)] bg-[var(--paper)] border border-[var(--line)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--pencil)]"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send message"
          className="rounded-[var(--radius-m)] bg-[var(--pencil)] p-2.5 text-[var(--paper)] hover:opacity-90 disabled:opacity-50 transition"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );

  return (
    <>
      <aside className="hidden md:block sketch-card overflow-hidden sticky top-20">
        {chatBody}
      </aside>

      <div className="md:hidden fixed bottom-4 right-4 z-40">
        {!mobileOpen && (
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--pencil)] text-[var(--paper)] px-4 py-3 text-sm font-medium shadow-lg"
          >
            <MessageSquare className="w-4 h-4" />
            Ask about plan
          </button>
        )}
      </div>

      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex items-end bg-black/30 backdrop-blur-[2px]">
          <div className="w-full rounded-t-2xl bg-[var(--paper)] border-t border-[var(--line)] max-h-[82vh] overflow-hidden">
            {chatBody}
          </div>
        </div>
      )}
    </>
  );
}
