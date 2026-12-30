import os

from models.content_classifier import ContentClassifier


def test_classifier_load_and_predict():
    path = "models/content_classifier.joblib"
    if not os.path.exists(path):
        return
    clf = ContentClassifier.load(path)
    preds = clf.predict(["My sunscreen skincare routine"])
    assert len(preds) == 1
    assert len(preds[0]) >= 1
