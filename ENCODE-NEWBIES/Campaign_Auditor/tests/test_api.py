from fastapi.testclient import TestClient

from api.main import app


def test_health():
    client = TestClient(app)
    r = client.get("/health")
    assert r.status_code == 200


def test_audit_endpoint():
    client = TestClient(app)
    payload = {
        "as_of_date": "2019-07-07",
        "creator_id": "C001",
        "past_posts": [
            {"post_id": "P101", "post_date": "2019-06-20", "title": "skincare routine", "description": "beauty", "tags": ["skincare"], "views": 22000, "likes": 1500},
        ],
        "brief": {"topics": ["skincare"], "avoid": []},
    }
    r = client.post("/campaign-auditor/audit", json=payload)
    assert r.status_code == 200
    data = r.json()
    assert data["agent"] == "campaign_auditor"
    assert "trust_score" in data
