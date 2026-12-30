/**
 * Dummy Trend Scout agent.
 * Input: { schema_version, as_of_date, posts: [{ creator_id, post_date, title, tags[] }] }
 * Output: { model_version, top_topics: [{ rank, topic_id, label, keywords[], growth_log_ratio, recent_posts_8w }] }
 */
export default async function runTrendAgent(input) {
  const { as_of_date, posts = [] } = input;
  const asOfMs = new Date(as_of_date).getTime();
  const eightWeeksMs = 56 * 24 * 60 * 60 * 1000;
  const cutoffMs = asOfMs - eightWeeksMs;

  const stats = new Map();

  for (const post of posts) {
    const postMs = new Date(post.post_date).getTime();
    const isRecent = postMs >= cutoffMs;
    const tags = Array.isArray(post.tags) && post.tags.length > 0 ? post.tags : ['general'];
    for (const rawTag of tags) {
      const tag = String(rawTag).toLowerCase().trim();
      if (!tag) continue;
      if (!stats.has(tag)) {
        stats.set(tag, { recent: 0, older: 0, words: new Set([tag]) });
      }
      const entry = stats.get(tag);
      if (isRecent) entry.recent++;
      else entry.older++;
      for (const word of String(post.title || '').toLowerCase().split(/\W+/)) {
        if (word.length > 3) entry.words.add(word);
      }
    }
  }

  const ranked = [...stats.entries()]
    .map(([tag, s]) => {
      const growth = Math.log((s.recent + 1) / (s.older + 1));
      return {
        topic_id: `topic_${tag.replace(/[^a-z0-9]+/g, '_')}`,
        label: tag.charAt(0).toUpperCase() + tag.slice(1),
        keywords: [...s.words].slice(0, 6),
        growth_log_ratio: Number(growth.toFixed(3)),
        recent_posts_8w: s.recent,
        score: s.recent * (1 + Math.max(0, growth)),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((item, idx) => ({
      rank: idx + 1,
      topic_id: item.topic_id,
      label: item.label,
      keywords: item.keywords,
      growth_log_ratio: item.growth_log_ratio,
      recent_posts_8w: item.recent_posts_8w,
    }));

  return {
    model_version: 'dummy-trend-v1',
    top_topics: ranked,
  };
}
