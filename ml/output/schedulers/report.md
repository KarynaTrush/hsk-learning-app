# Repetition Schedulers Comparison

Review answers: 9751, learners: 80

## FSRS and SM-2: Prediction Quality on Held-out Learners

| model | auc | brier | logloss |
|---|---|---|---|
| Constant (mean accuracy) | 0.500 | 0.249 | 0.691 |
| SM-2 (raw prediction) | 0.704 | 0.252 | 1.926 |
| SM-2 (calibrated) | 0.701 | 0.223 | 0.637 |
| FSRS (raw prediction) | 0.724 | 0.304 | 0.923 |
| FSRS (calibrated) | 0.724 | 0.207 | 0.604 |

## Cold Start: First Answers to Words

| model | auc | brier | logloss |
|---|---|---|---|
| Without placement test (mean accuracy) | 0.500 | 0.222 | 0.637 |
| Initial estimate from placement test | 0.752 | 0.180 | 0.538 |
| Initial estimate after calibration | 0.752 | 0.178 | 0.534 |
