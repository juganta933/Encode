import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  InfluencerIntelAgent,
  buildFeatureDict,
  computeLogRatio,
  invertLogRatio,
} from "../packages/agents/intel/src/index.js";

const MODELS_DIR = path.resolve(process.cwd(), "models");
// Share one agent instance across tests: ONNX Runtime sessions keep worker threads alive.
const agentPromise = InfluencerIntelAgent.load(MODELS_DIR);

test("strict no-leakage guard ignores posts dated on or after as_of_date", () => {
  const basePosts = [
    { post_date: "2026-08-01T12:00:00Z", title: "A", views: 10000, duration_s: 300, is_short: 0 as const },
    { post_date: "2026-08-10T12:00:00Z", title: "B", views: 12000, duration_s: 420, is_short: 0 as const },
    { post_date: "2026-08-20T12:00:00Z", title: "C", views: 11000, duration_s: 360, is_short: 0 as const },
  ];
  const polluted = [
    ...basePosts,
    { post_date: "2026-09-01T00:00:00Z", title: "SAME DAY", views: 99_999_999, duration_s: 9999, is_short: 1 as const },
    { post_date: "2026-09-05T12:00:00Z", title: "FUTURE", views: 50_000_000, duration_s: 10, is_short: 1 as const },
  ];

  const clean = buildFeatureDict({
    asOfDate: "2026-09-01T00:00:00Z",
    followers: 50000,
    pastPosts: basePosts,
    targetDurationS: 360,
    targetIsShort: 0,
    targetTitle: "Planned",
  });
  const leaky = buildFeatureDict({
    asOfDate: "2026-09-01T00:00:00Z",
    followers: 50000,
    pastPosts: polluted,
    targetDurationS: 360,
    targetIsShort: 0,
    targetTitle: "Planned",
  });

  assert.equal(clean.historyPosts, 3);
  assert.equal(leaky.historyPosts, 3);
  assert.equal(leaky.droppedFuturePosts, 2);
  assert.equal(clean.usualViews, leaky.usualViews);
  assert.deepEqual(clean.features, leaky.features);
});

test("log-ratio round trip matches formula", () => {
  const usual = 20000;
  const views = 21025;
  const y = computeLogRatio(views, usual);
  const back = invertLogRatio(y, usual);
  assert.ok(Math.abs(back - views) < 1e-6);
});

test("Python vs Node.js ONNX parity check", async () => {
  const fixturePath = path.join(MODELS_DIR, "parity_fixture.json");
  assert.ok(fs.existsSync(fixturePath), "parity_fixture.json must exist after training");

  const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf-8")) as {
    cases: Array<{
      row_id: string;
      features: number[];
      raw_log_ratio: { q10: number; q50: number; q90: number };
      calibrated_log_ratio: { q10: number; q50: number; q90: number };
    }>;
  };

  const agent = await agentPromise;
  const meta = agent.getMetadata();
  for (const c of fixture.cases) {
    const out = await agent.predictRawFromVector(Float32Array.from(c.features));
    assert.ok(Math.abs(out.q10 - c.raw_log_ratio.q10) < 1e-4, `q10 mismatch on ${c.row_id}`);
    assert.ok(Math.abs(out.q50 - c.raw_log_ratio.q50) < 1e-4, `q50 mismatch on ${c.row_id}`);
    assert.ok(Math.abs(out.q90 - c.raw_log_ratio.q90) < 1e-4, `q90 mismatch on ${c.row_id}`);

    const shrink = meta.prediction_shrinkage ?? 1;
    const s10 = out.q10 * shrink;
    const s50 = out.q50 * shrink;
    const s90 = out.q90 * shrink;
    const q10 = Math.min(Math.min(s10, s50) - meta.conformal_q_hat, s50);
    const q50 = s50;
    const q90 = Math.max(Math.max(s90, s50) + meta.conformal_q_hat, s50);
    assert.ok(Math.abs(q10 - c.calibrated_log_ratio.q10) < 1e-4, `cal q10 mismatch on ${c.row_id}`);
    assert.ok(Math.abs(q50 - c.calibrated_log_ratio.q50) < 1e-4, `cal q50 mismatch on ${c.row_id}`);
    assert.ok(Math.abs(q90 - c.calibrated_log_ratio.q90) < 1e-4, `cal q90 mismatch on ${c.row_id}`);
  }
});

test("Python vs Node.js feature builder parity (including emoji titles)", () => {
  const fixturePath = path.resolve(process.cwd(), "data", "processed", "feature_parity.json");
  assert.ok(fs.existsSync(fixturePath), "run training/prepare.py to create feature_parity.json");
  const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf-8")) as {
    cases: Array<{
      name: string;
      request: {
        as_of_date: string;
        followers: number;
        past_posts: Array<{
          post_date: string;
          title: string;
          views: number;
          duration_s: number;
          is_short: 0 | 1;
        }>;
        target_duration_s?: number;
        target_is_short?: boolean | 0 | 1;
        target_title?: string;
        usual_window?: number;
      };
      expected: { features: Record<string, number>; usual_views: number; history_posts: number };
    }>;
  };
  assert.ok(fixture.cases.length > 0);
  for (const c of fixture.cases) {
    const req = c.request;
    const res = buildFeatureDict({
      asOfDate: req.as_of_date,
      followers: req.followers,
      pastPosts: req.past_posts,
      targetDurationS: req.target_duration_s,
      targetIsShort: req.target_is_short,
      targetTitle: req.target_title,
      usualWindow: req.usual_window ?? 10,
    });
    assert.equal(res.historyPosts, c.expected.history_posts, `${c.name}: history_posts`);
    assert.ok(Math.abs(res.usualViews - c.expected.usual_views) < 1e-6, `${c.name}: usual_views`);
    assert.deepEqual(
      Object.keys(res.features).sort(),
      Object.keys(c.expected.features).sort(),
      `${c.name}: feature keys`,
    );
    for (const [k, expectedVal] of Object.entries(c.expected.features)) {
      const actual = res.features[k];
      const tol = Math.max(1e-6, Math.abs(expectedVal) * 1e-9);
      assert.ok(
        Math.abs(actual - expectedVal) <= tol,
        `${c.name}: ${k} mismatch expected=${expectedVal} actual=${actual}`,
      );
    }
  }
});

test("rejects requests with insufficient history instead of predicting nonsense", async () => {
  const agent = await agentPromise;
  await assert.rejects(
    () =>
      agent.predict({
        as_of_date: "2026-10-01T12:00:00Z",
        creator_id: "EMPTY",
        followers: 10000,
        past_posts: [],
      }),
    /Insufficient history/,
  );
});

test("echoes input as_of_date and exposes target_post_date separately", async () => {
  const agent = await agentPromise;
  const history = [
    { post_date: "2026-09-01T12:00:00Z", title: "A", views: 18000, duration_s: 480, is_short: 0 as const },
    { post_date: "2026-09-08T12:00:00Z", title: "B", views: 22000, duration_s: 450, is_short: 0 as const },
  ];
  const result = await agent.predict({
    as_of_date: "2026-10-01T12:00:00Z",
    creator_id: "C001",
    followers: 85000,
    past_posts: history,
    planned_post: { post_date: "2026-11-01T12:00:00Z", topic: "skincare", duration_s: 480, is_short: 0 },
  });
  assert.equal(result.as_of_date, "2026-10-01T12:00:00Z");
  assert.equal(result.target_post_date, "2026-11-01T12:00:00Z");
  assert.ok(result.predicted_views.low <= result.predicted_views.median);
  assert.ok(result.predicted_views.median <= result.predicted_views.high);
});

test("Agent 2 end-to-end prediction conforms to Zod schema and ordering", async () => {
  const agent = await agentPromise;
  const result = await agent.predict({
    as_of_date: "2026-10-01T12:00:00Z",
    creator_id: "C001",
    followers: 85000,
    past_posts: [
      { post_date: "2026-09-01T12:00:00Z", title: "Part 1", views: 18000, duration_s: 480, is_short: 0 },
      { post_date: "2026-09-08T12:00:00Z", title: "Part 2", views: 22000, duration_s: 450, is_short: 0 },
      { post_date: "2026-09-15T12:00:00Z", title: "Part 3", views: 20000, duration_s: 500, is_short: 0 },
      // Future post that must be ignored with a warning
      { post_date: "2026-10-05T12:00:00Z", title: "Leak", views: 9_999_999, duration_s: 60, is_short: 1 },
    ],
    planned_post: { topic: "summer skincare", duration_s: 480, is_short: 0 },
  });

  assert.equal(result.agent, "influencer_intel");
  assert.equal(result.schema_version, "1.0");
  assert.equal(result.interval, 0.8);
  assert.equal(result.history_posts, 3);
  assert.ok(result.predicted_views.low <= result.predicted_views.median);
  assert.ok(result.predicted_views.median <= result.predicted_views.high);
  assert.ok(result.warnings.some((w) => w.includes("Excluded 1 post(s)")));
});
