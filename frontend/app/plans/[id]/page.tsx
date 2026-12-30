'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, XCircle, Plus } from 'lucide-react';
import { ApiError, approvePlan, createPlan, getPlan, sendChat } from '@/lib/api';
import type { Allocation, ChatMessage, Plan, Rejected } from '@/lib/types';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { BudgetBar } from '@/components/BudgetBar';
import { AllocationTable } from '@/components/AllocationTable';
import { RejectedList } from '@/components/RejectedList';
import { TrendChart } from '@/components/TrendChart';
import { CreatorDrawer } from '@/components/CreatorDrawer';
import { ChatPanel } from '@/components/ChatPanel';
import { ApproveDialog } from '@/components/ApproveDialog';

const CHAT_STORAGE_KEY = 'spenditright_chat_messages';

export default function PlanPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const planId = params.id;

  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedCreator, setSelectedCreator] = useState<Allocation | Rejected | null>(null);
  const [replanning, setReplanning] = useState(false);
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const [removedNames, setRemovedNames] = useState<string[]>([]);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatSending, setChatSending] = useState(false);

  const [dialogDecision, setDialogDecision] = useState<'approved' | 'rejected' | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [emailSentTo, setEmailSentTo] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(CHAT_STORAGE_KEY);
      if (saved) setMessages(JSON.parse(saved));
    } catch {
      // ignore
    }
  }, []);

  const appendMessages = useCallback((nextMsgs: ChatMessage[]) => {
    setMessages((prev) => {
      const updated = [...prev, ...nextMsgs];
      try {
        sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  }, []);

  const loadPlan = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    setErrorMsg(null);
    try {
      const data = await getPlan(planId);
      setPlan(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
      } else {
        setErrorMsg("Couldn't load this plan. Try again.");
      }
    } finally {
      setLoading(false);
    }
  }, [planId]);

  useEffect(() => {
    loadPlan();
  }, [loadPlan]);

  const handleToggleLock = async (creatorId: string) => {
    if (!plan) return;
    setReplanning(true);
    setErrorMsg(null);
    const currentLocked = new Set(plan.options.locked);
    if (currentLocked.has(creatorId)) currentLocked.delete(creatorId);
    else currentLocked.add(creatorId);

    try {
      const nextPlan = await createPlan(plan.brief_id, {
        locked: [...currentLocked],
        banned: plan.options.banned,
      });
      setSelectedCreator(null);
      router.push(`/plans/${nextPlan.id}`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Couldn't rebuild the plan.");
    } finally {
      setReplanning(false);
    }
  };

  const handleRemoveCreator = async (creatorId: string) => {
    if (!plan) return;
    setReplanning(true);
    setErrorMsg(null);
    const nextLocked = plan.options.locked.filter((id) => id !== creatorId);
    const nextBanned = Array.from(new Set([...plan.options.banned, creatorId]));

    try {
      const nextPlan = await createPlan(plan.brief_id, {
        locked: nextLocked,
        banned: nextBanned,
      });
      setSelectedCreator(null);
      router.push(`/plans/${nextPlan.id}`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Couldn't rebuild the plan.");
    } finally {
      setReplanning(false);
    }
  };

  const handleSendChat = async (text: string) => {
    if (!plan) return;
    appendMessages([{ id: `u_${Date.now()}`, role: 'user', text }]);
    setChatSending(true);

    try {
      const res = await sendChat(plan.id, text);
      appendMessages([{ id: `a_${Date.now()}`, role: 'assistant', text: res.reply }]);

      if (res.type === 'creator') {
        setSelectedCreator(res.creator);
      } else if (res.type === 'confirm_approval') {
        if (plan.status === 'pending_approval') {
          setDialogDecision('approved');
        }
      } else if (res.type === 'replan') {
        const oldMap = new Map(plan.allocations.map((a) => [a.creator_id, a.name]));
        setAddedIds(res.diff.added);
        setRemovedNames(res.diff.removed.map((id) => oldMap.get(id) || id));
        router.push(`/plans/${res.plan.id}`);
      }
    } catch (err) {
      appendMessages([
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: err instanceof ApiError ? err.message : "Couldn't process that message.",
        },
      ]);
    } finally {
      setChatSending(false);
    }
  };

  const handleConfirmDecision = async (email?: string) => {
    if (!plan || !dialogDecision) return;
    setDeciding(true);
    try {
      const updated = await approvePlan(plan.id, dialogDecision, email);
      setPlan(updated);
      if (dialogDecision === 'approved' && email && updated.email_sent) {
        setEmailSentTo(email);
      }
      setDialogDecision(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setDialogDecision(null);
        await loadPlan();
      } else {
        setErrorMsg(err instanceof ApiError ? err.message : 'Failed to save decision.');
      }
    } finally {
      setDeciding(false);
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-6 animate-pulse">
          <div className="h-10 w-56 rounded-[var(--radius-m)] bg-[var(--surface)]" />
          <div className="h-36 rounded-[var(--radius-m)] bg-[var(--surface)]" />
          <div className="h-72 rounded-[var(--radius-m)] bg-[var(--surface)]" />
        </div>
      </main>
    );
  }

  if (notFound) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="sketch-card p-8 max-w-md w-full text-center space-y-4">
          <h1 className="font-serif font-semibold text-3xl text-[var(--ink)]">Plan not found</h1>
          <p className="text-sm text-[var(--ink-soft)]">
            This plan may have expired in memory mode or does not exist.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-[var(--radius-m)] bg-[var(--pencil)] px-5 h-10 text-sm font-medium text-[var(--paper)] hover:opacity-90 transition"
          >
            <Plus className="w-4 h-4" />
            Create a new brief
          </Link>
        </div>
      </main>
    );
  }

  if (!plan) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="sketch-card p-8 max-w-md w-full text-center space-y-4">
          <h1 className="font-serif font-semibold text-3xl text-[var(--ink)]">Unable to load plan</h1>
          <p className="text-sm text-[var(--ink-soft)]">{errorMsg}</p>
          <button
            type="button"
            onClick={loadPlan}
            className="rounded-[var(--radius-m)] bg-[var(--pencil)] px-5 h-10 text-sm font-medium text-[var(--paper)] hover:opacity-90 transition"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  const isDecided = plan.status !== 'pending_approval';

  return (
    <div className="min-h-screen pb-24 md:pb-12">
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--paper)]/90 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-h-14 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <Logo subtitle={`Plan · As of ${plan.as_of_date}`} />

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden sm:inline-flex items-center rounded-[var(--radius-s)] bg-[var(--marker)]/60 px-2.5 py-1 text-xs font-medium text-[var(--ink)]">
              Demo data
            </span>

            {plan.status === 'approved' && (
              <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-s)] bg-[var(--pencil)]/10 text-[var(--pencil)] px-2.5 py-1 text-xs font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Approved
              </span>
            )}
            {plan.status === 'rejected' && (
              <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-s)] bg-[#B3261E]/10 text-[#B3261E] px-2.5 py-1 text-xs font-medium">
                <XCircle className="w-3.5 h-3.5" />
                Rejected
              </span>
            )}
            {plan.status === 'pending_approval' && (
              <span className="inline-flex items-center rounded-[var(--radius-s)] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-soft)]">
                Pending approval
              </span>
            )}

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-m)] border border-[var(--line)] bg-[var(--paper)] px-3 h-9 text-xs font-medium text-[var(--ink)] hover:border-[var(--pencil)] hover:text-[var(--pencil)] transition"
            >
              <Plus className="w-3.5 h-3.5" />
              New brief
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-[var(--radius-m)] border border-[#B3261E]/40 bg-[#B3261E]/5 p-4 flex items-center gap-2.5 text-sm text-[#B3261E]"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {removedNames.length > 0 && (
          <div className="rounded-[var(--radius-m)] border border-[var(--line)] bg-[var(--marker)]/30 px-4 py-3 text-xs text-[var(--ink)]">
            Removed in this re-plan: <span className="font-medium">{removedNames.join(', ')}</span>
          </div>
        )}

        {emailSentTo && (
          <div
            role="status"
            className="rounded-[var(--radius-m)] border border-[var(--pencil)]/40 bg-[var(--pencil)]/10 px-4 py-3 flex items-center gap-2.5 text-sm text-[var(--ink)] animate-pulse"
          >
            <CheckCircle2 className="w-4 h-4 text-[var(--pencil)] shrink-0" />
            <span>
              Your plan has been sent successfully to your mail (<span className="font-medium">{emailSentTo}</span>).
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          <div className="md:col-span-8 space-y-6">
            <BudgetBar
              budgetInr={plan.budget_inr}
              spentInr={plan.spent_inr}
              unspentInr={plan.unspent_inr}
              allocations={plan.allocations}
              onSelectCreator={(c) => setSelectedCreator(c)}
            />

            <AllocationTable
              allocations={plan.allocations}
              lockedIds={plan.options.locked}
              addedIds={addedIds}
              onSelect={(c) => setSelectedCreator(c)}
            />

            <RejectedList
              rejected={plan.rejected}
              onSelect={(c) => setSelectedCreator(c)}
            />

            <TrendChart topics={plan.top_topics} />

            <p className="text-xs text-[var(--ink-soft)] px-1">{plan.disclaimer}</p>

            {!isDecided && (
              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDialogDecision('rejected')}
                  className="rounded-[var(--radius-m)] border border-[#B3261E]/40 px-5 h-10 text-sm font-medium text-[#B3261E] hover:bg-[#B3261E]/5 transition"
                >
                  Reject plan
                </button>
                <button
                  type="button"
                  onClick={() => setDialogDecision('approved')}
                  className="rounded-[var(--radius-m)] bg-[var(--pencil)] px-6 h-10 text-sm font-medium text-[var(--paper)] hover:opacity-90 hover:-translate-y-0.5 transition"
                >
                  Approve plan
                </button>
              </div>
            )}
          </div>

          <div className="md:col-span-4">
            <ChatPanel
              messages={messages}
              sending={chatSending}
              onSend={handleSendChat}
            />
          </div>
        </div>
      </main>

      <CreatorDrawer
        creator={selectedCreator}
        isLocked={selectedCreator ? plan.options.locked.includes(selectedCreator.creator_id) : false}
        isDecided={isDecided}
        busy={replanning}
        onClose={() => setSelectedCreator(null)}
        onToggleLock={handleToggleLock}
        onRemove={handleRemoveCreator}
      />

      <ApproveDialog
        open={dialogDecision !== null}
        decision={dialogDecision || 'approved'}
        spentInr={plan.spent_inr}
        creatorCount={plan.allocations.length}
        submitting={deciding}
        onCancel={() => setDialogDecision(null)}
        onConfirm={handleConfirmDecision}
      />

      {emailSentTo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-[2px]">
          <div
            role="dialog"
            aria-modal="true"
            className="sketch-card p-7 max-w-sm w-full text-center space-y-4 shadow-xl"
          >
            <div className="relative w-14 h-14 mx-auto flex items-center justify-center rounded-full bg-[var(--pencil)]/10 text-[var(--pencil)]">
              <CheckCircle2 className="w-8 h-8 animate-bounce" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-serif font-semibold text-2xl text-[var(--ink)]">
                Email sent!
              </h3>
              <p className="text-sm text-[var(--ink-soft)]">
                Your plan has been sent successfully to <span className="font-medium text-[var(--ink)]">{emailSentTo}</span>.
              </p>
              <p className="text-xs text-[var(--ink-soft)] pt-1">
                Thank you for using Spend It Right — see you again!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEmailSentTo(null)}
              className="w-full h-10 rounded-[var(--radius-m)] bg-[var(--pencil)] text-[var(--paper)] text-sm font-medium hover:opacity-90 transition"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
