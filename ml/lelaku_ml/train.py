"""Latih model risiko trip Lelaku dari awal dan tulis artefak + laporan.

Jalankan dari folder ml/:
    python -m lelaku_ml.train

Keluaran:
- backend/app/risk/artifacts/lelaku-risk.joblib  (dipakai endpoint GET /trips/{id}/risk)
- ml/data/synthetic/lelaku_trips_synthetic.csv   (dataset Tahap 2)
- ml/reports/metrics.json, ml/reports/training-report.md, ml/reports/figures/*.png
"""

import json
from datetime import date

import joblib
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import sklearn  # noqa: E402
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier  # noqa: E402
from sklearn.inspection import permutation_importance  # noqa: E402
from sklearn.linear_model import LogisticRegression  # noqa: E402
from sklearn.metrics import (  # noqa: E402
    accuracy_score,
    brier_score_loss,
    classification_report,
    confusion_matrix,
    f1_score,
    log_loss,
    roc_auc_score,
)
from sklearn.model_selection import GroupKFold, GroupShuffleSplit, cross_val_score  # noqa: E402
from sklearn.pipeline import make_pipeline  # noqa: E402
from sklearn.preprocessing import StandardScaler  # noqa: E402

from lelaku_ml import paths, stats19, synthetic  # noqa: E402
from app.risk.features import RISK_FEATURES, RISK_LEVELS, ROAD_FEATURES, SAFE_REFERENCE, TripContext  # noqa: E402
from app.risk.predictor import RiskPredictor  # noqa: E402

SEED = 42
MODEL_VERSION = f"risk-v1-{date.today().isoformat()}"
LEVEL_LABEL_ID = {"low": "rendah", "medium": "sedang", "high": "tinggi"}


# ---------- Tahap 1 ----------


def road_candidates() -> dict:
    return {
        "logistic_regression": make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000)),
        "hist_gradient_boosting": HistGradientBoostingClassifier(max_iter=200, random_state=SEED),
    }


def train_road_model(road: pd.DataFrame) -> tuple[object, dict]:
    train, test = stats19.split_by_year(road)
    x_train, y_train = stats19.features_and_label(train)
    x_test, y_test = stats19.features_and_label(test)
    base_rate = float(y_train.mean())

    results = {}
    for name, model in road_candidates().items():
        model.fit(x_train, y_train)
        proba = model.predict_proba(x_test)[:, 1]
        results[name] = {
            "roc_auc": round(roc_auc_score(y_test, proba), 4),
            "brier": round(brier_score_loss(y_test, proba), 4),
            "log_loss": round(log_loss(y_test, proba), 4),
        }
        print(f"[road] {name}: {results[name]}")
    baseline = np.full(len(y_test), base_rate)
    results["baseline_constant"] = {
        "roc_auc": 0.5,
        "brier": round(brier_score_loss(y_test, baseline), 4),
        "log_loss": round(log_loss(y_test, baseline), 4),
    }

    best = max(road_candidates(), key=lambda name: results[name]["roc_auc"])
    final = road_candidates()[best]
    x_all, y_all = stats19.features_and_label(road)
    final.fit(x_all, y_all)  # model akhir memakai seluruh tahun
    return final, {
        "selected": best,
        "train_years": stats19.year_range(train),
        "test_year": int(test["year"].max()),
        "train_rows": int(len(train)),
        "test_rows": int(len(test)),
        "train_ksi_rate": round(base_rate, 4),
        "test_ksi_rate": round(float(y_test.mean()), 4),
        "models": results,
    }


def road_effects(road_model) -> list[dict]:
    """Prediksi P(KSI) untuk kombinasi yang mudah dibaca (dipakai di laporan)."""
    rows = []
    for motorcycle in (0, 1):
        for hour in (8, 13, 20, 2):
            for weekend in (0, 1):
                dark = int(hour >= 18 or hour < 6)
                prob = road_model.predict_proba(np.array([[hour, weekend, dark, motorcycle, 0]]))[0, 1]
                rows.append(
                    {
                        "kendaraan": "motor" if motorcycle else "mobil",
                        "jam": hour,
                        "akhir_pekan": bool(weekend),
                        "gelap": bool(dark),
                        "p_ksi": round(float(prob), 4),
                    }
                )
    return rows


# ---------- Tahap 2 ----------


def risk_candidates() -> dict:
    return {
        "logistic_regression": make_pipeline(
            StandardScaler(), LogisticRegression(max_iter=2000, class_weight="balanced")
        ),
        "random_forest": RandomForestClassifier(
            n_estimators=300, max_depth=12, min_samples_leaf=5, class_weight="balanced",
            n_jobs=-1, random_state=SEED,
        ),
        "hist_gradient_boosting": HistGradientBoostingClassifier(
            max_iter=300, learning_rate=0.05, class_weight="balanced", random_state=SEED
        ),
    }


def train_risk_model(trips: pd.DataFrame) -> tuple[object, dict, dict]:
    x, y = synthetic.features_and_label(trips)
    groups = trips["driver_id"].to_numpy()
    # Split per driver: trip dari driver yang sama tidak boleh ada di train dan test sekaligus,
    # supaya model tidak sekadar "menghafal" driver.
    train_idx, test_idx = next(GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=SEED).split(x, y, groups))
    x_train, y_train, x_test, y_test = x[train_idx], y[train_idx], x[test_idx], y[test_idx]

    comparison = {}
    for name, model in risk_candidates().items():
        cv = cross_val_score(
            model, x_train, y_train, groups=groups[train_idx], cv=GroupKFold(n_splits=5), scoring="f1_macro"
        )
        model.fit(x_train, y_train)
        predicted = model.predict(x_test)
        comparison[name] = {
            "cv_macro_f1_mean": round(float(cv.mean()), 4),
            "cv_macro_f1_std": round(float(cv.std()), 4),
            "test_macro_f1": round(f1_score(y_test, predicted, average="macro"), 4),
            "test_accuracy": round(accuracy_score(y_test, predicted), 4),
        }
        print(f"[risk] {name}: {comparison[name]}")

    best_name = max(comparison, key=lambda name: comparison[name]["cv_macro_f1_mean"])
    best = risk_candidates()[best_name].fit(x_train, y_train)
    predicted = best.predict(x_test)
    report = classification_report(y_test, predicted, target_names=list(RISK_LEVELS), output_dict=True)
    importance = permutation_importance(
        best, x_test, y_test, scoring="f1_macro", n_repeats=5, random_state=SEED, n_jobs=-1
    )
    evaluation = {
        "selected": best_name,
        "selection_rule": "macro F1 tertinggi pada 5-fold GroupKFold (per driver) di data latih",
        "train_rows": int(len(train_idx)),
        "test_rows": int(len(test_idx)),
        "comparison": comparison,
        "test_accuracy": round(accuracy_score(y_test, predicted), 4),
        "test_macro_f1": round(f1_score(y_test, predicted, average="macro"), 4),
        "per_class": {
            level: {k: round(float(v), 4) for k, v in report[level].items()} for level in RISK_LEVELS
        },
        "confusion_matrix": confusion_matrix(y_test, predicted, labels=[0, 1, 2]).tolist(),
        "permutation_importance": sorted(
            (
                {"feature": name, "mean": round(float(m), 4), "std": round(float(s), 4)}
                for name, m, s in zip(RISK_FEATURES, importance.importances_mean, importance.importances_std)
            ),
            key=lambda item: item["mean"],
            reverse=True,
        ),
    }

    final = risk_candidates()[best_name].fit(x, y)  # model akhir memakai seluruh data sintetis
    return final, evaluation, {"x_test": x_test, "y_test": y_test, "predicted": predicted}


# ---------- Laporan ----------


def save_figures(road: pd.DataFrame, trips: pd.DataFrame, road_eval: dict, risk_eval: dict) -> None:
    paths.FIGURES_DIR.mkdir(parents=True, exist_ok=True)

    by_hour = road.groupby(["hour", "is_motorcycle"])["ksi"].mean().unstack()
    fig, ax = plt.subplots(figsize=(8, 4))
    ax.plot(by_hour.index, by_hour[0] * 100, marker="o", label="Mobil")
    ax.plot(by_hour.index, by_hour[1] * 100, marker="o", label="Motor ≤125cc")
    ax.set(xlabel="Jam kejadian", ylabel="% kecelakaan berat/fatal (KSI)",
           title=f"STATS19 {stats19.year_range(road)}: proporsi KSI per jam dan jenis kendaraan")
    ax.set_xticks(range(0, 24, 2))
    ax.grid(alpha=0.3)
    ax.legend()
    fig.tight_layout()
    fig.savefig(paths.FIGURES_DIR / "stats19-ksi-per-jam.png", dpi=150)
    plt.close(fig)

    counts = trips["risk_level"].value_counts().reindex(RISK_LEVELS)
    fig, ax = plt.subplots(figsize=(5, 3.5))
    ax.bar([LEVEL_LABEL_ID[level] for level in RISK_LEVELS], counts.values, color=["#14b8a6", "#f59e0b", "#ef4444"])
    for i, value in enumerate(counts.values):
        ax.text(i, value, f"{value:,}", ha="center", va="bottom")
    ax.set(ylabel="Jumlah trip", title="Distribusi label dataset sintetis")
    fig.tight_layout()
    fig.savefig(paths.FIGURES_DIR / "distribusi-label.png", dpi=150)
    plt.close(fig)

    matrix = np.array(risk_eval["confusion_matrix"])
    fig, ax = plt.subplots(figsize=(4.8, 4.2))
    ax.imshow(matrix, cmap="Blues")
    labels = [LEVEL_LABEL_ID[level] for level in RISK_LEVELS]
    ax.set_xticks(range(3), labels)
    ax.set_yticks(range(3), labels)
    ax.set(xlabel="Prediksi", ylabel="Label sebenarnya", title="Confusion matrix (data uji)")
    for i in range(3):
        for j in range(3):
            ax.text(j, i, matrix[i, j], ha="center", va="center",
                    color="white" if matrix[i, j] > matrix.max() / 2 else "black")
    fig.tight_layout()
    fig.savefig(paths.FIGURES_DIR / "confusion-matrix.png", dpi=150)
    plt.close(fig)

    items = list(reversed(risk_eval["permutation_importance"]))
    fig, ax = plt.subplots(figsize=(7, 4))
    ax.barh([i["feature"] for i in items], [i["mean"] for i in items], xerr=[i["std"] for i in items], color="#0f766e")
    ax.set(xlabel="Penurunan macro F1 bila fitur diacak", title="Permutation importance (data uji)")
    fig.tight_layout()
    fig.savefig(paths.FIGURES_DIR / "feature-importance.png", dpi=150)
    plt.close(fig)

    comparison = risk_eval["comparison"]
    names = list(comparison)
    fig, ax = plt.subplots(figsize=(6.5, 3.5))
    ax.bar(names, [comparison[n]["test_macro_f1"] for n in names], color="#64748b")
    for i, name in enumerate(names):
        ax.text(i, comparison[name]["test_macro_f1"], f'{comparison[name]["test_macro_f1"]:.3f}', ha="center", va="bottom")
    ax.set(ylabel="Macro F1 (data uji)", ylim=(0, 1), title="Perbandingan model Tahap 2")
    fig.tight_layout()
    fig.savefig(paths.FIGURES_DIR / "perbandingan-model.png", dpi=150)
    plt.close(fig)


EXAMPLES = {
    "Mobil siang, driver berpengalaman": TripContext(
        local_hour=10, local_weekday=2, is_motorcycle=False, distance_km=6.0, driver_completed_trips=60,
        driver_avg_rating=4.8, driver_total_ratings=40, driver_cancel_rate=0.02, driver_report_count=0,
    ),
    "Motor malam, driver baru": TripContext(
        local_hour=22, local_weekday=5, is_motorcycle=True, distance_km=12.0, driver_completed_trips=1,
        driver_avg_rating=0.0, driver_total_ratings=0, driver_cancel_rate=0.0, driver_report_count=0,
    ),
    "Mobil antarkota, driver sering batal dan dilaporkan": TripContext(
        local_hour=19, local_weekday=6, is_motorcycle=False, distance_km=60.0, driver_completed_trips=25,
        driver_avg_rating=3.4, driver_total_ratings=15, driver_cancel_rate=0.3, driver_report_count=3,
    ),
}


def write_report(metrics: dict, examples: dict) -> None:
    road, risk, data = metrics["road_model"], metrics["risk_model"], metrics["synthetic_dataset"]
    lines = [
        "# Laporan Training Model Risiko Trip (LL-09)",
        "",
        f"Dihasilkan otomatis oleh `python -m lelaku_ml.train` pada {metrics['trained_at']}.",
        f"Versi model: `{metrics['model_version']}` · scikit-learn {metrics['sklearn_version']}.",
        "Penjelasan metode, asumsi, dan batasan ada di `docs/ml-risk-detection.md`.",
        "",
        "## Tahap 1 — Road model (data nyata UK STATS19)",
        "",
        f"- Baris data: {road['data']['rows']:,} kendaraan (mobil/taksi dan motor ≤125cc) dalam kecelakaan "
        f"{road['data']['years']}.",
        f"- Proporsi kecelakaan berat/fatal (KSI): {road['data']['ksi_rate']:.1%}.",
        f"- Validasi temporal: latih {road['evaluation']['train_years']} ({road['evaluation']['train_rows']:,} baris), "
        f"uji {road['evaluation']['test_year']} ({road['evaluation']['test_rows']:,} baris).",
        f"- Model terpilih: `{road['evaluation']['selected']}` (ROC-AUC tertinggi).",
        "",
        "| Model | ROC-AUC | Brier | Log loss |",
        "| --- | --- | --- | --- |",
    ]
    for name, m in road["evaluation"]["models"].items():
        lines.append(f"| {name} | {m['roc_auc']:.4f} | {m['brier']:.4f} | {m['log_loss']:.4f} |")
    lines += [
        "",
        "Proporsi KSI aktual per jenis kendaraan dan kondisi cahaya:",
        "",
        "| Kendaraan | Cahaya | Proporsi KSI | Jumlah baris |",
        "| --- | --- | --- | --- |",
    ]
    for row in road["data"]["ksi_rate_by_vehicle_and_light"]:
        lines.append(f"| {row['vehicle']} | {row['light']} | {row['ksi_rate']:.1%} | {row['rows']:,} |")
    lines += [
        "",
        "Prediksi road model untuk beberapa kombinasi (jalan dalam kota):",
        "",
        "| Kendaraan | Jam | Akhir pekan | Gelap | P(KSI) |",
        "| --- | --- | --- | --- | --- |",
    ]
    for row in road["effects"]:
        lines.append(
            f"| {row['kendaraan']} | {row['jam']:02d}.00 | {'ya' if row['akhir_pekan'] else 'tidak'} | "
            f"{'ya' if row['gelap'] else 'tidak'} | {row['p_ksi']:.1%} |"
        )
    lines += [
        "",
        "![KSI per jam](figures/stats19-ksi-per-jam.png)",
        "",
        "## Tahap 2 — Dataset sintetis",
        "",
        f"- {data['n_trips']:,} trip dari {data['n_drivers']:,} driver sintetis (seed {data['seed']}).",
        f"- Distribusi label: " + ", ".join(f"{LEVEL_LABEL_ID[k]} {v:,} ({v / data['n_trips']:.0%})" for k, v in data["label_counts"].items()) + ".",
        f"- Batas skor laten: low < {data['label_cutoffs'][0]:.3f} ≤ medium < {data['label_cutoffs'][1]:.3f} ≤ high.",
        "- Berkas: `ml/data/synthetic/lelaku_trips_synthetic.csv`.",
        "",
        "![Distribusi label](figures/distribusi-label.png)",
        "",
        "## Tahap 2 — Risk model",
        "",
        f"Split per driver (GroupShuffleSplit 80/20): latih {risk['train_rows']:,} trip, uji {risk['test_rows']:,} trip. "
        f"Pemilihan model: {risk['selection_rule']}.",
        "",
        "| Model | CV macro F1 (mean ± sd) | Uji macro F1 | Uji accuracy |",
        "| --- | --- | --- | --- |",
    ]
    for name, m in risk["comparison"].items():
        mark = " **(terpilih)**" if name == risk["selected"] else ""
        lines.append(
            f"| {name}{mark} | {m['cv_macro_f1_mean']:.4f} ± {m['cv_macro_f1_std']:.4f} | "
            f"{m['test_macro_f1']:.4f} | {m['test_accuracy']:.4f} |"
        )
    lines += [
        "",
        f"Model terpilih pada data uji: accuracy **{risk['test_accuracy']:.4f}**, macro F1 **{risk['test_macro_f1']:.4f}**.",
        "",
        "| Kelas | Precision | Recall | F1 | Support |",
        "| --- | --- | --- | --- | --- |",
    ]
    for level, m in risk["per_class"].items():
        lines.append(
            f"| {LEVEL_LABEL_ID[level]} | {m['precision']:.4f} | {m['recall']:.4f} | {m['f1-score']:.4f} | {int(m['support'])} |"
        )
    cm = risk["confusion_matrix"]
    lines += [
        "",
        "Confusion matrix (baris = label sebenarnya, kolom = prediksi):",
        "",
        "| | rendah | sedang | tinggi |",
        "| --- | --- | --- | --- |",
    ]
    for level, row in zip(RISK_LEVELS, cm):
        lines.append(f"| **{LEVEL_LABEL_ID[level]}** | {row[0]} | {row[1]} | {row[2]} |")
    lines += [
        "",
        "![Confusion matrix](figures/confusion-matrix.png)",
        "",
        "Permutation importance (penurunan macro F1 bila fitur diacak):",
        "",
        "| Fitur | Rata-rata | Simpangan baku |",
        "| --- | --- | --- |",
    ]
    for item in risk["permutation_importance"]:
        lines.append(f"| `{item['feature']}` | {item['mean']:.4f} | {item['std']:.4f} |")
    lines += [
        "",
        "![Feature importance](figures/feature-importance.png)",
        "",
        "![Perbandingan model](figures/perbandingan-model.png)",
        "",
        "## Contoh inferensi",
        "",
    ]
    for title, result in examples.items():
        factors = "; ".join(f"{f['message']} (dampak {f['impact']:.2f})" for f in result["top_factors"]) or "tidak ada faktor menonjol"
        lines += [
            f"**{title}** → `{result['risk_level']}` (skor {result['risk_score']:.2f}, "
            f"P(KSI jalan) {result['road_ksi_prob']:.1%})",
            "",
            f"- Probabilitas: rendah {result['probabilities']['low']:.0%}, sedang {result['probabilities']['medium']:.0%}, "
            f"tinggi {result['probabilities']['high']:.0%}",
            f"- Faktor teratas: {factors}",
            "",
        ]
    (paths.REPORTS_DIR / "training-report.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    print("Tahap 1: memuat STATS19 ...")
    road = stats19.load_road_dataset()
    road_model, road_eval = train_road_model(road)

    print("Tahap 2: membuat dataset sintetis ...")
    trips = synthetic.generate(road_model)
    paths.SYNTHETIC_DIR.mkdir(parents=True, exist_ok=True)
    trips.to_csv(paths.SYNTHETIC_DIR / "lelaku_trips_synthetic.csv", index=False)
    risk_model, risk_eval, _ = train_risk_model(trips)

    reference = dict(SAFE_REFERENCE)
    reference["road_ksi_prob"] = float(trips["road_ksi_prob"].median())
    reference["distance_km"] = float(trips["distance_km"].median())
    artifact = {
        "model_version": MODEL_VERSION,
        "road_model": road_model,
        "risk_model": risk_model,
        "road_features": ROAD_FEATURES,
        "risk_features": RISK_FEATURES,
        "reference": reference,
        "sklearn_version": sklearn.__version__,
        "trained_at": date.today().isoformat(),
    }
    paths.ARTIFACT_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, paths.ARTIFACT_PATH, compress=3)

    predictor = RiskPredictor.load(paths.ARTIFACT_PATH)
    examples = {}
    for title, context in EXAMPLES.items():
        result = predictor.predict(context)
        examples[title] = {
            "risk_level": result.risk_level,
            "risk_score": result.risk_score,
            "road_ksi_prob": result.road_ksi_prob,
            "probabilities": result.probabilities,
            "top_factors": [vars(f) for f in result.top_factors],
        }

    metrics = {
        "model_version": MODEL_VERSION,
        "trained_at": artifact["trained_at"],
        "sklearn_version": sklearn.__version__,
        "artifact_size_kb": round(paths.ARTIFACT_PATH.stat().st_size / 1024, 1),
        "road_model": {"data": stats19.summarize(road), "evaluation": road_eval, "effects": road_effects(road_model)},
        "synthetic_dataset": {
            **synthetic.describe_constants(),
            "label_counts": {RISK_LEVELS[k]: int(v) for k, v in trips["risk_label"].value_counts().sort_index().items()},
            "label_cutoffs": trips.attrs["label_cutoffs"],
            "road_ksi_mean_sd": trips.attrs["road_mean_sd"],
        },
        "risk_model": risk_eval,
        "reference_values": reference,
        "examples": examples,
    }
    paths.REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    (paths.REPORTS_DIR / "metrics.json").write_text(json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8")
    save_figures(road, trips, road_eval, risk_eval)
    write_report(metrics, examples)
    print(f"Selesai. Artefak: {paths.ARTIFACT_PATH} ({metrics['artifact_size_kb']} KB)")


if __name__ == "__main__":
    main()
