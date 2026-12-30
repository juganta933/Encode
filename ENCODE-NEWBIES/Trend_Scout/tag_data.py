import sys
import pandas as pd

START, END = "2025-12-01", "2026-11-23"   


TOPICS = {
    "sunscreen":        r"sun ?screen|\bspf ?\d*\b|sun ?tan|uv protection|सनस्क्रीन",
    "skincare":         r"skin ?care|glowing skin|face ?wash|moisturi[sz]er|serum|cleanser|स्किन",
    "acne":             r"\bacne\b|pimple|dark spots|hyperpigmentation|पिंपल|मुहांसे",
    "haircare":         r"hair ?care|hair ?fall|dandruff|shampoo|conditioner|बाल",
    "makeup":           r"make ?up|lipstick|foundation|concealer|\bgrwm\b|मेकअप",
    "fashion":          r"outfit|fashion|\bhaul\b|kurti|saree|streetwear|साड़ी",
    "college":          r"college|hostel|lifestyle|campus|कॉलेज",
    "exams":            r"\bexams?\b|\bjee\b|\bneet\b|\bupsc\b|\bcat\b|परीक्षा",
    "fitness":          r"fitness|workout|\bgym\b|weight ?loss|cardio|योग|जिम",
    "nutrition":        r"protein|nutrition|healthy diet|meal prep|calories|डाइट",
    "food":             r"recipe|street food|cooking|biryani|रेसिपी|खाना",
    "travel":           r"\btravel|\btrip\b|vlog|itinerary|यात्रा",
    "phones":           r"smartphone|\biphone\b|\boneplus\b|samsung|mobile phone|\b5g phone",
    "laptops":          r"laptop|macbook|thinkpad|pc build",
    "gaming":           r"gaming|gameplay|\bbgmi\b|free ?fire|minecraft|\bgta\b|valorant",
    "movies":           r"\bmovies?\b|trailer|web ?series|review|फिल्म",
    "cricket":          r"cricket|\bipl\b|world cup|क्रिकेट",
    "finance":          r"stock market|invest|mutual fund|\bsip\b|credit card|शेयर",
    "ai_tools":         r"\bai\b|chatgpt|gemini|python|dsa|coding|machine learning",
    "horror":           r"horror|animation horror|haunted|ghost",
    "automobiles":      r"\bcar\b|\bbike\b|ev\b|electric vehicle|mileage|रिव्यू",
    "home_kitchen":     r"home decor|kitchen|appliance|organization|cleaning",
    "parenting":        r"parenting|baby care|toddler|mom life|पैरेंटिंग",
    "photography":      r"photography|camera|editing|lightroom|reels tips",
    "music":            r"\bsong\b|music|cover|guitar|singing|गाना",
    "books_study":      r"book review|reading|productivity|study with me",
    "comedy":           r"comedy|sketch|roast|standup|कॉमेडी",
    "pets":             r"\bdog\b|\bcat\b|puppy|pet care",
    "wellness":         r"mental health|meditation|sleep|mindfulness|ध्यान",
    "entrepreneurship": r"startup|business|side hustle|freelance|बिजनेस",
}

def main(path):
    d = pd.read_csv(path)
    d["date"] = pd.to_datetime(d["date"], format="mixed", utc=True)
    d = d[(d.date >= pd.Timestamp(START, tz="UTC")) & (d.date < pd.Timestamp(END, tz="UTC"))].copy()
    d["week"] = d.date.dt.tz_localize(None).dt.to_period("W-SUN").dt.start_time
    
    text = d.title.fillna("") + " " + d.tags.fillna("").astype(str)

    parts = []
    for topic, pattern in TOPICS.items():
        hit = d[text.str.contains(pattern, case=False, regex=True)]
        parts.append(hit[["video_id", "creator_id", "week", "title"]].assign(topic=topic))
    tagged = pd.concat(parts)

    total = d.groupby("week").size()
    grid = pd.MultiIndex.from_product([TOPICS, total.index], names=["topic", "week"])
    weekly = tagged.groupby(["topic", "week"]).agg(
        videos=("video_id", "size"), creators=("creator_id", "nunique")
    ).reindex(grid, fill_value=0).reset_index()
    weekly["share"] = weekly.videos / weekly.week.map(total)

    tagged.to_csv("video_topics.csv", index=False)
    weekly.to_csv("weekly_topics.csv", index=False)

    last = sorted(total.index)
    recent = weekly[weekly.week.isin(last[-4:])].groupby("topic").share.mean()
    before = weekly[weekly.week.isin(last[-12:-4])].groupby("topic").share.mean()
    s = tagged.groupby("topic").agg(videos=("video_id", "size"), creators=("creator_id", "nunique"))
    s["recent_vs_before"] = (recent / before).round(2)
    print(f"{len(d)} videos in window, {tagged.video_id.nunique()} tagged, {len(total)} weeks")
    print(s.sort_values("videos", ascending=False).to_string())

if __name__ == "__main__":
    main(sys.argv[1])
