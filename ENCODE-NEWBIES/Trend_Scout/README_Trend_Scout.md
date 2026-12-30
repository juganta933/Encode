# Trend Scout

An AI agent that takes a campaign goal in plain words, picks matching topics, forecasts
how many creators will post on them, and lists creators active on those topics.

Built for the "Spend It Right" problem statement (EnCode, Live2.ai).

## How it works

    Manager's goal -> Gemini picks topics -> forecasts and creator activity -> answer

| File | Purpose |
|---|---|
| `tag_data.py` | Tags videos with 18 topics using English and Hindi keywords |
| `forecast.py` | Forecasts each topic for the next 4 weeks and backtests |
| `agent.py` | `trend_scout(topics)`: topic trends and active creators |
| `country.py` | Fetches the country each channel has set |
| `llm_agent.py` | Conversational agent |

## Setup

    pip install -r requirements.txt

Put the dataset in this folder as `posts_1.csv`. It is not included in the repository.
It needs these columns: `video_id`, `creator_id`, `creator_name`, `date`, `title`, `tags`.

Set your keys (Windows PowerShell):

    $env:YOUTUBE_API_KEY="your-key"
    $env:GEMINI_API_KEY="your-key"

## Run

    python tag_data.py posts_1.csv
    python forecast.py weekly_topics.csv
    python country.py
    python llm_agent.py

Example: `We are launching a sunscreen for college students`

## Data

Public channel and video data from the YouTube Data API v3.
The analysis window is 1 December 2025 to 22 November 2026 (51 full weeks).

## Backtest

Average error in creators per week, on later test weeks (lower is better).
These results are for the unfiltered dataset of 299 creators.

| Method | Error |
|---|---|
| Average of last 8 weeks (chosen) | 1.13 |
| Exponential smoothing | 1.15 |
| Average of last 4 weeks | 1.25 |
| Damped trend | 1.65 |
| Same as last week | 1.72 |

The 80% range contained 85% of real test values.

## Limits

- Following recent momentum did worse than a plain average, so the agent does not claim
  to predict which topics will take off. `recent_direction` describes the past.
- Test windows overlap and are few, so the range check is approximate.
- Less than a year of consistent data: yearly seasonality cannot be measured.
- Keyword tagging makes mistakes and misses some videos.
- The data includes creators from several countries and languages.
- Sunscreen has very few videos, so its forecast has low confidence.
- Creator activity is not a measure of quality or audience fit.
