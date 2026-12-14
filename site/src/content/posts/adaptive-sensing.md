---
updated: '2026-12-14'
description: 'A 2-D diffusion field as a reservoir, read out by attention that learns where to measure. Results on eight systems, the persistence trap and open problems.'
---

## The question

Most reservoir computing theory assumes discrete nodes. Many physical reservoirs are not discrete: a water surface, a diffusing chemical, an optical wavefront, a spin texture. They are fields, and someone has to decide where to put the sensors. In practice the sensors sit on a fixed grid or at random positions, and a linear map is fitted to their readings.

That choice is arbitrary, and it may waste most of what the field computes. ASAERC asks two questions about a 2-D PDE reservoir driven by a time series. First, how much does an attention readout add over a linear readout of the same field? Second, does it help to let the readout choose its measurement locations as a function of the current state, so that the sampling points move? This is research in progress: the code and a first CPU comparison exist, and the training is not yet robust.

## Background

Using a continuous medium as a computer is an old idea in reservoir terms: Fernando and Sojakka (2003) classified speech from the ripples on a bucket of water. Tanaka et al. (2019) review physical reservoirs more broadly, and most of them share the fixed-sensor, linear-readout pattern. The attention readout comes from [attention-enhanced reservoir computing](/projects/attention-enhanced-reservoir/) (Köster et al., 2024), where the readout weights become a function of the state.

Learning *where* to look has its own literature in vision. Recurrent models of visual attention (Mnih et al., 2014) learned glimpse locations with reinforcement learning. Spatial transformer networks (Jaderberg et al., 2015) made sampling differentiable through bilinear interpolation, and deformable convolutions (Dai et al., 2017) learned per-location sampling offsets. Adaptive sensing transfers that mechanism to a physical reservoir: the field is the image, and the query points are learned glimpses.

## Reservoir and readouts

**The field.** The reservoir is a scalar field $U(\mathbf{x}, t)$ on a periodic or Dirichlet grid, integrated with explicit Euler and a five-point Laplacian. In diffusion mode,

$$
U^{n+1} = U^{n} + \Delta t\,\big(D\,\nabla_h^2 U^{n} + F(\mathbf{x})\,\phi_n\big),
$$

where $F$ is a fixed forcing mask: the input $u_t \in \mathbb{R}^{d}$ is injected at random points, each point carrying one randomly chosen input component with a random scale. Each input step is held for several micro-steps ($\phi_n$ sets constant, impulse or periodic forcing within the step), so the field integrates and spreads the input history. Leaky-diffusion and damped-wave modes are included. Explicit schemes have a hard stability limit, and the code checks it:

$$
2D\,\Delta t\left(\frac{1}{\Delta x^2}+\frac{1}{\Delta y^2}\right) \le 1 \quad \text{(diffusion)}, \qquad c\,\Delta t\sqrt{\frac{1}{\Delta x^2}+\frac{1}{\Delta y^2}} \le 1 \quad \text{(wave, CFL)}.
$$

The comparison run sits at 0.90 on the diffusion number, inside the limit.

**Three readouts.** Let $s_t$ be the readings of fixed sensors and $\tilde U_t$ the field standardised over space at time $t$.

- *Linear:* $\hat y_t = A s_t + b$.
- *Static attention:* an MLP of the sensor readings produces weights $w_q(s_t)$ for fixed random query points $\mathbf{q}_q$, and $\hat y_t = \sum_q w_q(s_t)\,\tilde U_t(\mathbf{q}_q)$.
- *Adaptive sensing:* the same MLP also outputs the positions, $\mathbf{q}_q(s_t) = \sigma(\cdot) \in [0,1]^2$, and

$$
\hat y_t = \sum_{q=1}^{Q} w_q(s_t)\,\tilde U_t\big(\mathbf{q}_q(s_t)\big),
$$

with $\tilde U_t(\mathbf{q})$ evaluated by bilinear interpolation (`grid_sample`). The interpolation makes the output differentiable in $\mathbf{q}$, so positions train by ordinary backpropagation; the gradient with respect to a position is the local slope of the interpolated field.

The PDE itself is not differentiated through. It is simulated once, and all three readouts are trained on the same fields, which makes the comparison clean.

## Results

The tracked comparison: eight systems (Hénon and logistic maps; Duffing, Van der Pol, Mackey–Glass, double pendulum, Rössler and Lorenz sampled at $dt = 0.01$), 2,000 steps each with an 80/20 split, a 64×64 diffusion reservoir, 64 query points and 3 seeds. Errors are one-step test MSE on standardised data, mean ± std over seeds.

| system | linear | static attention | adaptive | persistence |
|---|---:|---:|---:|---:|
| Hénon map | 0.4205 ± 0.0292 | 0.0216 ± 0.0087 | **0.0131** ± 0.0110 | 1.3052 |
| logistic map | 0.2812 ± 0.0058 | 0.0370 ± 0.0086 | **0.0163** ± 0.0018 | 0.5561 |
| Duffing | 0.0014 | 0.0006 | 0.0007 | **0.0001** |
| Mackey–Glass | 0.0074 | 0.0018 | 0.0010 | **0.0001** |
| Lorenz | 0.1902 ± 0.0313 | 1.5733 ± 2.5177 | 1.9167 ± 3.1613 | **0.0102** |

The persistence column is the trivial forecast $\hat y_{t+1} = y_t$. Dividing each readout's error by it gives a scale-free view across systems:

<figure><img src="/media/adaptive-sensing/post-vs-persistence.webp" alt="Bar chart of test MSE divided by persistence MSE for linear, static-attention and adaptive readouts on eight systems, log scale; only the two maps fall below one." width="1316" height="663" loading="lazy" decoding="async" /><figcaption>One-step test error relative to the persistence forecast (median over 3 seeds, log scale). Below the dashed line a readout beats "next = current". Only on the two maps does any readout do so; there, adaptive sensing is best. Data: results/readout_comparison/summary.md. <a href="https://github.com/fekoester/ASAERC">Source ↗</a></figcaption></figure>

**On the maps, attention wins clearly.** On Hénon, adaptive sensing has about 1/30 of the linear readout's error and 1/100 of persistence. Consecutive values of a map genuinely differ, and the nonlinearity of the update is what the linear readout of a diffusing field cannot reproduce. Both attention readouts can: their output is a product of an MLP of the sensors and the field values, which is again a learned quadratic-type interaction.

**On the smooth flows, nothing beats persistence.** This is a property of the benchmark, not of the reservoir. For a stationary series with variance $\sigma^2$ and lag-one autocorrelation $\rho_1$,

$$
\mathbb{E}\big[(y_{t+1}-y_t)^2\big] = 2\sigma^2(1-\rho_1), \qquad 1-\rho_1 \approx \frac{\Delta t^2}{2}\,\frac{\langle \dot y^2\rangle}{\sigma^2} \quad (\Delta t \to 0),
$$

so persistence error vanishes quadratically in the sampling step, while a learned readout's error is bounded below by its approximation error. At $dt = 0.01$ persistence scores between 6e-5 and 1e-2 on standardised data, below every trained readout, and predicting the increment (`target_mode: delta`) does not change that. Testing flows meaningfully needs a larger step (`make_raw_data.py --dt`) or a longer horizon.

## What does not work yet

- **Training is not robust.** On Lorenz and Rössler some seeds diverge while others reach about 0.06; for Lorenz with the delta target the adaptive readout scores 1.37 ± 2.33. The train–test gap is large as well (train MSE 0.003 against test 0.09 in the run shown in the page's animation). A lower learning rate than the default 0.01 is the first thing to try.
- **Query points collapse.** Without a repulsion term the adaptive queries drift into a single cluster, visible in the animation on this page. Collapsed queries sample nearly the same value, so the readout loses most of the diversity it was supposed to gain. `repulsion_coef > 0` spreads them out; its effect on accuracy has not been benchmarked.
- **The headline is on maps only.** Two of eight systems show the effect cleanly, at one reservoir size and one training budget. Whether moving queries beat a larger number of fixed queries at equal parameter count is untested.
- **The physics is idealised.** Sensing a field at arbitrary, continuously moving points with bilinear interpolation is easy in simulation; in a physical medium it would mean steerable probes or a camera with a learned region of interest.

## Reproduce it

```bash
pip install -e ".[dev]"
python scripts/make_raw_data.py --out_dir raw_data            # 8 chaotic systems and maps
python scripts/preprocess_data.py --raw_dir raw_data --out_dir processed_data
python scripts/run_experiment.py --config configs/example.yaml --device cuda
python scripts/plot_run.py --run_dir runs/run_seed0
```

The readout comparison on one reservoir and dataset, and an animation of a trained run:

```bash
python scripts/compare_readouts.py --config configs/example.yaml --seeds 0,1,2 --target-modes next,delta
python scripts/animate_field.py --run_dir runs/run_seed0 --system mackey_glass --out field.gif
```

Preprocessing standardises each series with statistics from its training part only, so the test segment does not leak into the scaling.

- Code: [github.com/fekoester/ASAERC](https://github.com/fekoester/ASAERC)
- Readout background: F. Köster, K. Kanno, J. Ohkubo and A. Uchida, *Attention-enhanced reservoir computing*, [Phys. Rev. Applied 22, 014039 (2024)](https://doi.org/10.1103/PhysRevApplied.22.014039)
