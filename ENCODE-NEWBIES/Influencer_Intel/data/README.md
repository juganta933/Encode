# Dataset Directory

Drop the hackathon CSV files into `data/raw/`:
- `data/raw/posts.csv` — columns: `creator_name,creator_id,followers,video_id,title,date,views,likes,duration,collected_at,seconds,is_short`
- `data/raw/unseen_creators.csv` — columns: `creator_id,creator_name` (optional; if omitted, 10% of creators are held out deterministically with `--seed 42`).

## Privacy Note (Problem Statement p.9)
- `data/raw/` and `data/processed/creator_id_map.json` are gitignored so **creator names are never exposed** in any submitted reports, model files, or JSON outputs.
- All processed datasets, evaluation metrics, and Agent 2 outputs use anonymized IDs (`C001`, `C002`, ...).
- Free-text titles stored in `data/processed/anon_histories.json` (and the feature parity fixture) are scrubbed of all raw creator names/IDs during `training/prepare.py`.

## Important Data Limitations (Document for Judges)
- `followers` is a **single static snapshot** recorded at `collected_at` (`2026-12-23`), not weekly historical follower counts.
- `views` and `likes` are recorded once at `collected_at` (`2026-12-23`), so older posts had more time to accumulate views than newer posts.
- Target-post `likes` is **never** used as an input feature.
