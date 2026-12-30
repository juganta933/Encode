import json, sys
import numpy as np
import pandas as pd

H = 4            
FIRST = 16       
TEST = 12        

METHODS = {
    "last_week":    lambda y: y[-1],
    "avg_4w":       lambda y: y[-4:].mean(),
    "avg_8w":       lambda y: y[-8:].mean(),
    "smoothing":    lambda y: pd.Series(y).ewm(alpha=0.3).mean().iloc[-1],
    "damped_trend": lambda y: max(0, y[-4:].mean() + 0.5 * (y[-4:].mean() - y[-8:-4].mean())),
}

def scale(y):  
    return np.sqrt(y[-8:].mean() + 1)

def main(path):
    w = pd.read_csv(path, parse_dates=["week"])
    series = {t: g.sort_values("week").creators.to_numpy(float) for t, g in w.groupby("topic")}
    n = w.week.nunique()
    rows = []
    for t, y in series.items():
        for o in range(FIRST, n - H + 1):          
            actual, past = y[o:o + H].mean(), y[:o]
            for m, f in METHODS.items():
                p = f(past)
                rows.append((t, o, m, p, actual, (actual - p) / scale(past)))
    r = pd.DataFrame(rows, columns=["topic", "o", "method", "pred", "actual", "err"])
    r["abs"] = (r.actual - r.pred).abs()

    test_start = n - H - TEST + 1
    select = r[r.o + H <= test_start]             
    best = select.groupby("method")["abs"].mean().idxmin()
    test = r[r.o >= test_start]
    print("Error on earlier weeks (used to choose):")
    print(select.groupby("method")["abs"].mean().round(2).to_string())
    print("\nError on later test weeks:")
    print(test.groupby("method")["abs"].mean().round(2).to_string())

    b = r[r.method == best]
    inside = []
    for o in range(test_start, n - H + 1):        
        lo, hi = b[b.o + H <= o].err.quantile([0.1, 0.9])
        x = b[b.o == o]
        s = np.array([scale(series[t][:o]) for t in x.topic])
        inside += list((x.actual >= x.pred + lo * s - 1e-9) & (x.actual <= x.pred + hi * s + 1e-9))
    coverage = float(np.mean(inside))
    print(f"\nChosen: {best} | 80% range held {coverage:.0%} of real test values")

    lo, hi = b.err.quantile([0.1, 0.9])
    as_of = str((w.week.max() + pd.Timedelta(weeks=1)).date())
    out = []
    for t, y in series.items():
        mid, s, now = METHODS[best](y), scale(y), y[-8:].mean()
        low, high = max(0, mid + lo * s), mid + hi * s
        recent = y[-4:].mean()
        change = (recent - y[-12:-4].mean()) / max(y[-12:-4].mean(), 1)
        direction = "rising" if change > 0.15 else "fading" if change < -0.15 else "flat"
        out.append({
            "topic": t, "as_of": as_of, "recent_direction": direction,
            "creators_per_week_next_4w": {"low": round(low, 1), "mid": round(mid, 1), "high": round(high, 1)},
            "confidence": "low" if now < 5 or (high - low) > mid else "medium",
            "reason": f"{recent:.1f} creators a week in the last 4 weeks vs "
                      f"{y[-12:-4].mean():.1f} in the 8 weeks before",
        })
    with open("trend_scout.json", "w") as f:
        json.dump(out, f, indent=2)
    print()
    for x in out:
        v = x["creators_per_week_next_4w"]
        print(f'{x["topic"]:10} {x["recent_direction"]:7} {v["low"]:6} {v["mid"]:6} {v["high"]:6} {x["confidence"]}')

if __name__ == "__main__":
    main(sys.argv[1])
