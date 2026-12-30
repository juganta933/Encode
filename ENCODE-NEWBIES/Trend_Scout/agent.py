import json, sys
import pandas as pd

WEEKS = 8

def trend_scout(topics):
    with open("trend_scout.json") as f:
        trends = {x["topic"]: x for x in json.load(f)}
    unknown = [t for t in topics if t not in trends]
    known = [t for t in topics if t in trends]

    v = pd.read_csv("video_topics.csv", parse_dates=["week"])
    recent = v[(v.week > v.week.max() - pd.Timedelta(weeks=WEEKS)) & v.topic.isin(known)]
    g = recent.groupby("creator_id").agg(
        videos=("video_id", "nunique"), topics=("topic", lambda s: sorted(set(s)))
    )
    g = g[g.videos >= 3].sort_values("videos", ascending=False)

    creators = []
    for cid, row in g.iterrows():
        rising = [t for t in row.topics
                  if trends[t]["recent_direction"] == "rising" and trends[t]["confidence"] != "low"]
        creators.append({"creator_id": cid, "matching_videos_8w": int(row.videos),
                         "topics": row.topics, "rising_topics": rising})

    return {"topics": [trends[t] for t in known], "unknown_topics": unknown, "creators": creators}

if __name__ == "__main__":
    out = trend_scout(sys.argv[1:])
    out["creators"] = out["creators"][:10]
    print(json.dumps(out, indent=2))
