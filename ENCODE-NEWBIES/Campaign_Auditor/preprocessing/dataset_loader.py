"""Load the YouNiverse-style YouTube metadata CSV in a streaming/chunked way."""
from __future__ import annotations

import pandas as pd
from typing import Iterator


def iter_posts_chunks(path: str, chunksize: int = 50000) -> Iterator[pd.DataFrame]:
    """Yield chunks of the raw posts CSV without loading the whole file."""
    for chunk in pd.read_csv(path, chunksize=chunksize, low_memory=False):
        yield chunk


def load_posts(path: str, chunksize: int = 50000) -> pd.DataFrame:
    """Load the whole dataset by concatenating chunks (convenience; use chunks for huge files)."""
    chunks = list(iter_posts_chunks(path, chunksize=chunksize))
    if not chunks:
        return pd.DataFrame()
    return pd.concat(chunks, ignore_index=True)
