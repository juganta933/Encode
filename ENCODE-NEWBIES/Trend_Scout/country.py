import requests, pandas as pd

KEY = "YOUR_API_KEY"
d = pd.read_csv("posts.csv")
ids = d.creator_id.unique().tolist()

rows = []
for i in range(0, len(ids), 50):
    r = requests.get("https://www.googleapis.com/youtube/v3/channels",
                     params={"part": "snippet", "id": ",".join(ids[i:i+50]), "key": KEY},
                     timeout=30)
    r.raise_for_status()
    for c in r.json().get("items", []):
        rows.append((c["id"], c["snippet"]["title"], c["snippet"].get("country", "unknown")))

out = pd.DataFrame(rows, columns=["creator_id", "creator_name", "country"])
out.to_csv("creator_country.csv", index=False, encoding="utf-8-sig")
print(out.country.value_counts())
