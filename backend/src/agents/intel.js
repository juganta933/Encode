import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INTEL_ROOT = path.resolve(__dirname, '../../../ENCODE-NEWBIES/Influencer_Intel');
const INTEL_DIST = path.join(INTEL_ROOT, 'dist/packages/agents/intel/src/index.js');
const INTEL_MODELS = path.join(INTEL_ROOT, 'models');

let realAgentPromise = null;

async function getRealIntelAgent() {
  if (realAgentPromise) return realAgentPromise;
  if (!fs.existsSync(INTEL_DIST) || !fs.existsSync(INTEL_MODELS)) {
    return null;
  }
  realAgentPromise = import(pathToFileURL(INTEL_DIST).href)
    .then((mod) => mod.InfluencerIntelAgent.load(INTEL_MODELS))
    .catch((err) => {
      console.warn('Falling back to dummy Intel agent:', err.message);
      return null;
    });
  return realAgentPromise;
}

/**
 * Influencer Intel agent (uses real ONNX model when built, falls back to dummy).
 * Input: { schema_version, as_of_date, creator_id, followers, past_posts[], planned_post: { topic } }
 * Output: { model_version, creator_id, usual_views, predicted_views: { low, median, high }, history_posts }
 */
export default async function runIntelAgent(input) {
  const { creator_id, followers = 0, past_posts = [], as_of_date, planned_post } = input;

  const realAgent = await getRealIntelAgent();
  if (realAgent && past_posts.length > 0) {
    try {
      const res = await realAgent.predict({
        as_of_date,
        creator_id,
        followers,
        past_posts: past_posts.map((p) => ({
          post_date: p.post_date,
          title: p.title || '',
          views: Number(p.views || 0),
          duration_s: Number(p.duration_s || 0),
          is_short: p.is_short ? 1 : 0,
        })),
        planned_post: {
          topic: planned_post?.topic || 'general',
          duration_s: 420,
          is_short: 0,
        },
      });
      return {
        model_version: res.model_version || 'influencer-intel-onnx-v1',
        creator_id,
        usual_views: Math.round(res.usual_views),
        predicted_views: {
          low: Math.max(100, Math.round(res.predicted_views.low)),
          median: Math.max(100, Math.round(res.predicted_views.median)),
          high: Math.max(100, Math.round(res.predicted_views.high)),
        },
        history_posts: res.history_posts ?? past_posts.length,
      };
    } catch {
      // Fall back to heuristic for creators below min_history_posts
    }
  }

  const viewsList = past_posts
    .map((p) => Number(p.views || 0))
    .filter((v) => v > 0)
    .sort((a, b) => a - b);

  let usual = Math.round(followers * 0.12);
  let low = Math.round(usual * 0.6);
  let median = usual;
  let high = Math.round(usual * 1.6);

  if (viewsList.length > 0) {
    const mid = Math.floor(viewsList.length / 2);
    median = Math.round(
      viewsList.length % 2 === 0
        ? (viewsList[mid - 1] + viewsList[mid]) / 2
        : viewsList[mid]
    );
    usual = Math.round(viewsList.reduce((a, b) => a + b, 0) / viewsList.length);
    const p20 = viewsList[Math.floor(viewsList.length * 0.2)] ?? Math.round(median * 0.6);
    const p80 = viewsList[Math.floor(viewsList.length * 0.8)] ?? Math.round(median * 1.5);
    low = Math.max(100, Math.round(p20));
    high = Math.max(median, Math.round(p80));
  }

  return {
    model_version: 'dummy-intel-v1',
    creator_id,
    usual_views: usual,
    predicted_views: { low, median, high },
    history_posts: past_posts.length,
  };
}
