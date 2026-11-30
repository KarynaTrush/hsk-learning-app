import argparse
import math
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score

HERE = Path(__file__).resolve().parent
RED = "#C83E34"
GREEN = "#4F7942"
GOLD = "#D4A843"
GRAY = "#9A948A"
DAY = 86400.0
W = [0.4072, 1.1829, 3.1262, 15.4722, 7.2102, 0.5316, 1.0651, 0.0234, 1.616, 0.1544, 1.0824, 1.9813, 0.0953, 0.2975, 2.2042, 0.2407, 2.9466, 0.5034, 0.6567]
DECAY = -0.5
FACTOR = 19 / 81
MIN_S = 0.01
FAIL_DAYS = 10 / 1440
PLACEMENT_PRIOR = [0.22, 0.22, 0.17, 0.14, 0.11, 0.08, 0.06]


def clamp(v, lo, hi):
    return min(max(v, lo), hi)


def retr(t, s):
    return (1 + FACTOR * max(t, 0) / s) ** DECAY if s > 0 else 0.0


def interval_for(s, retention=0.9):
    return s / FACTOR * (retention ** (1 / DECAY) - 1)


def init_d(g):
    return clamp(W[4] - math.exp(W[5] * (g - 1)) + 1, 1, 10)


def init_s(g):
    return max(MIN_S, W[g - 1])


def next_d(d, g):
    damped = d + (-W[6] * (g - 3)) * (10 - d) / 9
    return clamp(W[7] * init_d(4) + (1 - W[7]) * damped, 1, 10)


def s_success(d, s, r, g):
    hard = W[15] if g == 2 else 1
    easy = W[16] if g == 4 else 1
    growth = math.exp(W[8]) * (11 - d) * s ** (-W[9]) * (math.exp(W[10] * (1 - r)) - 1) * hard * easy
    return max(MIN_S, s * (1 + growth))


def s_lapse(d, s, r):
    value = W[11] * d ** (-W[12]) * ((s + 1) ** W[13] - 1) * math.exp(W[14] * (1 - r))
    return max(MIN_S, min(value, s))


def s_short(s, g):
    return max(MIN_S, s * math.exp(W[17] * (g - 3 + W[18])))


class Fsrs:
    def __init__(self):
        self.s = 0.0
        self.d = 0.0

    def predict(self, elapsed):
        return retr(elapsed, self.s)

    def update(self, grade, elapsed):
        if self.s <= 0:
            self.s = init_s(grade)
            self.d = init_d(grade)
            return
        r = retr(elapsed, self.s)
        d_old = self.d
        self.d = next_d(d_old, grade)
        if elapsed < 1:
            self.s = s_short(self.s, grade)
        elif grade == 1:
            self.s = s_lapse(d_old, self.s, r)
        else:
            self.s = s_success(d_old, self.s, r, grade)


class Sm2:
    def __init__(self):
        self.ease = 2.5
        self.interval = 0.0
        self.reps = 0

    def predict(self, elapsed):
        return 0.9 ** (elapsed / max(self.interval, FAIL_DAYS))

    def update(self, correct):
        if not correct:
            self.reps = 0
            self.interval = FAIL_DAYS
            return
        if self.reps == 0:
            self.interval = 1
        elif self.reps == 1:
            self.interval = 3
        else:
            self.interval = max(1, round(self.interval * self.ease))
        self.reps += 1
        self.ease = max(1.3, self.ease + (0.1 - 1 * (0.08 + 1 * 0.02)))


def known_prob(ell, level):
    if level <= ell:
        return 0.92
    if level == ell + 1:
        return 0.1 if ell == 0 else 0.35
    return 0.05


def posterior_from_level(level, confidence=0.7):
    center = int(min(6, max(0, round(level))))
    rest = (1 - confidence) / 6
    return [confidence if i == center else rest for i in range(7)]


def word_prior(level, word_level):
    post = posterior_from_level(level)
    return sum(p * known_prob(ell, word_level) for ell, p in enumerate(post))


def demo_logs(n_learners, seed):
    rng = np.random.default_rng(seed)
    n_words = 240
    word_level = np.array([1 + i % 6 for i in range(n_words)])
    rows = []
    start = pd.Timestamp("2026-10-01", tz="UTC")
    for learner in range(n_learners):
        level = int(rng.integers(1, 6))
        strength, last, known = {}, {}, {}
        for day in np.sort(rng.choice(30, size=int(rng.integers(6, 28)), replace=False)):
            moment = start + pd.Timedelta(days=int(day), hours=float(rng.uniform(7, 22)))
            for _ in range(int(rng.integers(8, 28))):
                w = int(rng.integers(0, n_words))
                if w not in known:
                    known[w] = rng.random() < known_prob(level, int(word_level[w]))
                gap = (moment - last[w]).total_seconds() / DAY if w in last else None
                s = strength.get(w, 1.5 if known[w] else 0.5)
                p = 0.25 + 0.75 * (0.9 if known[w] else 0.2) if gap is None else 0.25 + 0.75 * math.exp(-gap / (s * 2.5)) * (0.97 if known[w] else 0.85)
                ok = bool(rng.random() < p)
                strength[w] = s * (1.7 if ok else 0.6)
                last[w] = moment
                rows.append(dict(learner=f"L{learner:03d}", hanzi=f"字{w}", correct=ok, created_at=moment, word_hsk=int(word_level[w]), learner_hsk=level))
                moment += pd.Timedelta(seconds=float(rng.uniform(5, 40)))
    return pd.DataFrame(rows)


def load(path):
    df = pd.read_csv(path)
    if "learner" not in df.columns:
        df["learner"] = df["user_id"]
    if df["correct"].dtype != bool:
        df["correct"] = df["correct"].astype(str).str.strip().str.lower().isin(["true", "t", "1", "yes"])
    df["created_at"] = pd.to_datetime(df["created_at"], utc=True, errors="coerce")
    return df.dropna(subset=["created_at"])


def build_events(answers):
    d = answers[~answers.hanzi.astype(str).str.contains(":", regex=False)].sort_values(["learner", "hanzi", "created_at"])
    rows = []
    for (learner, hanzi), g in d.groupby(["learner", "hanzi"]):
        fsrs, sm2 = Fsrs(), Sm2()
        last_time = None
        for i, row in enumerate(g.itertuples(index=False)):
            t = row.created_at
            elapsed = (t - last_time).total_seconds() / DAY if last_time is not None else 0.0
            if i > 0:
                rows.append(dict(learner=learner, hanzi=hanzi, attempt=i + 1, elapsed=elapsed, y=int(row.correct), p_fsrs=fsrs.predict(elapsed), p_sm2=sm2.predict(elapsed)))
            fsrs.update(3 if row.correct else 1, elapsed)
            sm2.update(bool(row.correct))
            last_time = t
    return pd.DataFrame(rows)


def logit(p):
    p = np.clip(p, 1e-4, 1 - 1e-4)
    return np.log(p / (1 - p))


def metrics(name, y, p):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return dict(model=name, auc=roc_auc_score(y, p) if np.ptp(p) > 0 else 0.5, brier=brier_score_loss(y, p), logloss=log_loss(y, p))


def split(df, seed):
    learners = np.array(sorted(df.learner.unique()))
    rng = np.random.default_rng(seed)
    rng.shuffle(learners)
    cut = int(len(learners) * 0.7)
    return df.learner.isin(set(learners[:cut])), df.learner.isin(set(learners[cut:]))


def compare(events, out, seed):
    train_mask, test_mask = split(events, seed)
    train, test = events[train_mask], events[test_mask]
    if len(test) < 100 or train.y.nunique() < 2 or test.y.nunique() < 2:
        return None
    y = test.y.to_numpy()
    rows = [metrics("Constant (mean accuracy)", y, np.full(len(test), train.y.mean()))]
    curves = {}
    for key, label in [("p_sm2", "SM-2"), ("p_fsrs", "FSRS")]:
        rows.append(metrics(f"{label} (raw prediction)", y, test[key].to_numpy()))
        cal = LogisticRegression().fit(logit(train[key].to_numpy()).reshape(-1, 1), train.y)
        calibrated = cal.predict_proba(logit(test[key].to_numpy()).reshape(-1, 1))[:, 1]
        rows.append(metrics(f"{label} (calibrated)", y, calibrated))
        curves[label] = (test[key].to_numpy(), y)
    table = pd.DataFrame(rows)
    table.to_csv(out / "scheduler_comparison.csv", index=False)
    fig, ax = plt.subplots(figsize=(5.8, 5.8))
    ax.plot([0, 1], [0, 1], "--", color=GRAY)
    for label, color in [("SM-2", GOLD), ("FSRS", RED)]:
        p, yy = curves[label]
        edges = np.quantile(p, np.linspace(0, 1, 9))
        idx = np.clip(np.digitize(p, np.unique(edges)[1:-1]), 0, 7)
        xs = [p[idx == b].mean() for b in range(8) if (idx == b).any()]
        ys = [yy[idx == b].mean() for b in range(8) if (idx == b).any()]
        ax.plot(xs, ys, "o-", color=color, label=label)
    ax.set_xlabel("Predicted recall probability")
    ax.set_ylabel("Actual recall rate")
    ax.set_title("Prediction Calibration: SM-2 and FSRS")
    ax.legend()
    fig.tight_layout()
    fig.savefig(out / "fig_scheduler_calibration.png", dpi=160)
    plt.close(fig)
    return table


def cold_start(answers, out, seed):
    if not {"word_hsk", "learner_hsk"}.issubset(answers.columns):
        return None
    d = answers[~answers.hanzi.astype(str).str.contains(":", regex=False)].dropna(subset=["word_hsk", "learner_hsk"])
    first = d.sort_values("created_at").groupby(["learner", "hanzi"], as_index=False).first()
    if len(first) < 200:
        return None
    first["prior"] = [word_prior(int(l), int(w)) for l, w in zip(first.learner_hsk, first.word_hsk)]
    first["y"] = first.correct.astype(int)
    guess = 0.25
    first["p_prior"] = guess + (1 - guess) * first.prior
    train_mask, test_mask = split(first, seed)
    train, test = first[train_mask], first[test_mask]
    if train.y.nunique() < 2 or test.y.nunique() < 2:
        return None
    y = test.y.to_numpy()
    cal = LogisticRegression().fit(logit(train.p_prior.to_numpy()).reshape(-1, 1), train.y)
    calibrated = cal.predict_proba(logit(test.p_prior.to_numpy()).reshape(-1, 1))[:, 1]
    rows = [
        metrics("Without placement test (mean accuracy)", y, np.full(len(test), train.y.mean())),
        metrics("Initial estimate from placement test", y, test.p_prior.to_numpy()),
        metrics("Initial estimate after calibration", y, calibrated),
    ]
    table = pd.DataFrame(rows)
    table.to_csv(out / "cold_start.csv", index=False)
    return table


def md_table(df, digits=3):
    cols = list(df.columns)
    lines = ["| " + " | ".join(cols) + " |", "|" + "|".join("---" for _ in cols) + "|"]
    for row in df.astype(object).itertuples(index=False):
        cells = [f"{v:.{digits}f}" if isinstance(v, (float, np.floating)) else str(v) for v in row]
        lines.append("| " + " | ".join(cells) + " |")
    return "\n".join(lines)


def selftest():
    state = Fsrs()
    stabilities, intervals = [], []
    t = 0.0
    for grade in [3, 3, 3, 1, 3, 4]:
        state.update(grade, t)
        interval = 0 if grade == 1 else max(1, round(interval_for(state.s)))
        stabilities.append(round(state.s, 4))
        intervals.append(interval)
        t = max(1, interval) if grade != 1 else 10 / 1440
    print("stability:", stabilities)
    print("interval:", intervals)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--answers")
    ap.add_argument("--demo", action="store_true")
    ap.add_argument("--demo-learners", type=int, default=80)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--out", default=str(HERE / "output" / "schedulers"))
    ap.add_argument("--selftest", action="store_true")
    args = ap.parse_args()
    if args.selftest:
        selftest()
        return
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    if args.demo:
        answers = demo_logs(args.demo_learners, args.seed)
    elif args.answers:
        answers = load(args.answers)
    else:
        raise SystemExit("Specify --answers file.csv or --demo")

    events = build_events(answers)
    sections = ["# Repetition Schedulers Comparison", "", f"Review answers: {len(events)}, learners: {events.learner.nunique() if len(events) else 0}", ""]
    table = compare(events, out, args.seed) if len(events) else None
    if table is not None:
        sections += ["## FSRS and SM-2: Prediction Quality on Held-out Learners", "", md_table(table), ""]
    else:
        sections += ["Insufficient data for comparison: more review answers are needed.", ""]
    cold = cold_start(answers, out, args.seed)
    if cold is not None:
        sections += ["## Cold Start: First Answers to Words", "", md_table(cold), ""]
    else:
        sections += ["## Cold Start", "", "Columns word_hsk and learner_hsk and at least 200 first answers are required.", ""]
    (out / "report.md").write_text("\n".join(sections), encoding="utf-8")
    print("\n".join(sections))
    print(f"Results saved to {out}")


if __name__ == "__main__":
    main()