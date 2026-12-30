import fs from "node:fs";
import path from "node:path";
import { InfluencerIntelAgent } from "./agent.js";

/**
 * Simple CLI demo for teammates to invoke Agent 2 (Influencer Intel).
 * Usage:
 *   node dist/packages/agents/intel/src/cli.js [optional-input.json]
 */
async function main() {
  const modelsDir = path.resolve(process.cwd(), "models");
  const agent = await InfluencerIntelAgent.load(modelsDir);

  const inputArg = process.argv[2];
  let input: unknown;

  if (inputArg) {
    input = JSON.parse(fs.readFileSync(path.resolve(inputArg), "utf-8"));
  } else {
    // Load one anonymized creator history from data/processed/anon_histories.json if available
    const histPath = path.resolve(process.cwd(), "data/processed/anon_histories.json");
    if (fs.existsSync(histPath)) {
      const histories = JSON.parse(fs.readFileSync(histPath, "utf-8")) as Record<
        string,
        Array<{ post_date: string; title: string; views: number; duration_s: number; is_short: number; followers: number }>
      >;
      const creatorId = "C001";
      const posts = histories[creatorId] ?? [];
      const cutoffIdx = Math.max(10, Math.floor(posts.length * 0.8));
      const past = posts.slice(0, cutoffIdx);
      const next = posts[cutoffIdx];
      input = {
        as_of_date: next?.post_date ?? "2026-10-01T00:00:00+00:00",
        creator_id: creatorId,
        followers: next?.followers ?? 85000,
        past_posts: past.map((p) => ({
          post_date: p.post_date,
          title: p.title,
          views: p.views,
          duration_s: p.duration_s,
          is_short: p.is_short as 0 | 1,
        })),
        planned_post: {
          topic: "upcoming sponsored video",
          duration_s: next?.duration_s,
          is_short: next?.is_short as 0 | 1 | undefined,
        },
        unseen_creator: false,
      };
    } else {
      input = {
        as_of_date: "2026-10-01T00:00:00+00:00",
        creator_id: "C_DEMO",
        followers: 85000,
        past_posts: [
          { post_date: "2026-09-01T12:00:00Z", title: "Routine update", views: 19500, duration_s: 480, is_short: 0 },
          { post_date: "2026-09-10T12:00:00Z", title: "Product test", views: 21000, duration_s: 420, is_short: 0 },
          { post_date: "2026-09-20T12:00:00Z", title: "Quick tip", views: 18500, duration_s: 520, is_short: 0 },
        ],
        planned_post: { topic: "summer skincare", duration_s: 480, is_short: 0 },
      };
    }
  }

  const result = await agent.predict(input as never);
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
