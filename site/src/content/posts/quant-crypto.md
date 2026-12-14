---
updated: '2026-12-14'
description: 'Walk-forward forecasting of 15-minute crypto returns: weighted correlation, a mean-reversion baseline, ridge models and a global MLP with asset embeddings.'
---

## The task and the metric

The G-Research data are one-minute bars (open, high, low, close, volume) for 14 crypto assets. For every asset and minute there is a `Target`, a return over the next 15 minutes. Each asset also has a fixed weight in `asset_details.csv`. The competition does not score squared error. It scores a weighted Pearson correlation over all rows, which the repo implements in `src/metrics.py`:

$$
\rho_w(y,\hat y)=\frac{\sum_i w_i\,(y_i-\bar y_w)(\hat y_i-\bar{\hat y}_w)}{\sqrt{\sum_i w_i\,(y_i-\bar y_w)^2\;\sum_i w_i\,(\hat y_i-\bar{\hat y}_w)^2}},\qquad \bar y_w=\frac{\sum_i w_i y_i}{\sum_i w_i}.
$$

Two properties of this metric shape the whole project.

- **Scale does not matter.** $\rho_w$ is invariant under $\hat y\mapsto a\hat y+b$ with $a>0$. A model can be trained on any convenient scale. The MLP is trained on a standardised target and mapped back afterwards, but that last step changes nothing in the score.
- **Good scores are small.** A correlation of $0.05$ means $\rho^2 = 0.0025$: the forecast explains about a quarter of a percent of the variance of 15-minute returns. Suppose prediction and target were jointly Gaussian. Then the probability of getting the sign right is

$$
P(\operatorname{sign}\hat y=\operatorname{sign}y)=\tfrac12+\tfrac1\pi\arcsin\rho ,
$$

which is about $51.6\%$ for $\rho=0.05$. Returns are not Gaussian, so take this only as a sense of scale: in this setting, every third decimal place counts.

Because the signal is this weak, the evaluation protocol matters more than the model. The repo is built around that.

## A baseline that is hard to beat by accident

The first script, `analyze_baseline.py`, uses no fitted parameters at all. It predicts that the last 15-minute move reverses:

$$
\hat y_t=-r^{(15)}_t,\qquad r^{(15)}_t=\log C_t-\log C_{t-15}.
$$

Over 10 chronological chunks of the training data this gives a mean weighted correlation of 0.023366. The same script also scores each asset on the last 20 % of the time range.

This baseline does two jobs. It is a sanity check, because any model that loses to it has learned nothing useful. It is also a measure of how predictable each period is. The baseline's correlation varies a lot from one period to the next (see the fold results below). So a model's absolute score says as much about the period as about the model, and the fair comparison is the gain over the baseline on exactly the same rows.

## Walk-forward folds, with and without a gap

All models use the same split logic. The time range is divided into 10 equal chunks; fold $k$ validates on chunk $k$ and trains only on earlier data.

<figure><img src="/media/quant-crypto/post-folds.webp" alt="Grid of 10 chronological chunks. Ridge folds train on all chunks before the validation chunk. MLP folds leave three chunks unused between training and validation." width="1575" height="660" loading="lazy" decoding="async" /><figcaption>Expanding walk-forward folds. The ridge scripts use folds 3–9 with no gap. The MLP leaves <code>GAP_CHUNKS = 3</code> chunks out, so its first usable fold is 6. <a href="https://github.com/fekoester/QuantCryptoKaggle">Source ↗</a></figcaption></figure>

The ridge scripts train on chunks $[0,k)$ and validate on chunk $k$ for $k=3,\dots,9$. The MLP script trains on $[0,k-3)$ instead. The three skipped chunks act as a buffer: there are rolling features and a forward-looking target, so rows right at the edge of the training set would otherwise overlap in time with the validation set. The cost of the gap is fewer folds, since only $k=6,\dots,9$ leave at least three chunks of training data.

There is one more guard against leakage. In the MLP script, every price and volume feature is shifted one bar further within each asset (`shift(1).over("Asset_ID")`). So the network only sees information that was available before the row it predicts. Standardisation statistics are fitted on the training rows of each fold and then applied to the validation rows, never the other way round.

## From ridge to a global MLP

**Rolling global ridge.** The simplest model fits one standardised ridge regression ($\alpha = 1$) for all 14 assets at once, using seven inputs: returns over 1, 5, 15 and 60 minutes, log volume, the 15-minute volume change and 15-minute volatility. The asset ID is also passed as a plain number, which a linear model cannot really use. Its mean correlation is 0.031154 over folds 3–9. A per-asset variant (`rolling_ridge_per_asset.py`) fits one model per coin; no result for it is recorded in the repo.

**Enhanced global ridge.** The next step adds cross-asset information and asset-specific slopes, still in one linear model with $\alpha=10$:

- own returns over 1, 5, 15 and 60 minutes, log volume, the 15-minute volume change and 15-minute volatility;
- the weight-averaged market return over the same horizons, and BTC and ETH returns over 15 and 60 minutes;
- a one-hot indicator for each asset, and that indicator multiplied by each of the four own returns.

That makes 85 features, or 86 linear weights with the bias. The interaction terms let each coin have its own mean-reversion slope:

$$
\hat y_{a,t}=\beta^\top x_t+\gamma_a+\sum_{h\in\{1,5,15,60\}}\delta_{a,h}\,r^{(h)}_{a,t}.
$$

This model reaches 0.044532 over folds 3–9. It is the strongest linear result, and it is cheap enough to run on a CPU. The script also prints the 20 largest coefficients per fold, which makes the model easy to inspect.

**Global MLP with asset embeddings.** The neural model (`rolling_mlp_global.py`) keeps the idea of a single global model. It replaces the one-hot interactions with a learned 8-dimensional embedding $e_a$ per asset and uses a much wider feature set:

<figure><img src="/media/quant-crypto/post-features.webp" alt="Horizontal bars counting the MLP's 86 input features by group: 30 relative returns, 10 each of own, market, BTC and ETH returns, 5 volume features, 5 volatilities, 4 time features, 2 volatility-scaled returns." width="1350" height="690" loading="lazy" decoding="async" /><figcaption>The 86 numeric inputs of the MLP, by group. Returns use lags of 1–240 minutes, volatilities use windows of 5–120 minutes. <a href="https://github.com/fekoester/QuantCryptoKaggle/blob/main/rolling_mlp_global.py">Source ↗</a></figcaption></figure>

The network is small on purpose:

$$
[x_t;\,e_a]\in\mathbb R^{94}\;\to\;128\;\to\;64\;\to\;32\;\to\;1 .
$$

Each hidden layer has BatchNorm and a SiLU activation, and the first two have dropout of 0.05. In total that is 23,089 trainable parameters, which is tiny next to 23,482,291 rows. Training uses AdamW (learning rate $10^{-3}$, weight decay $10^{-4}$), batches of 8,192 rows, and 10 epochs per fold with an MSE loss on the standardised target. The script uses CUDA when it is available. The recorded run was on an RTX 4090, and the training sets grow from 6.0 million rows in fold 6 to 13.0 million in fold 9.

The embedding is the nonlinear counterpart of the one-hot interactions. The ridge model can give each asset its own slope on four inputs. The MLP can make the response to all 86 inputs depend on the asset, while still sharing most of its parameters across assets.

## Results against the same-fold baseline

The MLP's mean correlation over folds 6–9 is 0.051753 (standard deviation 0.005968). On the same rows, the naive baseline averages 0.019952, so the lift is

$$
\Delta=\overline{\rho}_{\text{MLP}}-\overline{\rho}_{\text{naive}}=0.051753-0.019952=0.031801 .
$$

This is the number that matters. The fold-by-fold picture shows why:

<figure><img src="/media/quant-crypto/post-lift.webp" alt="Dumbbell chart for folds 6 to 9: naive correlation 0.018, 0.027, 0.005, 0.030 and MLP correlation 0.045, 0.047, 0.054, 0.061, with lifts between 0.020 and 0.049." width="1350" height="630" loading="lazy" decoding="async" /><figcaption>MLP and naive baseline on the same validation chunk. The lift is positive in all four folds; its size follows the baseline more than the MLP. <a href="https://github.com/fekoester/QuantCryptoKaggle/blob/main/results/mlp_gpu_results.md">Source ↗</a></figcaption></figure>

Three things stand out.

- **The baseline is unstable; the MLP is not.** In fold 8, simple mean reversion almost stops working (0.004554), yet the MLP's correlation still goes up (0.053706). This is where the largest lift comes from, and it suggests the network uses more than a reversal signal.
- **The MLP score rises with every fold**, from 0.045439 to 0.060615. Over the same folds the training set roughly doubles. With four points, though, more data and an easier period cannot be told apart.
- **The best epoch is early**: epoch 2, 4, 6 and 2 out of 10. This fits a low signal-to-noise problem, where extra epochs mostly fit noise.

## What these numbers do and do not show

The repo is explicit that this is an educational project, and the results need the following caveats.

- **Epoch selection uses the validation fold.** Each fold reports the best of 10 validation scores. That number is biased upwards. A clean protocol would fix the number of epochs in advance, or choose it on a split inside the training data. The bias is probably small compared with the lift, but its size is not measured.
- **The model comparison is not like-for-like.** The naive baseline uses 10 chunks, the ridge models folds 3–9 without a gap, and the MLP folds 6–9 with a gap. Only the MLP has a recorded same-fold baseline. The ridge scripts compute one too, but the repo does not keep their per-fold output.
- **The feature sets differ in timing.** The MLP adds a one-bar shift to all features; the ridge scripts use the current bar. The comparison therefore also changes what information each model can use.
- **The noise floor is only roughly known.** If the rows were independent, the standard error of a correlation near zero would be about $1/\sqrt n\approx 6\times10^{-4}$ for $n\approx2.3$ million validation rows. They are not independent: all 14 assets move together at each timestamp, and volatility clusters. So the real uncertainty is larger, and four folds are a small sample.
- **Correlation is not profit.** None of this accounts for transaction costs, slippage or position sizing, and nothing here is a trading system.

Natural next steps follow from the list: a fixed epoch budget, the same folds and gap for every model, and per-fold output stored for every script.

## Run it

The data are not in the repo. Download them from the [competition page](https://www.kaggle.com/competitions/g-research-crypto-forecasting) and put `train.csv` and `asset_details.csv` into `raw/`, as described in `DATA.md`.

```bash
git clone https://github.com/fekoester/QuantCryptoKaggle && cd QuantCryptoKaggle
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt           # numpy, polars, scikit-learn, torch, tqdm

python inspect_dataset.py                 # schema and row counts
python analyze_baseline.py                # naive -ret_15m, per chunk and per asset
python rolling_ridge_global_enhanced.py   # linear model, CPU
python rolling_mlp_global.py              # global MLP, uses CUDA if available
```

Feature engineering runs as a lazy Polars query over the whole file. The MLP is meant for a GPU: it does run on a CPU, but the full walk-forward run over about 24 million rows takes a long time. The training knobs (`BATCH_SIZE`, `EPOCHS`, `LR`, `WEIGHT_DECAY`, `GAP_CHUNKS`) are constants at the top of the script.
