import runTrendDummy from './trend.js';
import runIntelDummy from './intel.js';
import runAuditorDummy from './auditor.js';
import { TrendOutputSchema, IntelOutputSchema, AuditorOutputSchema } from '../schemas.js';

async function callRemoteAgent(url, payload) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Agent at ${url} returned ${res.status}: ${text}`);
  }
  return res.json();
}

export async function callTrendAgent(input) {
  const url = process.env.AGENT_TREND_URL?.trim();
  if (!url) {
    const raw = await runTrendDummy(input);
    return TrendOutputSchema.parse(raw);
  }
  try {
    const raw = await callRemoteAgent(url, input);
    return TrendOutputSchema.parse(raw);
  } catch (err) {
    console.warn('Trend agent fallback:', err.message);
    const fallback = await runTrendDummy(input);
    return TrendOutputSchema.parse(fallback);
  }
}

export async function callIntelAgent(input) {
  const url = process.env.AGENT_INTEL_URL?.trim();
  const raw = url ? await callRemoteAgent(url, input) : await runIntelDummy(input);
  return IntelOutputSchema.parse(raw);
}

const auditorCache = new Map();

export async function callAuditorAgent(input) {
  const url = process.env.AGENT_AUDITOR_URL?.trim();
  if (!url) {
    const raw = await runAuditorDummy(input);
    return AuditorOutputSchema.parse(raw);
  }

  const cacheKey = JSON.stringify({
    d: input.as_of_date,
    c: input.creator_id,
    t: input.brief?.topics || [],
    a: input.brief?.avoid || [],
  });
  if (auditorCache.has(cacheKey)) {
    return auditorCache.get(cacheKey);
  }

  const payload = {
    as_of_date: input.as_of_date,
    creator_id: input.creator_id,
    past_posts: (input.past_posts || []).map((p) => ({
      post_id: String(p.post_id || ''),
      post_date: String(p.post_date || '').slice(0, 10),
      title: String(p.title || ''),
      description: String(p.description || ''),
      tags: Array.isArray(p.tags) ? p.tags.map(String) : [],
      views: Number(p.views || 0),
      likes: Number(p.likes || 0),
    })),
    brief: input.brief,
  };
  try {
    const raw = await callRemoteAgent(url, payload);
    const parsed = AuditorOutputSchema.parse({
      model_version: raw.model_version || 'audit-1',
      creator_id: raw.creator_id || input.creator_id,
      trust_score: typeof raw.trust_score === 'number' ? raw.trust_score : 0.7,
      fit_score: typeof raw.fit_score === 'number' ? raw.fit_score : 0.5,
      flags: Array.isArray(raw.flags) ? raw.flags : [],
      excluded_content_found: Array.isArray(raw.excluded_content_found)
        ? raw.excluded_content_found
        : [],
    });
    auditorCache.set(cacheKey, parsed);
    return parsed;
  } catch (err) {
    console.warn(`Auditor fallback for ${input.creator_id}:`, err.message);
    const fallback = await runAuditorDummy(input);
    return AuditorOutputSchema.parse(fallback);
  }
}
