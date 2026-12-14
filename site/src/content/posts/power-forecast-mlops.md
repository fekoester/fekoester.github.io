---
updated: '2026-12-14'
description: 'End-to-end MLOps for day-ahead electricity demand forecasting (CAISO): EIA + Open-Meteo data, walk-forward backtests, LightGBM, conformal intervals, GitHub Actions.'
---

## Why build the whole pipeline

Most forecasting write-ups stop at a notebook: one train/test split, one model, one number. An operational forecast has different problems. The data arrives every day from external APIs and can be late, duplicated or broken. Features must be computable *at forecast time*, not just in hindsight. The model has to beat the simple rule an operator would otherwise use. And someone has to notice when it stops working.

[PowerForecastMLOps](https://github.com/fekoester/PowerForecastMLOps) is a compact version of that full loop for one real target: hourly electricity demand of the California ISO (CAISO), forecast 24 hours ahead. Everything runs on GitHub Actions, once a day, and publishes a [static dashboard](https://fekoester.github.io/PowerForecastMLOps/).

<figure><img src="/media/power-forecast-mlops/post-pipeline.webp" alt="Pipeline diagram: ingest, validate, features, backtest, train, predict, monitor, deploy." width="1600" height="332" loading="lazy" decoding="async" /><figcaption>The eight stages of a run. Each stage is a module under <code>src/power_forecast/pipelines/</code> and a <code>make</code> target. <a href="https://github.com/fekoester/PowerForecastMLOps">Source ↗</a></figcaption></figure>

## Data and validation

Two public sources feed the pipeline:

- **Demand:** the EIA Open Data API, hourly demand for respondent `CISO`. The fetcher paginates, because a single EIA request returns at most 5,000 rows; multi-year hourly history needs many pages.
- **Weather:** Open-Meteo's historical API for training and its forecast API for the next 24 hours: temperature, humidity, wind speed and shortwave radiation.

A single weather station is a poor proxy for a balancing authority that serves most of California. The current configuration therefore pulls six locations (Los Angeles, Inland Empire, San Jose, San Diego, Sacramento, Fresno) and forms a population-weighted average, with weights proportional to approximate metro populations. The per-location temperatures and weighted degree-hours are also model features. As the results below show, this one change mattered more than anything else.

Before any feature is computed, a validation step checks required columns, timestamp parsing, duplicate timestamps, hourly coverage, missing-value rates (at most 5 % for demand, 10 % for weather in the CI config) and physically plausible ranges (for example, demand between 0 and 100,000 MWh, temperature between −40 and 60 °C). If a critical check fails, the run stops instead of training on garbage. Raw pulls are recorded in a manifest so a run can be traced back to its inputs.

## Features that are honest at forecast time

The forecast is *direct*: at the forecast origin, predict all 24 next hours at once. That rules out the most predictive-looking features. The demand 1, 2 or 3 hours before a target hour 20 hours ahead is not known at the origin. A model trained with `demand_lag_1h` looks excellent in a random split and is useless in production.

The safe feature set uses only information available at the origin:

- weather forecast and calendar features at the target hour (hour, day of week, month, optional cyclic encodings, optional US federal holidays and the days around them);
- demand lags of at least a day: $y_{t-24}$, $y_{t-48}$, $y_{t-168}$;
- **same-hour statistics**: the mean demand at the same clock hour over the previous 7, 14, 30, 60, 90, 180 or 365 days,

$$
\bar y^{(k)}_{t} = \frac{1}{k}\sum_{d=1}^{k} y_{t-24d},
$$

  which encode the daily shape at several time scales;
- **origin-shifted rolling statistics**: mean, standard deviation, minimum and maximum of the last 24 hours *before the origin*, shared by all 24 target hours.

## Backtesting and model choice

Random train/test splits leak the future into the past for time series. All evaluation here is **walk-forward**: train on everything before a fold, predict the fold, move forward. In the daily CI configuration the folds are 14 days long over the last 180 days of data; the full configuration uses three years.

Every model is compared against **fair day-ahead baselines**, the rules an operator could apply without any model: same hour yesterday, same hour two days ago, same hour last week, and same-hour historical averages. The strongest baseline is found automatically and reported next to the models. A model that cannot beat "same as yesterday" has no business in production.

The candidates are three model families, each trained on several recent windows of the same feature table (30, 90, 180, 365 and 1,095 days in the full configuration; 30 and 90 days in CI):

- **LightGBM**, optionally with exponential recency weights $w = 0.5^{\,\text{age}/T_{1/2}}$ (half-life 180 days, clipped at a minimum weight of 0.1), which keeps seasonal information from old years while discounting stale regimes;
- an **MLP**;
- an **echo state network**: a fixed random recurrent reservoir of 128 units (spectral radius 0.9, leak rate 0.5) with only a ridge readout trained. Because it is stateful, it is warmed up on the preceding two weeks of feature rows before predicting a window.

A linear stacking ensemble can combine them. Its meta-model is fitted on a held-out final stretch (30 days by default) using base models trained without those days, so it never learns from in-sample predictions.

Comparing training windows makes non-stationarity an explicit experiment. A 30-day model tracks the current regime; a three-year model is more robust. The pipeline keeps both views. The **production model** is the one with the best average walk-forward MAE. The **latest-24h winner** is whichever model did best on the most recent known day. They are often different, and that is intended: selecting on one day overfits to one easy or unusual day, while selecting only on long-run validation under-adapts.

<figure><img src="/media/power-forecast-mlops/post-mae.webp" alt="Bar charts: walk-forward MAE of the best baseline (1,705), LightGBM v0.1 (1,557) and v0.2 (1,282); ablation of weather source and holiday features." width="1430" height="507" loading="lazy" decoding="async" /><figcaption>Walk-forward MAE in the CI configuration (run of 2026-11-11). Left: the production model against the strongest fair baseline. Right: the ablation behind v0.2. The numbers move as new data arrives. <a href="https://github.com/fekoester/PowerForecastMLOps">Source ↗</a></figcaption></figure>

The production model, LightGBM on a 90-day window, went from a walk-forward MAE of 1,557 (v0.1, MAPE 5.0 %) to 1,282 (v0.2, MAPE 4.1 %), 18 % better. Its margin over the best baseline (same hour yesterday, 1,705) grew from 9 % to 25 %. The ablation on the same data isolates the cause: six population-weighted weather locations instead of Los Angeles alone cut the MAE from 1,592 to 1,254. Holiday features did not help on 180 days of data, which contain only a couple of holidays, so they are off in the CI configuration and on in the three-year one.

## Uncertainty: conformal intervals by hour

A point forecast without uncertainty is hard to act on. Every forecast here carries 80 % and 95 % intervals built by **split conformal prediction** from the walk-forward residuals $r = y - \hat y$, which are out-of-sample by construction. For an interval of level $1-\alpha$ and local hour $h$,

$$
\big[\,\hat y_t + q_{\alpha/2}(r \mid h),\;\; \hat y_t + q_{1-\alpha/2}(r \mid h)\,\big],
$$

where $q$ is the empirical quantile of the residuals that fell at that hour of day. Hours with fewer than 30 residuals fall back to the overall quantiles. Conditioning on the hour matters because errors are much larger on the steep ramps of the day than at night. The intervals are asymmetric when the residuals are, which a Gaussian $\pm z\sigma$ band would miss.

<figure><img src="/media/power-forecast-mlops/post-intervals.webp" alt="Bar chart of 80% and 95% interval widths for each hour of the day, with the actual demand curve overlaid." width="1300" height="494" loading="lazy" decoding="async" /><figcaption>Interval widths for the held-out day in the site's pipeline snapshot (from 22 November 2026), against actual demand. The 80 % band is about 1,700 MWh wide in the early morning and about 4,400 MWh around 16:00, when demand is ramping. On this day the prediction missed actual demand by 2.4 % on average, and 22 of 24 hours fell inside the 80 % band. Data: <code>power-snapshot.json</code>. <a href="https://github.com/fekoester/PowerForecastMLOps">Source ↗</a></figcaption></figure>

The monitoring report checks coverage on the latest window (`coverage_80`, `coverage_95`). Over many days the empirical coverage should sit near 80 % and 95 %; a persistent drop is a sign that the error distribution has shifted.

## Monitoring, and a lesson about leakage

Each run scores the latest 24 known hours, where actual demand is already available, for every candidate. It compares the production model's error there with its walk-forward MAE and with the strongest baseline, and assigns a health status: `healthy`, `watch`, `degraded` or `unknown`. The output is machine-readable JSON plus the HTML dashboard.

That latest-day check taught the most instructive lesson of the project. Before v0.2, the latest window was part of the training data. Short-window models then looked almost perfect on it: `lightgbm_30d` showed a latest-day MAE of about 40 despite a walk-forward MAE of about 1,900. Nothing was wrong with the code; the "test" was simply in-sample, and a 30-day gradient-boosted model memorises a day it has seen. Since v0.2 the final models are trained without that window (`train.monitoring_holdout_hours`), so the latest-day number is a genuine day-ahead test.

A second, operational lesson: GitHub disables scheduled workflows after 60 days without repository activity. That silently froze the dashboard from August to November 2026. The workflow now re-enables its own schedule on every run (a keepalive step).

## Run it yourself

```bash
git clone https://github.com/fekoester/PowerForecastMLOps
cd PowerForecastMLOps
pip install -e ".[dev]"
make lint
make test        # includes an offline end-to-end pipeline run on synthetic data
export EIA_API_KEY=...   # EIA Open Data API key; Open-Meteo needs none
make run-all     # ingest, validate, features, backtest, train, predict, forecast, monitor
xdg-open reports/monitoring/latest_report.html
```

The individual stages are `make ingest`, `validate`, `features`, `backtest`, `train`, `predict`, `forecast` and `monitor`. The configuration lives in `configs/data.yaml` (three years) and `configs/data_ci.yaml` (the 180-day daily run). In GitHub Actions the workflow installs the project, runs lint and tests, runs the live pipeline, uploads reports and a raw-data snapshot as artifacts, and deploys the dashboard to GitHub Pages.

### Limitations

The project is deliberately small enough to run on free CI. It covers one balancing authority. The weather inputs are six fixed points with population weights rather than a load-weighted grid. There is no model registry, no MLflow tracking and no automatic promotion rule beyond the selection logic above, and the dashboard is static HTML. Planned extensions include drift metrics on feature distributions, monitoring of weather-forecast error, a registry with explicit promotion rules, and support for several balancing authorities.
