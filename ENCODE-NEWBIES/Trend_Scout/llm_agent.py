import json
from google import genai
from agent import trend_scout

MODEL = "gemini-3.8-flash"
client = genai.Client()   

with open("trend_scout.json") as f:
    TOPICS = [x["topic"] for x in json.load(f)]

def ask(prompt):
    return client.interactions.create(model=MODEL, input=prompt).output_text

def pick_topics(goal, current):
    reply = ask(f"""You are Trend Scout. Choose campaign topics ONLY from: {TOPICS}
Topics chosen so far: {current}
Manager says: {goal!r}
Apply the message to the current topics. Reply with only a JSON list.""")
    start, end = reply.find("["), reply.rfind("]")
    return [t for t in json.loads(reply[start:end + 1]) if t in TOPICS]

def explain(goal, result):
    facts = {"topics": result["topics"], "matching_creators": len(result["creators"])}
    return ask(f"""You are Trend Scout. Manager says: {goal!r}
Data: {json.dumps(facts)}
Answer in under 100 words. Use ONLY numbers from the data. recent_direction is what
already happened, not a prediction. Say when confidence is low. If no topics, say
the data does not cover this goal.""")

def show_creators(creators, n=10):
    import pandas as pd
    info = pd.read_csv("creator_country.csv").set_index("creator_id")

    def rank(c):
        country = info.country.get(c["creator_id"], "unknown")
        return (country not in ("IN", "unknown"), -len(c["topics"]), -c["matching_videos_8w"])

    print("\nCreators to shortlist:")
    for c in sorted(creators, key=rank)[:n]:
        cid = c["creator_id"]
        print(f'- {info.creator_name.get(cid, cid)} ({info.country.get(cid, "unknown")}): '
              f'{c["matching_videos_8w"]} videos on {", ".join(c["topics"])}')

def main():
    topics = []
    while goal := input("\nManager (Enter to quit): ").strip():
        try:
            print("Thinking...", flush=True)
            topics = pick_topics(goal, topics)
            print("Topics:", topics)
            result = trend_scout(topics)
            show_creators(result["creators"])
            print(explain(goal, result))
        except Exception as e:
            print("Could not answer, try again:", e)

if __name__ == "__main__":
    main()
