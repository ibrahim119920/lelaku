"""Test pipeline training tanpa mengunduh STATS19 (memakai CSV mini buatan sendiri)."""

import numpy as np
import pandas as pd
import pytest

from lelaku_ml import paths, stats19, synthetic
from lelaku_ml.train import risk_candidates
from app.risk.features import RISK_FEATURES, ROAD_FEATURES


class FakeRoadModel:
    """Road model tiruan: motor & gelap -> peluang KSI lebih tinggi."""

    def predict_proba(self, rows):
        rows = np.asarray(rows)
        p = 0.15 + 0.08 * rows[:, ROAD_FEATURES.index("is_motorcycle")] + 0.05 * rows[:, ROAD_FEATURES.index("is_dark")]
        return np.column_stack([1 - p, p])


@pytest.fixture
def mini_stats19(tmp_path, monkeypatch):
    collisions = pd.DataFrame(
        {
            "collision_index": ["a", "b", "c", "d", "e"],
            "collision_year": [2024, 2024, 2025, 2025, 2025],
            "collision_severity": [1, 3, 2, 3, 3],
            "day_of_week": [1, 3, 7, 4, 2],  # Minggu, Selasa, Sabtu, Rabu, Senin
            "time": ["23:15", "08:05", "02:40", "13:00", "bad"],
            "light_conditions": [4, 1, 6, 1, 1],
            "urban_or_rural_area": [1, 2, 1, 1, 1],
        }
    )
    vehicles = pd.DataFrame(
        {
            "collision_index": ["a", "b", "c", "d", "d", "e"],
            "vehicle_type": [9, 3, 2, 8, 19, 9],  # 19 (van) harus dibuang
        }
    )
    collision_csv, vehicle_csv = tmp_path / "c.csv", tmp_path / "v.csv"
    collisions.to_csv(collision_csv, index=False)
    vehicles.to_csv(vehicle_csv, index=False)
    monkeypatch.setattr(paths, "STATS19_COLLISION_CSV", collision_csv)
    monkeypatch.setattr(paths, "STATS19_VEHICLE_CSV", vehicle_csv)
    monkeypatch.setattr(stats19, "download_if_missing", lambda: None)


def test_stats19_mapping(mini_stats19):
    road = stats19.load_road_dataset()
    # Baris "e" (jam tidak valid) dan kendaraan van dibuang.
    assert len(road) == 4
    assert tuple(road.columns[: len(ROAD_FEATURES)]) == ROAD_FEATURES
    first = road.iloc[0]  # collision a: mobil, 23.xx, Minggu, gelap, urban, fatal
    assert (first.hour, first.is_weekend, first.is_dark, first.is_motorcycle, first.is_rural, first.ksi) == (23, 1, 1, 0, 0, 1)
    assert road["is_motorcycle"].tolist() == [0, 1, 1, 0]
    assert road["ksi"].tolist() == [1, 0, 1, 0]


def test_stats19_split_uses_latest_year_as_test(mini_stats19):
    train, test = stats19.split_by_year(stats19.load_road_dataset())
    assert set(train["year"]) == {2024} and set(test["year"]) == {2025}


def test_synthetic_is_deterministic_and_labelled():
    a = synthetic.generate(FakeRoadModel(), n_trips=2000, seed=7)
    b = synthetic.generate(FakeRoadModel(), n_trips=2000, seed=7)
    pd.testing.assert_frame_equal(a, b)

    shares = a["risk_level"].value_counts(normalize=True)
    assert shares["low"] == pytest.approx(0.60, abs=0.01)
    assert shares["medium"] == pytest.approx(0.28, abs=0.01)
    assert shares["high"] == pytest.approx(0.12, abs=0.01)
    assert set(RISK_FEATURES) <= set(a.columns)
    assert a["distance_km"].between(1, 150).all()
    assert a["local_hour"].between(0, 23).all()
    assert (a.loc[a["driver_total_ratings"] == 0, "driver_avg_rating"] == 0).all()


def test_problem_drivers_are_riskier():
    trips = synthetic.generate(FakeRoadModel(), n_trips=5000, seed=1)
    by_type = trips.groupby("driver_is_problem")["risk_label"].mean()
    assert by_type[1] > by_type[0]


def test_latent_score_components_point_the_right_way():
    base = {
        "road_ksi_prob": 0.2, "is_dark": 0, "is_motorcycle": 0, "distance_km": 5.0, "driver_completed_trips": 50,
        "driver_avg_rating": 4.8, "driver_total_ratings": 30, "driver_cancel_rate": 0.0, "driver_report_count": 0,
    }
    worse = {
        "road_ksi_prob": 0.3, "is_dark": 1, "is_motorcycle": 1, "distance_km": 60.0, "driver_completed_trips": 0,
        "driver_avg_rating": 3.0, "driver_cancel_rate": 0.3, "driver_report_count": 3,
    }
    reference = synthetic.latent_score(pd.DataFrame([base]), 0.2, 0.05)[0]
    for feature, value in worse.items():
        changed = synthetic.latent_score(pd.DataFrame([base | {feature: value}]), 0.2, 0.05)[0]
        assert changed > reference, feature


def test_candidate_models_learn_better_than_chance():
    trips = synthetic.generate(FakeRoadModel(), n_trips=3000, seed=3)
    x, y = synthetic.features_and_label(trips)
    model = risk_candidates()["hist_gradient_boosting"].fit(x[:2400], y[:2400])
    accuracy = (model.predict(x[2400:]) == y[2400:]).mean()
    assert accuracy > 0.7  # tebakan mayoritas = 0.60
