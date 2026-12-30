/**
 * Dummy Auditor agent.
 * Input: { schema_version, as_of_date, creator_id, past_posts[], brief: { topics[], avoid[] } }
 * Output: { model_version, creator_id, trust_score, fit_score, flags[], excluded_content_found[] }
 */
export default async function runAuditorAgent(input) {
  const { creator_id, past_posts = [], brief = { topics: [], avoid: [] } } = input;
  const topics = (brief.topics || []).map((t) => t.toLowerCase());
  const avoid = (brief.avoid || []).map((a) => a.toLowerCase());

  const flags = [];
  const excludedFound = new Set();

  // Check excluded content
  for (const post of past_posts) {
    const text = `${post.title || ''} ${(post.tags || []).join(' ')}`.toLowerCase();
    for (const term of avoid) {
      if (term && text.includes(term)) {
        excludedFound.add(term);
        flags.push({
          type: 'EXCLUDED_CONTENT',
          severity: 'high',
          detail: `Post matched excluded term "${term}"`,
          evidence_post_ids: [post.post_id],
        });
      }
    }
  }

  // Check engagement consistency for trust_score
  let trustScore = 0.85;
  if (past_posts.length < 3) {
    trustScore -= 0.2;
    flags.push({
      type: 'LOW_HISTORY',
      severity: 'medium',
      detail: 'Fewer than 3 historical posts available',
      evidence_post_ids: [],
    });
  } else {
    const ratios = past_posts.map((p) => (p.views > 0 ? (p.likes || 0) / p.views : 0));
    const avgRatio = ratios.reduce((a, b) => a + b, 0) / ratios.length;
    if (avgRatio < 0.01) {
      trustScore -= 0.55;
      flags.push({
        type: 'LOW_ENGAGEMENT_RATIO',
        severity: 'high',
        detail: 'Unusually low like-to-view ratio',
        evidence_post_ids: past_posts.slice(0, 3).map((p) => p.post_id),
      });
    }
  }

  // Check topic fit
  let matchedPosts = 0;
  for (const post of past_posts) {
    const text = `${post.title || ''} ${(post.tags || []).join(' ')}`.toLowerCase();
    if (topics.length === 0 || topics.some((t) => text.includes(t))) {
      matchedPosts++;
    }
  }
  const fitScore =
    past_posts.length > 0
      ? Number(Math.min(1, 0.2 + 0.8 * (matchedPosts / past_posts.length)).toFixed(3))
      : 0.2;

  return {
    model_version: 'dummy-auditor-v1',
    creator_id,
    trust_score: Number(Math.max(0, Math.min(1, trustScore)).toFixed(3)),
    fit_score: fitScore,
    flags,
    excluded_content_found: [...excludedFound],
  };
}
