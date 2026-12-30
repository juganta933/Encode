from auditor.trust_score import TrustScorer


def test_trust_score_penalty():
    scorer = TrustScorer()
    flags = [{"type": "view_spike", "severity": "high", "evidence_post_ids": ["P1", "P2"]}]
    score, applied = scorer.score(flags)
    assert score < 1.0
    assert len(applied) == 1


def test_trust_score_no_double_count():
    scorer = TrustScorer()
    flags = [
        {"type": "view_spike", "severity": "high", "evidence_post_ids": ["P1", "P2"]},
        {"type": "isolation_forest_anomaly", "severity": "low", "evidence_post_ids": ["P1", "P2"]},
    ]
    score, applied = scorer.score(flags)
    # second should be skipped due to overlap
    assert len(applied) == 1
