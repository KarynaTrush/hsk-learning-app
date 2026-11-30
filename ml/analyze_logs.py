import argparse
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score
from sklearn.preprocessing import StandardScaler

HERE = Path(__file__).resolve().parent
RED = "#C83E34"
GREEN = "#4F7942"
GOLD = "#D4A843"
GRAY = "#9A948A"
GAP_EDGES = [0, 1 / 24, 1, 2, 4, 8, 16, 10000]
GAP_LABELS = ["< 1h", "1h – 1d", "1–2d", "2–4d", "4–8d", "8–16d", "> 16d"]
FEATURES = ["log_prev_attempts", "prev_rate", "last_correct", "log_days_since", "learner_rate"]


def md_table(df, digits=3):
    cols = list(df.columns)
    lines = ["| " + " | ".join(cols) + " |", "|" + "|".join("---" for _ in cols) + "|"]
    for row in df.astype(object).itertuples(index=False):
        cells = [f"{v:.{digits}f}" if isinstance(v, (float, np.floating)) else str(v) for v in row]
        lines.append("| " + " | ".join(cells) + " |")
    return "\n".join(lines)


def wilson(successes, total, z=1.96):
    if total == 0:
        return 0.0, 0.0
    p = successes / total
    denom = 1 + z * z / total
    centre = (p + z * z / (2 * total)) / denom
    half = z * np.sqrt(p * (1 - p) / total + z * z / (4 * total * total)) / denom
    return max(0.0, centre - half), min(1.0, centre + half)


def to_bool(series):
    if series.dtype == bool:
        return series
    return series.astype(str).str.strip().str.lower().isin(["true", "t", "1", "yes"])


def load_answers(path):
    df = pd.read_csv(path)
    if "learner" not in df.columns:
        df["learner"] = df["user_id"]
    df["correct"] = to_bool(df["correct"])
    df["created_at"] = pd.to_datetime(df["created_at"], utc=True, errors="coerce")
    df["response_ms"] = pd.to_numeric(df.get("response_ms"), errors="coerce")
    for col in ("skill", "exercise_type"):
        df[col] = df.get(col, pd.Series(index=df.index, dtype=object)).fillna("N/A")
    return df.dropna(subset=["created_at"]).sort_values("created_at").reset_index(drop=True)


def load_recs(path):
    df = pd.read_csv(path)
    if "learner" not in df.columns:
        df["learner"] = df["user_id"]
    df["created_at"] = pd.to_datetime(df["created_at"], utc=True, errors="coerce")
    return df.dropna(subset=["created_at"]).reset_index(drop=True)


def demo_logs(n_learners, days, seed):
    rng = np.random.default_rng(seed)
    skills = {"vocab": ["choice", "match"], "listening": ["audio"], "writing": ["write"], "tones": ["tone-record"], "grammar": ["order", "fill"]}
    words = [f"字{i}" for i in range(220)]
    difficulty = rng.normal(0, 1, len(words))
    rows, recs = [], []
    start = pd.Timestamp("2026-10-01", tz="UTC")
    for learner in range(n_learners):
        ability = rng.normal(0, 0.7)
        strength = {}
        last_seen = {}
        active_days = np.sort(rng.choice(days, size=int(rng.integers(5, days)), replace=False))
        for day in active_days:
            moment = start + pd.Timedelta(days=int(day), hours=float(rng.uniform(7, 22)))
            for _ in range(int(rng.integers(8, 30))):
                w = int(rng.integers(0, len(words)))
                gap = (moment - last_seen[w]).total_seconds() / 86400 if w in last_seen else None
                s = strength.get(w, 0.6)
                if gap is None:
                    p = 1 / (1 + np.exp(-(ability - difficulty[w] - 0.6)))
                else:
                    p = 0.25 + 0.75 * np.exp(-gap / (s * 3)) * (1 / (1 + np.exp(-(ability - difficulty[w] + 1.0))))
                ok = bool(rng.random() < p)
                strength[w] = s * (1.6 if ok else 0.7) + (0.1 if ok else 0)
                last_seen[w] = moment
                skill = str(rng.choice(list(skills)))
                rt = float(rng.lognormal(7.6 if ok else 8.1, 0.45))
                rows.append(dict(learner=f"L{learner:03d}", hanzi=words[w], correct=ok, response_ms=rt, exercise_type=str(rng.choice(skills[skill])), skill=skill, source="lesson", policy="rules-v1", created_at=moment))
                moment += pd.Timedelta(seconds=float(rng.uniform(5, 40)))
            for rank in range(1, 4):
                recs.append(dict(learner=f"L{learner:03d}", rec_type=["lesson", "review", "tones"][rank - 1], reason="demo", score=float(1 / rank), rank=rank, action="shown", policy="rules-v1", created_at=moment))
                if rng.random() < {1: 0.55, 2: 0.3, 3: 0.12}[rank]:
                    recs.append(dict(learner=f"L{learner:03d}", rec_type=["lesson", "review", "tones"][rank - 1], reason="demo", score=float(1 / rank), rank=rank, action="click", policy="rules-v1", created_at=moment))
    return pd.DataFrame(rows), pd.DataFrame(recs)


def overview(answers, recs, out):
    per = answers.groupby("learner").size()
    row = dict(
        learners=answers.learner.nunique(),
        answers=len(answers),
        start_date=answers.created_at.min().date(),
        end_date=answers.created_at.max().date(),
        median_answers_per_learner=float(per.median()),
        recommendations_shown=int((recs.action == "shown").sum()) if recs is not None and len(recs) else 0,
    )
    table = pd.DataFrame([row])
    table.to_csv(out / "overview.csv", index=False)
    return table


def accuracy_table(answers, column):
    rows = []
    for key, d in answers.groupby(column):
        lo, hi = wilson(int(d.correct.sum()), len(d))
        rows.append({column: key, "answers": len(d), "accuracy": d.correct.mean(), "ci_low": lo, "ci_high": hi})
    return pd.DataFrame(rows).sort_values("accuracy", ascending=False).reset_index(drop=True)


def plot_accuracy(table, column, title, path):
    fig, ax = plt.subplots(figsize=(8, 4.5))
    x = np.arange(len(table))
    err = [table["accuracy"] - table["ci_low"], table["ci_high"] - table["accuracy"]]
    ax.bar(x, table["accuracy"], color=GREEN, yerr=err, capsize=4)
    ax.set_xticks(x, table[column], rotation=15)
    ax.set_ylim(0, 1)
    ax.set_ylabel("Accuracy Rate")
    ax.set_title(title)
    fig.tight_layout()
    fig.savefig(path, dpi=160)
    plt.close(fig)


def response_times(answers, out):
    d = answers[(answers.response_ms >= 0) & (answers.response_ms <= 3_600_000)].dropna(subset=["response_ms"])
    if d.empty:
        return None
    table = (
        d.groupby("correct").response_ms.describe(percentiles=[0.25, 0.5, 0.75])[["count", "25%", "50%", "75%"]].rename(columns={"count": "answers", "25%": "q1_ms", "50%": "median_ms", "75%": "q3_ms"}).reset_index()
    )
    table.to_csv(out / "response_times.csv", index=False)
    fig, ax = plt.subplots(figsize=(8, 4.5))
    bins = np.linspace(0, 30000, 40)
    ax.hist(d[d.correct].response_ms.clip(0, 30000), bins=bins, alpha=0.6, color=GREEN, label="correct")
    ax.hist(d[~d.correct].response_ms.clip(0, 30000), bins=bins, alpha=0.6, color=RED, label="incorrect")
    ax.set_xlabel("Response Time (ms)")
    ax.set_ylabel("Answer Count")
    ax.legend()
    fig.tight_layout()
    fig.savefig(out / "fig_response_time.png", dpi=160)
    plt.close(fig)
    return table


def word_events(answers):
    d = answers[~answers.hanzi.astype(str).str.contains(":", regex=False)].copy()
    d = d.sort_values(["learner", "hanzi", "created_at"]).reset_index(drop=True)
    g = d.groupby(["learner", "hanzi"])
    d["attempt"] = g.cumcount() + 1
    d["prev_correct"] = g.correct.shift(1)
    d["prev_time"] = g.created_at.shift(1)
    d["gap_days"] = (d.created_at - d.prev_time).dt.total_seconds() / 86400
    return d


def forgetting_curve(words, out):
    d = words.dropna(subset=["gap_days"])
    d = d[d.prev_correct == True]
    if d.empty:
        return None
    d = d.assign(bin=pd.cut(d.gap_days, GAP_EDGES, labels=GAP_LABELS, include_lowest=True))
    rows = []
    for label, part in d.groupby("bin", observed=True):
        lo, hi = wilson(int(part.correct.sum()), len(part))
        rows.append({"interval": label, "repetitions": len(part), "accuracy": part.correct.mean(), "ci_low": lo, "ci_high": hi})
    table = pd.DataFrame(rows)
    table.to_csv(out / "forgetting_curve.csv", index=False)
    fig, ax = plt.subplots(figsize=(8, 4.5))
    x = np.arange(len(table))
    ax.errorbar(x, table["accuracy"], yerr=[table["accuracy"] - table["ci_low"], table["ci_high"] - table["accuracy"]], fmt="o-", color=RED, capsize=4)
    ax.set_xticks(x, table["interval"])
    ax.set_ylim(0, 1)
    ax.set_xlabel("Time Since Previous Correct Answer")
    ax.set_ylabel("Accuracy Rate")
    ax.set_title("Forgetting Curve")
    fig.tight_layout()
    fig.savefig(out / "fig_forgetting_curve.png", dpi=160)
    plt.close(fig)
    return table


def learning_curve(words, out):
    d = words.assign(attempt=words.attempt.clip(upper=10))
    rows = []
    for k, part in d.groupby("attempt"):
        lo, hi = wilson(int(part.correct.sum()), len(part))
        rows.append({"attempt": int(k), "answers": len(part), "accuracy": part.correct.mean(), "ci_low": lo, "ci_high": hi})
    table = pd.DataFrame(rows)
    if table.empty:
        return None
    table.to_csv(out / "learning_curve.csv", index=False)
    fig, ax = plt.subplots(figsize=(8, 4.5))
    ax.errorbar(table["attempt"], table["accuracy"], yerr=[table["accuracy"] - table["ci_low"], table["ci_high"] - table["accuracy"]], fmt="o-", color=GREEN, capsize=4)
    ax.set_ylim(0, 1)
    ax.set_xlabel("Attempt Number on Same Word (10 = 10th and later)")
    ax.set_ylabel("Accuracy Rate")
    ax.set_title("Learning Curve")
    fig.tight_layout()
    fig.savefig(out / "fig_learning_curve.png", dpi=160)
    plt.close(fig)
    return table


def build_features(words):
    d = words.sort_values(["learner", "created_at"]).copy()
    g = d.groupby("learner").correct
    d["learner_rate"] = ((g.cumsum() - d.correct.astype(int) + 1) / (g.cumcount() + 2)).clip(0.01, 0.99)
    d["log_prev_attempts"] = np.log1p(d.attempt - 1)
    pair = d.groupby(["learner", "hanzi"]).correct
    prev_sum = pair.cumsum() - d.correct.astype(int)
    d["prev_rate"] = (prev_sum + 1) / (d.attempt - 1 + 2)
    d["last_correct"] = d.prev_correct.map({True: 1.0, False: 0.0}).fillna(0.5)
    d["log_days_since"] = np.log1p(d.gap_days.fillna(30).clip(lower=0))
    return d


def knowledge_model(words, out, seed, export_path):
    d = build_features(words)
    learners = np.array(sorted(d.learner.unique()))
    if len(learners) < 10 or len(d) < 200:
        return None
    rng = np.random.default_rng(seed)
    rng.shuffle(learners)
    cut = int(len(learners) * 0.7)
    train = d[d.learner.isin(set(learners[:cut]))]
    test = d[d.learner.isin(set(learners[cut:]))]
    if train.correct.nunique() < 2 or test.correct.nunique() < 2:
        return None
    scaler = StandardScaler().fit(train[FEATURES])
    model = LogisticRegression(max_iter=1000).fit(scaler.transform(train[FEATURES]), train.correct.astype(int))
    p = model.predict_proba(scaler.transform(test[FEATURES]))[:, 1]
    y = test.correct.astype(int).to_numpy()
    base = np.full_like(p, train.correct.mean())
    only_learner = test.learner_rate.to_numpy()
    rows = []
    for name, pred in [("Logistic Regression (History Features)", p), ("Overall Learner Accuracy", only_learner), ("Mean Accuracy Baseline", base)]:
        rows.append(dict(model=name, auc=roc_auc_score(y, pred) if np.ptp(pred) > 0 else 0.5, brier=brier_score_loss(y, pred), logloss=log_loss(y, np.clip(pred, 1e-6, 1 - 1e-6))))
    table = pd.DataFrame(rows)
    table.to_csv(out / "model_metrics.csv", index=False)
    edges = np.quantile(p, np.linspace(0, 1, 11))
    idx = np.clip(np.digitize(p, edges[1:-1]), 0, 9)
    xs = [p[idx == b].mean() for b in range(10) if (idx == b).any()]
    ys = [y[idx == b].mean() for b in range(10) if (idx == b).any()]
    fig, ax = plt.subplots(figsize=(5.5, 5.5))
    ax.plot([0, 1], [0, 1], "--", color=GRAY)
    ax.plot(xs, ys, "o-", color=GREEN)
    ax.set_xlabel("Predicted Response Probability")
    ax.set_ylabel("Actual Accuracy Rate")
    ax.set_title("Knowledge Model Calibration on Real Logs")
    fig.tight_layout()
    fig.savefig(out / "fig_calibration.png", dpi=160)
    plt.close(fig)
    if export_path:
        spec = dict(features=FEATURES, mean=scaler.mean_.tolist(), scale=scaler.scale_.tolist(), coef=model.coef_[0].tolist(), intercept=float(model.intercept_[0]), train_answers=int(len(train)), test_auc=float(table.auc.iloc[0]))
        Path(export_path).write_text(json.dumps(spec, ensure_ascii=False, indent=2), encoding="utf-8")
    return table


def recommendation_ctr(recs, out):
    if recs is None or recs.empty:
        return None, None
    shown = recs[recs.action == "shown"]
    clicks = recs[recs.action == "click"]
    if shown.empty:
        return None, None
    def table_by(columns):
        s = shown.groupby(columns).size().rename("shown")
        c = clicks.groupby(columns).size().rename("clicked")
        t = pd.concat([s, c], axis=1).fillna(0).reset_index()
        t["clicked"] = t["clicked"].astype(int)
        t["ctr"] = t["clicked"] / t["shown"]
        bounds = [wilson(int(r["clicked"]), int(r["shown"])) for _, r in t.iterrows()]
        t["ci_low"] = [b[0] for b in bounds]
        t["ci_high"] = [b[1] for b in bounds]
        return t
    by_type = table_by(["policy", "rec_type"])
    by_rank = table_by(["policy", "rank"])
    by_type.to_csv(out / "ctr_by_type.csv", index=False)
    by_rank.to_csv(out / "ctr_by_rank.csv", index=False)
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.5))
    for ax, table, column, title in [(axes[0], by_type, "rec_type", "By Recommendation Type"), (axes[1], by_rank, "rank", "By List Position")]:
        agg = table.groupby(column)[["shown", "clicked"]].sum().reset_index()
        agg["ctr"] = agg["clicked"] / agg["shown"]
        ax.bar(agg[column].astype(str), agg["ctr"], color=RED)
        ax.set_ylim(0, max(0.05, agg.ctr.max() * 1.25))
        ax.set_title(title)
        ax.set_ylabel("Click-Through Rate (CTR)")
    fig.tight_layout()
    fig.savefig(out / "fig_ctr.png", dpi=160)
    plt.close(fig)
    return by_type, by_rank


def activity(answers, out):
    day = answers.created_at.dt.tz_convert("UTC").dt.date
    table = answers.groupby(day).agg(answers=("correct", "size"), learners=("learner", "nunique")).reset_index().rename(columns={"created_at": "date"})
    table.to_csv(out / "activity.csv", index=False)
    fig, ax = plt.subplots(figsize=(9, 4.2))
    ax.bar(table["date"].astype(str), table["answers"], color=GOLD)
    ax2 = ax.twinx()
    ax2.plot(table["date"].astype(str), table["learners"], color=RED, marker="o")
    ax.set_ylabel("Answers per Day")
    ax2.set_ylabel("Active Learners")
    ax.set_xticks(range(0, len(table), max(1, len(table) // 10)))
    ax.set_xticklabels(table["date"].astype(str).iloc[:: max(1, len(table) // 10)], rotation=30)
    fig.tight_layout()
    fig.savefig(out / "fig_activity.png", dpi=160)
    plt.close(fig)
    return table


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--answers")
    ap.add_argument("--recs")
    ap.add_argument("--demo", action="store_true")
    ap.add_argument("--demo-learners", type=int, default=60)
    ap.add_argument("--demo-days", type=int, default=25)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--out", default=str(HERE / "output" / "logs"))
    ap.add_argument("--export-model")
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    if args.demo:
        answers, recs = demo_logs(args.demo_learners, args.demo_days, args.seed)
        answers["created_at"] = pd.to_datetime(answers["created_at"], utc=True)
        recs["created_at"] = pd.to_datetime(recs["created_at"], utc=True)
        answers = answers.sort_values("created_at").reset_index(drop=True)
    else:
        if not args.answers:
            raise SystemExit("Please specify --answers file.csv or use --demo")
        answers = load_answers(args.answers)
        recs = load_recs(args.recs) if args.recs else None
    if answers.empty:
        raise SystemExit("No answers found in the dataset")

    sections = ["# Real Logs Analysis Report", ""]
    ov = overview(answers, recs, out)
    sections += ["## Data Overview", "", md_table(ov), ""]

    by_skill = accuracy_table(answers, "skill")
    by_skill.to_csv(out / "accuracy_by_skill.csv", index=False)
    plot_accuracy(by_skill, "skill", "Accuracy by Skill", out / "fig_skill_accuracy.png")
    by_type = accuracy_table(answers, "exercise_type")
    by_type.to_csv(out / "accuracy_by_type.csv", index=False)
    sections += ["## Accuracy by Skill", "", md_table(by_skill), "", "## Accuracy by Exercise Type", "", md_table(by_type), ""]

    rt = response_times(answers, out)
    if rt is not None:
        sections += ["## Response Time", "", md_table(rt, 0), ""]

    words = word_events(answers)
    fc = forgetting_curve(words, out)
    if fc is not None:
        sections += ["## Forgetting Curve (After Correct Answer)", "", md_table(fc), ""]
    lc = learning_curve(words, out)
    if lc is not None:
        sections += ["## Learning Curve", "", md_table(lc), ""]

    km = knowledge_model(words, out, args.seed, args.export_model)
    if km is not None:
        sections += ["## Knowledge Model on Real Data (Holdout Learners)", "", md_table(km), ""]
    else:
        sections += ["## Knowledge Model", "", "Not enough data yet: at least 10 learners and 200 word answers are required.", ""]

    by_t, by_r = recommendation_ctr(recs, out)
    if by_t is not None:
        sections += ["## Recommendations: Click-Through Rate by Type", "", md_table(by_t), "", "## Recommendations: Click-Through Rate by Position", "", md_table(by_r), ""]

    activity(answers, out)
    (out / "report.md").write_text("\n".join(sections), encoding="utf-8")
    print("\n".join(sections))
    print(f"\nCharts and tables successfully saved to {out}")


if __name__ == "__main__":
    main()