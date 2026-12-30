"""Train the multi-label content classifier."""
from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pandas as pd
from sklearn.metrics import classification_report, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split

from models.content_classifier import ContentClassifier

LABELED = "data/labeled/posts_labeled.csv"
MODEL_OUT = "models/content_classifier.joblib"
METRICS_OUT = "data/processed/classifier_metrics.json"


def main():
    df = pd.read_csv(LABELED)
    df = df.dropna(subset=["text", "labels"])
    df["labels"] = df["labels"].astype(str).apply(lambda x: [t.strip() for t in x.split(";") if t.strip()])
    # Prevent duplicate posts across splits.
    df = df.drop_duplicates(subset=["text"]).reset_index(drop=True)

    X = df["text"].tolist()
    y = df["labels"].tolist()

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )

    clf = ContentClassifier()
    clf.fit(X_train, y_train)
    clf.save(MODEL_OUT)

    # Evaluate.
    y_pred = clf.predict(X_test)
    # Convert to multi-hot for metrics.
    all_labels = clf.labels_
    def to_multihot(rows):
        import numpy as np
        M = np.zeros((len(rows), len(all_labels)), dtype=int)
        idx = {l: i for i, l in enumerate(all_labels)}
        for r_i, labs in enumerate(rows):
            for l in labs:
                if l in idx:
                    M[r_i, idx[l]] = 1
        return M
    Yt = to_multihot(y_test)
    Yp = to_multihot(y_pred)
    metrics = {
        "precision_micro": float(precision_score(Yt, Yp, average="micro", zero_division=0)),
        "recall_micro": float(recall_score(Yt, Yp, average="micro", zero_division=0)),
        "f1_micro": float(f1_score(Yt, Yp, average="micro", zero_division=0)),
        "f1_macro": float(f1_score(Yt, Yp, average="macro", zero_division=0)),
        "n_train": len(X_train),
        "n_test": len(X_test),
        "labels": all_labels,
    }
    os.makedirs(os.path.dirname(METRICS_OUT), exist_ok=True)
    with open(METRICS_OUT, "w") as f:
        json.dump(metrics, f, indent=2)
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
