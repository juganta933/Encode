"""Multi-label content classifier (Component D)."""
from __future__ import annotations

import joblib
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.multiclass import OneVsRestClassifier
from sklearn.preprocessing import MultiLabelBinarizer


class ContentClassifier:
    def __init__(self, embedder=None, model_name: str = "all-MiniLM-L6-v2"):
        self.embedder = embedder
        self.model_name = model_name
        self.mlb = MultiLabelBinarizer()
        self.model = None
        self.labels_: list[str] = []

    def _embedder(self):
        if self.embedder is not None:
            return self.embedder
        from models.topic_switch_detector import get_embedder
        return get_embedder(self.model_name)

    def fit(self, texts: list[str], labels: list[list[str]]):
        emb = self._embedder()
        X = emb.encode(list(texts), show_progress_bar=False, convert_to_numpy=True)
        self.mlb.fit(labels)
        Y = self.mlb.transform(labels)
        self.labels_ = list(self.mlb.classes_)
        if Y.shape[1] == 0:
            raise ValueError("No labels provided")
        clf = OneVsRestClassifier(LogisticRegression(max_iter=1000, class_weight="balanced"))
        clf.fit(X, Y)
        self.model = clf
        return self

    def _encode(self, texts):
        emb = self._embedder()
        return emb.encode(list(texts), show_progress_bar=False, convert_to_numpy=True)

    def predict_proba(self, texts: list[str]) -> np.ndarray:
        if self.model is None:
            raise RuntimeError("Model not trained or loaded")
        X = self._encode(texts)
        # OneVsRest predict_proba returns list of arrays; stack.
        probas = self.model.predict_proba(X)
        if isinstance(probas, list):
            return np.column_stack([p[:, 1] if p.shape[1] > 1 else p.ravel() for p in probas])
        return probas

    def predict(self, texts: list[str], threshold: float = 0.5) -> list[list[str]]:
        if self.model is None:
            raise RuntimeError("Model not trained or loaded")
        P = self.predict_proba(texts)
        out = []
        for row in P:
            labs = [self.labels_[j] for j in range(len(self.labels_)) if row[j] >= threshold]
            if not labs:
                # Fall back to top-1 to avoid empty predictions.
                j = int(np.argmax(row))
                labs = [self.labels_[j]]
            out.append(labs)
        return out

    def save(self, path: str):
        payload = {
            "model": self.model,
            "mlb": self.mlb,
            "labels": self.labels_,
            "model_name": self.model_name,
        }
        joblib.dump(payload, path)

    @classmethod
    def load(cls, path: str, embedder=None):
        payload = joblib.load(path)
        obj = cls(embedder=embedder, model_name=payload.get("model_name", "all-MiniLM-L6-v2"))
        obj.model = payload["model"]
        obj.mlb = payload["mlb"]
        obj.labels_ = payload["labels"]
        return obj
