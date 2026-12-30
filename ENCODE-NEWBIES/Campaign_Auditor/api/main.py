"""FastAPI service for the Campaign Auditor."""
from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException

from auditor.campaign_auditor import CampaignAuditor
from auditor.output_schema import AuditRequest
from models.content_classifier import ContentClassifier

CLASSIFIER_PATH = os.environ.get("CLASSIFIER_PATH", "models/content_classifier.joblib")
auditor: CampaignAuditor | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global auditor
    classifier = None
    if os.path.exists(CLASSIFIER_PATH):
        try:
            classifier = ContentClassifier.load(CLASSIFIER_PATH)
        except Exception:
            classifier = None
    auditor = CampaignAuditor(classifier=classifier)
    yield


app = FastAPI(title="Campaign Auditor", lifespan=lifespan)

# Eager initialization for environments that do not run the lifespan (e.g. TestClient).
if auditor is None:
    try:
        _classifier = None
        if os.path.exists(CLASSIFIER_PATH):
            _classifier = ContentClassifier.load(CLASSIFIER_PATH)
        auditor = CampaignAuditor(classifier=_classifier)
    except Exception:
        auditor = CampaignAuditor()


@app.get("/health")
def health():
    return {"status": "ok", "model_loaded": auditor is not None}


@app.post("/campaign-auditor/audit")
def audit(payload: dict):
    if auditor is None:
        raise HTTPException(status_code=503, detail="Auditor not initialized")
    try:
        return auditor.audit(payload)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
