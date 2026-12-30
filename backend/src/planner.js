import highsLoader from 'highs';
import { callTrendAgent, callIntelAgent, callAuditorAgent } from './agents/index.js';
import { getPostsBefore } from './store.js';

let highsPromise = null;
function getHighs() {
  if (!highsPromise) {
    highsPromise = highsLoader();
  }
  return highsPromise;
}

export function getBandAndPrice(followers) {
  if (followers >= 1_000_000) return { band: 'mega', price: 300_000 };
  if (followers >= 250_000) return { band: 'macro', price: 120_000 };
  if (followers >= 50_000) return { band: 'mid', price: 40_000 };
  if (followers >= 10_000) return { band: 'micro', price: 12_000 };
  return { band: 'nano', price: 5_000 };
}

const POST_WEIGHTS = { 1: 1.0, 2: 1.85, 3: 2.55 };

export class PlannerError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function buildPlan(brief, options = {}) {
  const locked = new Set(options.locked || []);
  const banned = new Set(options.banned || []);
  const asOfDate = process.env.AS_OF_DATE?.trim() || '2026-11-26';
  const minTrust = Number(process.env.MIN_TRUST ?? 0.4);
  const minFit = Number(process.env.MIN_FIT ?? 0.3);

  const posts = await getPostsBefore(asOfDate);
  if (posts.length === 0) {
    throw new PlannerError(
      422,
      `No historical posts available before as_of_date (${asOfDate}). Check CSV_PATH or MONGODB_URI (and restart the backend if you updated .env).`
    );
  }

  // Group posts by creator (newest first, up to 100 items)
  const byCreator = new Map();
  for (const p of posts) {
    if (!byCreator.has(p.creator_id)) {
      byCreator.set(p.creator_id, {
        creator_id: p.creator_id,
        name: p.creator_name || p.creator_id,
        followers: p.followers || 0,
        posts: [],
      });
    }
    byCreator.get(p.creator_id).posts.push(p);
  }
  for (const c of byCreator.values()) {
    c.posts.sort((a, b) => (b.post_date > a.post_date ? 1 : -1));
    c.posts = c.posts.slice(0, 100);
  }

  // 1. Trend Scout (once)
  const t0 = Date.now();
  let trendOut;
  try {
    trendOut = await callTrendAgent({
      schema_version: '1.0',
      as_of_date: asOfDate,
      posts: posts.map((p) => ({
        creator_id: p.creator_id,
        post_date: p.post_date,
        title: p.title,
        tags: p.tags,
      })),
    });
  } catch (err) {
    throw new PlannerError(502, `Trend agent failed: ${err.message}`);
  }

  const trendingKeywords = new Set(
    trendOut.top_topics.flatMap((t) => t.keywords.map((k) => k.toLowerCase()))
  );

  // 2. Influencer Intel + Auditor (per creator, in parallel batches of 4)
  const t1 = Date.now();
  const maxPerCreator = brief.budget_inr * 0.35;
  const creatorList = [...byCreator.values()].filter((c) => {
    if (locked.has(c.creator_id) || banned.has(c.creator_id)) return true;
    return getBandAndPrice(c.followers).price <= maxPerCreator;
  });
  console.log(
    `[Planner] Trend Scout took ${((t1 - t0) / 1000).toFixed(1)}s; scoring ${creatorList.length}/${byCreator.size} affordable creators...`
  );
  const candidates = [];
  const rejected = [];
  const BATCH_SIZE = 4;

  for (let start = 0; start < creatorList.length; start += BATCH_SIZE) {
    const batch = creatorList.slice(start, start + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (c) => {
        try {
          const [intelOut, auditorOut] = await Promise.all([
            callIntelAgent({
              schema_version: '1.0',
              as_of_date: asOfDate,
              creator_id: c.creator_id,
              followers: c.followers,
              past_posts: c.posts,
              planned_post: { topic: brief.topics[0] || 'general' },
            }),
            callAuditorAgent({
              schema_version: '1.0',
              as_of_date: asOfDate,
              creator_id: c.creator_id,
              past_posts: c.posts.slice(0, 6),
              brief: { topics: brief.topics, avoid: brief.avoid },
            }),
          ]);
          return { c, intelOut, auditorOut };
        } catch (err) {
          throw new PlannerError(502, `Creator agent failed for ${c.creator_id}: ${err.message}`);
        }
      })
    );

    for (const { c, intelOut, auditorOut } of results) {

    const { band, price } = getBandAndPrice(c.followers);
    const medianViews = intelOut.predicted_views.median;

    if (banned.has(c.creator_id)) {
      rejected.push({
        creator_id: c.creator_id,
        name: c.name,
        reason_code: 'BANNED_BY_MANAGER',
        predicted_median_views: medianViews,
        trust_score: auditorOut.trust_score,
        fit_score: auditorOut.fit_score,
      });
      continue;
    }

    if (auditorOut.excluded_content_found.length > 0) {
      rejected.push({
        creator_id: c.creator_id,
        name: c.name,
        reason_code: 'EXCLUDED_CONTENT',
        predicted_median_views: medianViews,
        trust_score: auditorOut.trust_score,
        fit_score: auditorOut.fit_score,
      });
      continue;
    }

    if (auditorOut.trust_score < minTrust) {
      rejected.push({
        creator_id: c.creator_id,
        name: c.name,
        reason_code: 'LOW_TRUST',
        predicted_median_views: medianViews,
        trust_score: auditorOut.trust_score,
        fit_score: auditorOut.fit_score,
      });
      continue;
    }

    if (auditorOut.fit_score < minFit && !locked.has(c.creator_id)) {
      rejected.push({
        creator_id: c.creator_id,
        name: c.name,
        reason_code: 'LOW_FIT',
        predicted_median_views: medianViews,
        trust_score: auditorOut.trust_score,
        fit_score: auditorOut.fit_score,
      });
      continue;
    }

    // Trend bonus & range penalty
    const creatorWords = new Set(
      c.posts.flatMap((p) => (p.tags || []).map((t) => String(t).toLowerCase()))
    );
    const hasTrend = [...creatorWords].some((w) => trendingKeywords.has(w));
    const trendBonus = hasTrend ? 1.15 : 1.0;

    const spread =
      medianViews > 0
        ? (intelOut.predicted_views.high - intelOut.predicted_views.low) / medianViews
        : 1;
    const rangePenalty = Math.max(0.6, 1 - 0.1 * Math.max(0, spread - 1));

    candidates.push({
      creator_id: c.creator_id,
      name: c.name,
      band,
      followers: c.followers,
      price,
      views_per_post: intelOut.predicted_views,
      trust_score: auditorOut.trust_score,
      fit_score: auditorOut.fit_score,
      flags: auditorOut.flags,
      trendBonus,
      rangePenalty,
      isLocked: locked.has(c.creator_id),
    });
    }
  }

  if (candidates.length < 4) {
    throw new PlannerError(
      422,
      `Rule blocked: at least 4 eligible creators required, but only ${candidates.length} passed trust/fit/exclusion checks.`
    );
  }

  // 3. Build HiGHS MILP
  const t2 = Date.now();
  console.log(`[Planner] Intel + Auditor took ${((t2 - t1) / 1000).toFixed(1)}s (${candidates.length} candidates)`);
  const lines = ['Maximize', ' obj:'];

  const objTerms = [];
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    for (const k of [1, 2, 3]) {
      const val =
        c.views_per_post.median *
        POST_WEIGHTS[k] *
        c.fit_score *
        c.trust_score *
        c.trendBonus *
        c.rangePenalty;
      objTerms.push(` + ${val.toFixed(2)} x_${i}_${k}`);
    }
  }
  lines[1] += objTerms.join('');

  lines.push('Subject To');

  // Budget constraint
  const budgetTerms = [];
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    for (const k of [1, 2, 3]) {
      budgetTerms.push(` + ${c.price * k} x_${i}_${k}`);
    }
  }
  lines.push(` budget:${budgetTerms.join('')} <= ${brief.budget_inr}`);

  // At least 4 creators
  const countTerms = [];
  for (let i = 0; i < candidates.length; i++) {
    for (const k of [1, 2, 3]) {
      countTerms.push(` + x_${i}_${k}`);
    }
  }
  lines.push(` min_creators:${countTerms.join('')} >= 4`);

  // At most 2 mega creators
  const megaTerms = [];
  for (let i = 0; i < candidates.length; i++) {
    if (candidates[i].band === 'mega') {
      for (const k of [1, 2, 3]) {
        megaTerms.push(` + x_${i}_${k}`);
      }
    }
  }
  if (megaTerms.length > 0) {
    lines.push(` max_mega:${megaTerms.join('')} <= 2`);
  }

  // Per-creator constraints: at most 1 option (1, 2, or 3 posts), locked must be >= 1, and <= 35% budget
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const sum = `x_${i}_1 + x_${i}_2 + x_${i}_3`;
    if (c.isLocked) {
      lines.push(` lock_${i}: ${sum} = 1`);
    } else {
      lines.push(` one_${i}: ${sum} <= 1`);
    }
    for (const k of [1, 2, 3]) {
      if (c.price * k > maxPerCreator) {
        lines.push(` cap_${i}_${k}: x_${i}_${k} = 0`);
      }
    }
  }

  lines.push('Binary');
  for (let i = 0; i < candidates.length; i++) {
    for (const k of [1, 2, 3]) {
      lines.push(` x_${i}_${k}`);
    }
  }
  lines.push('End');

  const lp = lines.join('\n');
  const highs = await getHighs();
  const sol = highs.solve(lp);
  console.log(`[Planner] HiGHS solve took ${((Date.now() - t2) / 1000).toFixed(2)}s (status: ${sol.Status})`);

  if (sol.Status !== 'Optimal') {
    throw new PlannerError(
      422,
      `No valid plan satisfies all rules (budget ₹${brief.budget_inr.toLocaleString('en-IN')}, min 4 creators, max 35% per creator, max 2 mega).`
    );
  }

  const allocations = [];
  let spentInr = 0;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    let chosenPosts = 0;
    for (const k of [1, 2, 3]) {
      const val = sol.Columns?.[`x_${i}_${k}`]?.Primal ?? 0;
      if (val > 0.5) {
        chosenPosts = k;
        break;
      }
    }
    if (chosenPosts > 0) {
      const costInr = c.price * chosenPosts;
      spentInr += costInr;
      allocations.push({
        creator_id: c.creator_id,
        name: c.name,
        band: c.band,
        followers: c.followers,
        posts: chosenPosts,
        price_per_post_inr: c.price,
        cost_inr: costInr,
        views_per_post: c.views_per_post,
        trust_score: c.trust_score,
        fit_score: c.fit_score,
        flags: c.flags,
      });
    }
  }

  return {
    id: `plan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    brief_id: brief.id,
    schema_version: '1.0',
    as_of_date: asOfDate,
    status: 'pending_approval',
    options: {
      locked: [...locked],
      banned: [...banned],
    },
    budget_inr: brief.budget_inr,
    spent_inr: spentInr,
    unspent_inr: brief.budget_inr - spentInr,
    disclaimer: 'Views are predicted per post using historical data before as_of_date. No payment is made on approval.',
    top_topics: trendOut.top_topics,
    allocations,
    rejected: rejected.slice(0, 20),
  };
}
