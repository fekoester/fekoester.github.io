---
updated: '2026-12-14'
description: 'Why a state-dependent readout helps small reservoirs forecast chaos: the attention readout is a learned quadratic form. Benchmarks, node counts, limits.'
---

## The question

A reservoir computer has two parts: a fixed dynamical system that the input drives, and a readout that is trained. In the textbook version the readout is linear, $\hat y_t = W_{\text{out}} x_t$, fitted in closed form by ridge regression. That is fast and convex, but it puts the entire burden of nonlinearity on the reservoir. If the reservoir is small, as physical reservoirs usually are, it has too few independent nonlinear features for a linear map to reconstruct a chaotic flow.

The attention-enhanced reservoir computer (Köster, Kanno, Ohkubo and Uchida, Phys. Rev. Applied 22, 014039, 2024) keeps the reservoir fixed and makes the readout weights a function of the current state. The questions are how much that buys, for which reservoir sizes, and at what cost in trainable parameters and training stability. AERes is the PyTorch library that implements it and benchmarks it against the linear readout on the same reservoirs.

## Background

Echo state networks (Jaeger, 2001) and their use for chaotic forecasting are well established: Jaeger and Haas (2004) predicted Mackey–Glass far ahead, and Pathak et al. (2018) forecast the Kuramoto–Sivashinsky equation for several Lyapunov times. The comparison with trained recurrent networks by Vlachas et al. (2020) found reservoirs competitive when they are large enough. Next-generation reservoir computing (Gauthier et al., 2021) went the other way and removed the reservoir altogether: a linear readout on polynomial monomials of time-delayed inputs.

On the hardware side, delay-based reservoirs (Appeltant et al., 2011) turn a single laser or electronic node with feedback into tens to hundreds of virtual nodes; the review by Tanaka et al. (2019) covers other substrates. In all of them the node count is the expensive resource. A readout that extracts more from fewer nodes is therefore worth more in hardware than in software, which is the main motivation for the 2024 paper's focus on small photonic reservoirs.

## The readout as a learned quadratic form

The reservoir in AERes is a seeded echo state network, $x_{t+1} = (1-a)\,x_t + a\tanh(W x_t + W_{\text{in}} u_t + b)$, with standardised states. The linear attention readout generates one weight matrix per time step from the state itself:

$$
W(x) = \operatorname{reshape}_{d\times N}(A x + c), \qquad \hat y_j = \frac{1}{N}\sum_{i=1}^{N} W_{ji}(x)\,x_i ,
$$

where $d$ is the output dimension, $A \in \mathbb{R}^{Nd \times N}$ and $c \in \mathbb{R}^{Nd}$. Expanding the product shows what this is:

$$
\hat y_j = \frac{1}{N}\Big( x^\top Q_j\, x + c_j^\top x \Big), \qquad (Q_j)_{ik} = A_{(j,i),k} .
$$

The linear attention readout is exactly a quadratic regression in the reservoir states. Only the symmetric part of each $Q_j$ affects the output, so its $N^2 d + Nd$ trainable weights span all $N(N+1)/2$ quadratic monomials $x_i x_k$ per output plus the linear terms. The "attention" weights $W_{ji}(x)$ are a convenient way to parameterise that form and to generalise it: the deep variant inserts a tanh layer into the weight generator, and the node-trajectory variant runs self-attention over the recent trajectories of the nodes, each node a token.

This makes the connection to next-generation reservoir computing explicit. NG-RC builds quadratic monomials of delayed *inputs* and fits them linearly; the linear AER builds quadratic monomials of *reservoir states*, which already mix many delays nonlinearly, and fits them by gradient descent (Adam, 150 epochs in the benchmark) instead of in closed form. It also explains both the gain and the cost. A 25-node reservoir has 25 linear features but 325 distinct quadratic ones per output. And the trainable parameter count grows as $N^2 d$: 1,950 for 25 nodes and three outputs, 120,600 for 200 nodes.

## Benchmark results

Lorenz-63 and Rössler, 3 seeds, 8,000 points at $dt = 0.05$. Ridge's regularisation is chosen on a validation split. The valid prediction time (VPT) is the closed-loop horizon, in Lyapunov times, before the normalised error exceeds 0.4, averaged over 5 start points. The table counts all parameters, fixed reservoir included, because in hardware the fixed reservoir is the costly part.

| system | nodes | readout | total params | NRMSE | VPT (Λt) |
|---|---:|---|---:|---:|---:|
| Lorenz-63 | 25 | ridge | 803 | 0.0564 ± 0.0039 | 0.47 ± 0.13 |
| Lorenz-63 | 25 | attention | 2,675 | **0.0119** ± 0.0010 | **1.53** ± 0.41 |
| Lorenz-63 | 100 | ridge | 10,703 | 0.0060 ± 0.0008 | 1.53 ± 0.14 |
| Lorenz-63 | 50 | attention | 10,350 | 0.0074 ± 0.0011 | **2.34** ± 0.28 |
| Lorenz-63 | 200 | ridge | 41,403 | **0.0026** ± 0.0001 | **2.87** ± 0.34 |
| Lorenz-63 | 200 | attention | 161,400 | 0.0179 ± 0.0069 | 1.66 ± 0.65 |
| Rössler | 25 | ridge | 803 | 0.0549 ± 0.0070 | 0.02 ± 0.00 |
| Rössler | 25 | attention | 2,675 | **0.0172** ± 0.0026 | **0.23** ± 0.03 |
| Rössler | 200 | ridge | 41,403 | **0.0035** ± 0.0001 | **1.77** ± 0.15 |

<figure><img src="/media/attention-enhanced-reservoir/post-vpt-vs-params.webp" alt="Valid prediction time against total parameter count for ridge and attention readouts on Lorenz-63 and Rössler, with node counts labelled." width="1295" height="586" loading="lazy" decoding="async" /><figcaption>Valid prediction time against total parameters (fixed reservoir plus readout), mean ± std over 3 seeds, labelled by node count. On Lorenz-63, 25 attention nodes match 100 ridge nodes at a quarter of the parameters; at 200 nodes ridge wins. Data: benchmarks/results/results.csv. <a href="https://github.com/fekoester/AERes">Source ↗</a></figcaption></figure>

Read by node count, the gain is concentrated where the paper put it. On Lorenz-63 a 25-node reservoir with the attention readout reaches the same VPT (1.53 Lyapunov times) as a 100-node reservoir with ridge, with 2,675 total parameters against 10,703. In trainable parameters alone the comparison reverses (1,950 against 303), so the saving is in nodes, the hardware resource, not in fitted weights. At 50 nodes attention reaches 2.34 Lyapunov times, a horizon ridge needs about 200 nodes to beat.

At 200 nodes ridge wins clearly on both systems. The quadratic form then has 120,600 trainable coefficients, more than the number of scalar training targets in an 8,000-point three-dimensional series, and 150 epochs of Adam neither converge it nor regularise it the way the closed-form ridge solution is regularised. The node-trajectory attention readout trails the linear attention readout at these budgets. Mackey–Glass ($\tau = 17$) does not separate the readouts at all: every one of them sits at the measurement-noise floor, NRMSE ≈ 0.05.

## What the papers add

The 2024 paper applies the readout to delay-based laser reservoirs, where small node counts are the norm, and reports the improvement in closed-loop forecasting of chaotic systems. The follow-up preprint (Köster, Kanno and Uchida, arXiv:2505.05852, 2025) trains a single attention-enhanced reservoir, with one set of weights, to reproduce several chaotic systems (Lorenz, Rössler, Hénon, Duffing and Mackey–Glass) and to switch between their attractors without retraining. The quadratic picture gives an intuition for why that is easier with a state-dependent readout: different attractors occupy different regions of reservoir state space, and a readout whose effective weights depend on the state can act as a different linear map in each region.

## Limitations

- The benchmark is three seeds on two systems at one training budget. Error bars on VPT are wide, for example ±0.65 Lyapunov times for attention at 200 nodes on Lorenz.
- The attention readout is trained iteratively. It loses the closed-form, convex fit that makes ridge readouts attractive, including for hardware where retraining must be fast.
- The quadratic parameter count limits the readout to small reservoirs unless the weight generator is factorised or much more strongly regularised.
- Gains at large node counts were not observed here; the claim is specifically about small reservoirs.

## Reproduce it

```bash
pip install git+https://github.com/fekoester/AERes.git
python benchmarks/run_benchmark.py          # ~30 min on 2 CPU cores
python benchmarks/plot_benchmark.py benchmarks/results/results.csv lorenz,rossler
```

The library's built-in systems are Lorenz-63, a coupled Lorenz pair, Lorenz-96 (36-dimensional, $F = 8$), Rössler, Mackey–Glass ($\tau = 17$) and Kuramoto–Sivashinsky (64-dimensional, $L = 22$, ETDRK4). `Reservoir.forecast(...)` runs closed-loop forecasts with any of the readouts, any fitted scikit-learn regressor or a plain function, and `valid_prediction_time` computes the horizon metric.

- Code: [github.com/fekoester/AERes](https://github.com/fekoester/AERes)
- Paper: F. Köster, K. Kanno, J. Ohkubo and A. Uchida, *Attention-enhanced reservoir computing*, [Phys. Rev. Applied 22, 014039 (2024)](https://doi.org/10.1103/PhysRevApplied.22.014039), [arXiv:2312.16503](https://arxiv.org/abs/2312.16503)
- Preprint: F. Köster, K. Kanno and A. Uchida, *Attention-enhanced reservoir computing as a multiple dynamical system approximator*, [arXiv:2505.05852](https://arxiv.org/abs/2505.05852)
- Related: the same readout on a [PDE field reservoir](/projects/adaptive-sensing/) and as a [language model](/projects/reservoir-language-model/).
