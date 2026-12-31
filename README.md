# Spend It Right — AI-Native Creator Campaign Planner

> **UDGAM 27 · EnCode (Code to Innovate) × Live2.ai Problem Statement**  
> An AI-native budget ledger and co-pilot that turns a plain-English campaign brief and a fixed rupee budget into an auditable, optimized creator spending plan.

- **Live Web App (Vercel):** https://encode-sepia.vercel.app/
- **Backend API (Render):** https://spenditright-backend.onrender.com/
- **GitHub Repository:** https://github.com/juganta933/Encode
- **2-Minute Demo Video:** https://drive.google.com/file/d/1beHzFvF8vANYWyPWsP05x-d7TyfF14a-/view?usp=sharing
- **5-Page PDF Report:** https://drive.google.com/file/d/1Um48mVeyxAjKT0PZA8Lr5Ncbd5FPn1m3/view?usp=drive_link


---

## 1. The Core Idea & Problem Statement

Brand managers currently plan influencer campaigns by searching databases, exporting spreadsheets, and guessing based on vanity follower counts. **Spend It Right** replaces that workflow with an AI-native co-pilot:

1. **Goal-First:** A manager enters a brand, product, campaign goal, topics, exclusions (e.g., `"medical claim"`), and a fixed INR budget (e.g., `₹10,00,000`).
2. **Three Specialist ML Agents:**
   - **Trend Scout** identifies growing topics and momentum from historical creator posts.
   - **Influencer Intel** predicts each creator's next-post view count as a calibrated **80% confidence interval** (`low`, `median`, `high`).
   - **Campaign Auditor** scores **trust** (engagement/posting anomaly detection) and **campaign fit** (semantic topic relevance & exclusion checks).
3. **Exact Mathematical Optimization:** A **HiGHS MILP** solver allocates the budget across creators and post counts (`1–3` posts) under hard business rules.
4. **Strict Separation of LLM & Numbers:** The LLM (Gemini) only parses briefs, explains recommendations, and translates manager pushback (e.g., *"What if the budget is 6 lakh?"*) into re-plan actions. **The LLM never invents a single number.**

---

## 2. System Architecture

```text
+-------------------------------------------------------------------+
|  Frontend (Vercel · Next.js 15 + TypeScript + Tailwind + Recharts) |
|  - Sketchbook UI (light/dark) · Segmented Budget Bar · Chat Panel |
+---------------------------------+---------------------------------+
                                  | HTTPS / REST
                                  v
+-------------------------------------------------------------------+
|  Backend (Render · Node 22 + Express 5 + Zod + HiGHS MILP)        |
|  - In-process Agent 2: Influencer Intel (ONNX Runtime)            |
|  - LLM Co-pilot: Gemini (brief parsing + plan-grounded chat)      |
|  - Email Ledger: Brevo transactional HTML summary on approval     |
+--------+------------------------+------------------------+--------+
         |                        |                        |
         v                        v                        v
+-----------------+    +--------------------+    +------------------+
|  MongoDB Atlas  |    |  Trend Scout       |    | Campaign Auditor |
|  (54,708 posts, |    |  (Render · FastAPI)|    | (Render/FastAPI) |
|  briefs, plans) |    |  30 bilingual      |    | MiniLM + LogReg  |
|                 |    |  topic domains     |    | + IsolationForest|
+-----------------+    +--------------------+    +------------------+
```

### How Disagreements Between Agents Are Settled
If **Trend Scout** flags a creator as riding a fast-growing topic, but **Campaign Auditor** detects suspicious engagement or excluded content:
- Creators with **excluded content**, **`trust_score < MIN_TRUST` (0.4)**, or **`fit_score < MIN_FIT` (0.3)** are **rejected** with explicit reason codes (`EXCLUDED_CONTENT`, `LOW_TRUST`, `LOW_FIT`, `BANNED_BY_MANAGER`) and shown transparently in the **Rejected Creators** ledger.
- Eligible creators enter the **HiGHS MILP** objective function:
  $$\text{Value} = \text{median\_views} \times \text{post\_weight}(k) \times \text{fit} \times \text{trust} \times \text{trend\_bonus} \times \text{range\_penalty}$$
  where wider uncertainty ranges (`high - low`) are penalized and manager **Lock / Remove** overrides are enforced as hard MILP constraints.

---

## 3. The Three Agents & Verified Evaluation Results

### Agent 1: Trend Scout (`ENCODE-NEWBIES/Trend_Scout`)
- **Method:** 30-domain English/Hindi/Hinglish regex classifier + 8-week moving-average forecaster & log-ratio momentum (`log((recent_8w + 1) / (older + 1))`), exposed via FastAPI (`POST /trend-scout/run`).
- **Backtest (51 weeks, Dec 2025 – Nov 2026):**
  - 8-week average MAE: **1.13 creators/week** (beating exponential smoothing `1.15`, 4-week average `1.25`, damped trend `1.65`, and naive last-week `1.72`).
  - Empirical 80% interval coverage: **85%**.
- **LLM Independence:** Runs 100% locally with zero LLM API calls.

### Agent 2: Influencer Intel (`ENCODE-NEWBIES/Influencer_Intel`)
- **Method:** `lightgbm_quantile` (`q10`, `q50`, `q90`) predicting log-ratio `y = log((views + 1) / (usual_views + 1))`, exported to **ONNX** (`models/intel_q10.onnx`, `intel_q50.onnx`, `intel_q90.onnx`) with **Conformalised Quantile Regression (CQR)** (`q_hat = 0.13232`, `prediction_shrinkage = 0.90`). Uses 26 strictly past-only, scale-normalized features.
- **Held-Out Temporal & Unseen-Creator Results (`intel-q-4`):**

| Split | Posts | Creators | Model MAE(`y`) | Usual Baseline MAE(`y`) | Last-3 Baseline MAE(`y`) | Calibrated 80% Coverage | Spearman(`views`) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `seen_test` | 3,265 | 101 | **0.8345** | 0.9136 | 1.0750 | **79.9%** | 0.844 |
| `unseen_test` (same window) | 401 | 18 | **0.8811** | 1.0520 | 1.2848 | **78.5%** | 0.787 |
| `unseen_all` | 2,989 | 20 | **0.8479** | 0.9450 | 1.1422 | **78.8%** | 0.888 |

### Agent 3: Campaign Auditor (`ENCODE-NEWBIES/Campaign_Auditor`)
- **Method:**
  - **Trust Score:** Robust MAD Z-scores on `log1p(views)` and like-to-view ratios, Isolation Forest anomaly detection, posting-gap ratio, and `all-MiniLM-L6-v2` topic-switch detection.
  - **Campaign Fit Score:** `SentenceTransformer` cosine similarity against brief topics + `OneVsRest` Logistic Regression (`content_classifier.joblib`), minus excluded-content penalties.
- **Evaluation (`evaluation_report.json`):** `recall = 1.0`, `precision = 0.375`, `F1 = 0.545`, `hits@10 = 5` (vs. `3.69` random baseline).

---

## 4. Tech Stack & Cloud Deployment Architecture

| Component | Technology | Hosting Platform | Why Chosen |
| --- | --- | --- | --- |
| **Frontend** | Next.js 15 (App Router), TypeScript, Tailwind CSS, Recharts | **Vercel** | Zero-config Next.js SSR/static hosting, global CDN for assets/logos, automatic HTTPS. |
| **Backend + Agent 2** | Node.js 22, Express 5, Zod, `highs` (MILP), `onnxruntime-node`, Gemini API, Brevo | **Render (Node)** | Runs Influencer Intel ONNX natively in-process with zero Python HTTP overhead; built-in MongoDB & Brevo integration. |
| **Agent 1 (Trend Scout)** | Python 3, FastAPI, Uvicorn, Pydantic | **Render (Python)** | Lightweight (< 100 MB RAM) stateless regex + momentum microservice. |
| **Agent 3 (Campaign Auditor)** | Python 3, FastAPI, PyTorch (CPU), `sentence-transformers`, `scikit-learn` | **Render (Python)** | Decoupled ML microservice using CPU-only PyTorch wheels (`--extra-index-url https://download.pytorch.org/whl/cpu`) to stay compact. |
| **Database** | MongoDB Atlas (M0) | **MongoDB Atlas** | Stores 54,708 historical posts, campaign briefs, and versioned plans; includes an automatic in-memory CSV fallback when `MONGODB_URI` is unset. |

---

## 5. Limitations, Storage Constraints & Honest Disclosures

### Data & Model Limitations
1. **Static Crawl-Time Snapshots (Leakage Risk):** Public YouTube metadata (`posts.csv`: **54,708 posts** across **299 creators**, `2012–2026`, collected `23–25 Dec 2026`) captures `followers` and `views` at crawl time rather than historical weekly time series. Older posts had more time to accumulate views. Target-post `likes` and future posts (`post_date >= as_of_date`) are strictly excluded.
2. **Creator Count & Format Skew:** The dataset contains **299 creators** (1 shy of the 300 guide minimum), and ~70% of posts are YouTube Shorts.
3. **Multilingual Titles:** Titles include Hindi, Telugu, and Hinglish; `Campaign_Auditor` uses English `all-MiniLM-L6-v2` embeddings, which reduces semantic precision on non-English titles (whereas `Trend_Scout` includes explicit Hindi/Hinglish patterns).
4. **Simulated Pricing & Heuristic Trust Labels:** Creator per-post rates are simulated by follower tier (`<10k: ₹5,000`, `10k+: ₹12,000`, `50k+: ₹40,000`, `250k+: ₹1,20,000`, `1M+: ₹3,00,000`), and trust anomalies reflect observable statistical patterns rather than verified fraud.

### Infrastructure & Storage Limitations (Free-Tier Deployment)
1. **Render Free Tier Sleep (15-min Idle) & 100s Request Timeout:** Render free web services spin down after 15 minutes of inactivity (~30–50s cold start) and enforce a **100-second HTTP timeout**. We mitigate this using **UptimeRobot** `/health` keep-alive pings every 10 minutes, parallel creator batching, a 6-post auditor window, and an in-memory auditor cache.
2. **Render Free Tier RAM (512 MB):** Loading PyTorch + `all-MiniLM-L6-v2` approaches the 512 MB limit. To guarantee stability, we install CPU-only PyTorch wheels and wrap remote agent calls with automatic per-creator fallbacks in `backend/src/agents/index.js`.
3. **MongoDB Atlas M0 Storage (512 MB) & GitHub File Limits (100 MB):** The 59.3 MB `posts.csv` dataset is excluded from Git via `.gitignore` and imported once into MongoDB Atlas (`npm run import`), leaving ample room within the 512 MB free cluster limit.
4. **Email Asset Caching (Gmail Proxy):** Gmail strips inline `<svg>` and `data:image/png;base64` URIs; the approval email serves a 128×128 PNG over HTTPS from Vercel with cache-busting (`?v=2`).

---

## 6. Running Locally

### Prerequisites
- Node.js `v22+`
- Python `3.11+`
- MongoDB Atlas URI (optional; runs in memory mode with `posts.csv` or built-in demo data if omitted)

### Setup & Start
```bash
# 1. Build Influencer Intel (ONNX + TypeScript)
cd ENCODE-NEWBIES/Influencer_Intel && npm install && npm run build

# 2. Start Trend Scout (port 8001)
cd ../Trend_Scout && pip install -r requirements.txt
python -m uvicorn api:app --port 8001

# 3. Start Campaign Auditor (port 8000)
cd ../Campaign_Auditor && pip install -r requirements.txt
python -m uvicorn api.main:app --port 8000

# 4. Start Backend (port 4000)
cd ../../backend && npm install && cp .env.example .env
npm run dev

# 5. Start Frontend (port 3000)
cd ../frontend && npm install
npm run dev
```

### Verification & Automated Tests
- **Influencer Intel (Leakage, Parity & Zod tests):** `cd ENCODE-NEWBIES/Influencer_Intel && npm run test:node` and `pytest tests/test_leakage.py`
- **Campaign Auditor (Unit & API tests):** `cd ENCODE-NEWBIES/Campaign_Auditor && pytest -q`
- **Frontend Type Check & Production Build:** `cd frontend && npx tsc --noEmit && npm run build`
