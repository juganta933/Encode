import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import {
  BriefInputSchema,
  PlanRequestSchema,
  ChatRequestSchema,
  ApproveRequestSchema,
} from './schemas.js';
import {
  initStore,
  isDbConnected,
  saveBrief,
  getBrief,
  savePlan,
  getPlan,
  updatePlan,
} from './store.js';
import { enrichBrief, isLlmConfigured, parseChatIntent } from './llm.js';
import { buildPlan, PlannerError } from './planner.js';
import { sendApprovedPlanEmail } from './email.js';

const app = express();
const PORT = Number(process.env.PORT || 4000);
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      const clean = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes('*') || allowedOrigins.includes(clean)) {
        return cb(null, true);
      }
      return cb(null, false);
    },
  })
);
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (_req, res) => {
  // Fire-and-forget wake-up pings for sleeping remote agents
  for (const agentUrl of [process.env.AGENT_TREND_URL, process.env.AGENT_AUDITOR_URL]) {
    if (agentUrl?.trim()) {
      try {
        const healthUrl = new URL('/health', agentUrl.trim()).toString();
        fetch(healthUrl).catch(() => {});
      } catch {
        // ignore invalid URL
      }
    }
  }
  res.json({
    ok: true,
    database: isDbConnected() ? 'mongodb' : 'memory',
    llm: isLlmConfigured() ? 'anthropic' : 'fallback',
  });
});

app.post('/api/briefs', async (req, res, next) => {
  try {
    const parsed = BriefInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid brief input' });
    }
    const enriched = await enrichBrief(parsed.data);
    const brief = {
      ...enriched,
      id: `brief_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    };
    await saveBrief(brief);
    res.status(201).json(brief);
  } catch (err) {
    next(err);
  }
});

app.post('/api/plans', async (req, res, next) => {
  try {
    const parsed = PlanRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid plan request' });
    }
    const brief = await getBrief(parsed.data.brief_id);
    if (!brief) {
      return res.status(404).json({ error: `Brief ${parsed.data.brief_id} not found` });
    }
    const plan = await buildPlan(brief, {
      locked: parsed.data.locked,
      banned: parsed.data.banned,
    });
    await savePlan(plan);
    res.status(201).json(plan);
  } catch (err) {
    next(err);
  }
});

app.get('/api/plans/:id', async (req, res, next) => {
  try {
    const plan = await getPlan(req.params.id);
    if (!plan) {
      return res.status(404).json({ error: `Plan ${req.params.id} not found` });
    }
    res.json(plan);
  } catch (err) {
    next(err);
  }
});

app.get('/api/plans/:id/creators/:cid', async (req, res, next) => {
  try {
    const plan = await getPlan(req.params.id);
    if (!plan) {
      return res.status(404).json({ error: `Plan ${req.params.id} not found` });
    }
    const creator =
      plan.allocations.find((a) => a.creator_id === req.params.cid) ||
      plan.rejected.find((r) => r.creator_id === req.params.cid);
    if (!creator) {
      return res.status(404).json({ error: `Creator ${req.params.cid} not found in plan` });
    }
    res.json(creator);
  } catch (err) {
    next(err);
  }
});

app.post('/api/chat', async (req, res, next) => {
  try {
    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat request' });
    }
    const plan = await getPlan(parsed.data.plan_id);
    if (!plan) {
      return res.status(404).json({ error: `Plan ${parsed.data.plan_id} not found` });
    }

    const intent = await parseChatIntent(parsed.data.message, plan);
    if (intent.type === 'replan') {
      const brief = await getBrief(plan.brief_id);
      if (!brief) {
        return res.status(404).json({ error: `Brief ${plan.brief_id} not found` });
      }
      const updatedBrief = { ...brief, budget_inr: intent.newBudgetInr };
      await saveBrief({
        ...updatedBrief,
        id: `brief_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      });
      const newPlan = await buildPlan(updatedBrief, plan.options);
      await savePlan(newPlan);

      const oldIds = new Set(plan.allocations.map((a) => a.creator_id));
      const newIds = new Set(newPlan.allocations.map((a) => a.creator_id));
      const added = newPlan.allocations.filter((a) => !oldIds.has(a.creator_id)).map((a) => a.creator_id);
      const removed = plan.allocations.filter((a) => !newIds.has(a.creator_id)).map((a) => a.creator_id);

      return res.json({
        type: 'replan',
        reply: intent.reply,
        plan: newPlan,
        diff: { added, removed },
      });
    }

    if (intent.type === 'creator') {
      return res.json({
        type: 'creator',
        reply: intent.reply,
        creator: intent.creator,
      });
    }

    return res.json({
      type: intent.type,
      reply: intent.reply,
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/plans/:id/approve', async (req, res, next) => {
  try {
    const parsed = ApproveRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid decision' });
    }
    const plan = await getPlan(req.params.id);
    if (!plan) {
      return res.status(404).json({ error: `Plan ${req.params.id} not found` });
    }
    if (plan.status !== 'pending_approval') {
      return res.status(409).json({ error: `Plan is already ${plan.status}` });
    }
    const updated = await updatePlan(plan.id, {
      status: parsed.data.decision,
      decided_at: new Date().toISOString(),
      ...(parsed.data.email ? { approved_email: parsed.data.email } : {}),
    });

    let emailResult = { sent: false };
    if (parsed.data.decision === 'approved' && parsed.data.email) {
      emailResult = await sendApprovedPlanEmail({
        to: parsed.data.email,
        plan: updated,
      });
    }

    res.json({ ...updated, email_sent: emailResult.sent });
  } catch (err) {
    next(err);
  }
});

app.use((err, _req, res, _next) => {
  if (err instanceof PlannerError) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

initStore()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Spend It Right backend listening on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize store:', err);
    process.exit(1);
  });
