---
updated: '2026-12-14'
description: 'The master memory function for delay-based reservoirs, derived: from the linearised delay equation to closed-form memory capacity, and why delays fail.'
---

## Why a closed form

A delay-based reservoir computer is one nonlinear node, often a semiconductor laser or an electronic circuit, with a delayed feedback loop. The input is multiplied by a mask and fed in time-multiplexed, so that $N$ points along the delay line act as $N$ "virtual nodes" (Appeltant et al., 2011). The construction is cheap in hardware, but its performance depends sensitively on a handful of timing parameters: the node spacing $\theta$, the delay $\tau$, the clock cycle $T = N\theta$ and the feedback strength.

The usual way to choose them is a simulation sweep: integrate the delay differential equation for every parameter combination, record states, fit readouts, compute memory capacity. The master memory function (Köster, Yanchuk and Lüdge, IEEE TNNLS 35, 7712, 2024) replaces that with a closed form. For single-variable dynamics and small inputs, the linear memory capacity follows from two linearisation numbers and the timing, with no time series at all. Hour-long scans become milliseconds, and the formula shows *why* certain delays are bad.

## Background

Memory capacity was introduced by Jaeger (2001) as the sum over delays of the squared correlation between the input $k$ steps back and its best linear reconstruction from the state; it is bounded by the number of state variables. Dambre et al. (2012) generalised it to nonlinear targets, the information processing capacity (implemented in [MC_calc](/projects/mc-calc/)). Inubushi and Yoshimura (2017) studied the trade-off between memory and nonlinearity.

For delay-based reservoirs specifically, the interplay between $\tau$ and $T$ has been studied numerically and analytically. Stelzer et al. (2020) showed that a clock cycle that is not resonant with the delay boosts performance. Related work from the same groups analysed delay reservoirs through the eigenvalues of their linearisation (Köster, Yanchuk and Lüdge, J. Phys. Photonics 2021), the limits of their recall (Köster, Ehlert and Lüdge, Cognitive Computation 2023) and the role of delay times in photonic implementations (Hülser et al., Optical Materials Express 2022). The master memory function condenses the linear part of that picture into one formula.

## From delay equation to memory function

Start from a scalar delay system driven by the masked input, $\dot s = f\big(s(t), s(t-\tau), I(t)\big)$, and linearise it around its fixed point. In the repository's sign convention the local term carries $a < 0$ directly:

$$
\delta\dot s(t) = a\,\delta s(t) + b\,\delta s(t-\tau) + c\,I(t), \qquad a < 0 .
$$

Over one node interval $\theta$ the input is constant, and with $\tau = \nu\theta$ the delayed term is the value of a node $\nu$ intervals earlier. Treating that term as constant over the interval and integrating $\dot y = a y + \text{const}$ exactly gives a linear map on the sampled node values $s_j = \delta s(j\theta)$:

$$
s_j = p\,s_{j-1} + m\,s_{j-\nu} + \gamma\,I_j, \qquad p = e^{a\theta}, \quad m = \frac{b}{a}\,(p-1), \quad \gamma = \frac{c}{a}\,(p-1).
$$

Here $p$ is the inertia that couples each virtual node to its predecessor, and $m$ the feedback that couples it to the node one delay back. The input is $I_j = u_{\lfloor j/N \rfloor}\, w_{j \bmod N}$, with mask $w$.

**Unrolling.** In $z$-transform language the map is $S(z) = \gamma I(z)/(1 - p z^{-1} - m z^{-\nu})$. Expanding the geometric series and then each power binomially,

$$
\frac{1}{1 - (p z^{-1} + m z^{-\nu})} = \sum_{n\ge 0}\big(p z^{-1} + m z^{-\nu}\big)^n = \sum_{i,k\ge 0}\binom{i+k}{i} p^{i} m^{k} z^{-(i + k\nu)},
$$

so every node value is an explicit weighted sum over past inputs:

$$
s_j = \gamma \sum_{i,k \ge 0} \binom{i+k}{i}\, p^{i} m^{k}\, I_{j-i-k\nu} .
$$

The coefficient $\binom{i+k}{i}$ counts the orderings of $i$ inertial steps and $k$ round trips through the delay. The series converges absolutely when $p + |m| < 1$, which for $a < 0$ reduces to $|b| < |a|$: the delay-independent stability condition of the linear delay equation.

**Memory capacity.** Node $n$ in clock cycle $c$ has index $j = cN + n$. The term $(i,k)$ contributes the input $u_{c-l}$ with $l = \lceil (i + k\nu - n)/N \rceil$ and mask weight $w_{(n - i - k\nu) \bmod N}$. Collecting all contributions to recall step $l$ gives a state matrix $\tilde S \in \mathbb{R}^{N\times L}$ whose column $\tilde S_l$ is the response of all $N$ nodes to the input $l$ cycles back. For i.i.d. inputs, the best linear reconstruction of $u_{c-l}$ then has capacity

$$
C_l = \tilde S_l^{\top}\big(\tilde S \tilde S^{\top} + \lambda I\big)^{+} \tilde S_l, \qquad \mathrm{MC} = \sum_l C_l \le N .
$$

This is the regression formula with the empirical covariance replaced by its exact expectation. The only inputs are $a$, $b$, $\theta$, $N$, $\nu$ and the mask: no simulation, no sampling noise.

## What the memory function shows

<figure><img src="/media/master-memory-function/post-memory-functions.webp" alt="Memory capacity per recall step for four delays: tau equal to 50, 60, 75 and 141 node intervals; the resonant delay of 50 decays fastest, 141 is jagged and reaches furthest." width="1162" height="579" loading="lazy" decoding="async" /><figcaption>Memory functions C_l from the closed form for a = −0.5, b = 0.4, θ = 0.5, N = 50 virtual nodes and mask seed 0. τ = 50θ is the resonance τ = T; non-resonant delays remember more and longer. <a href="https://github.com/fekoester/MMF">Source ↗</a></figcaption></figure>

The figure shows the capacity per recall step for four delays at fixed $a$, $b$, $\theta$ and $N = 50$. The total ranges from 8.1 at $\tau = 50\theta$ to 14.6 at $\tau = 141\theta$, almost a factor of two from the delay alone.

**Why the resonance is bad.** The case $\tau = T$ ($\nu = N$) can be understood exactly in a limit. Let the node response be fast, $p \to 0$, so only $i = 0$ terms survive. Then $I_{j - kN} = u_{c-k}\, w_n$ for every $k$, and

$$
s_{c,n} = \gamma\, w_n \sum_{k\ge 0} m^{k} u_{c-k} .
$$

Every node holds the same scalar, multiplied by its own mask value. The state matrix has rank one, and the total capacity is at most 1, however large $N$ is. With $\nu = N + 1$ instead, $I_{j-k(N+1)}$ carries mask weight $w_{(n-k) \bmod N}$: each round trip shifts the mask by one node, different recall steps see different mask patterns, and the columns of $\tilde S$ become linearly independent. At finite $p$ the inertia smears this sharp distinction, which is why the delay scan on this page shows dips near multiples of $T$ rather than a collapse to 1. The jagged curve at $\tau = 141\theta = 2T + 41\theta$ has the same origin: each echo of an input arrives in a different clock cycle and at a shifted node, so neighbouring recall steps are reconstructed from quite different combinations of nodes.

## The off-by-one in v0.1

The original program summed the input offset as $i + k(\nu + 1)$ instead of $i + k\nu$. It computed the memory function of $\tau = (\nu+1)\theta$, not of the delay the user asked for. Direct simulation of the linear map confirmed this in version 0.2: v0.1 matches a simulation with delay $\nu + 1$ to within 0.003–0.007 per recall step, and differs from one with delay $\nu$ by up to 0.35 per step and up to 20% in total MC.

The resonance argument explains why one node interval can matter that much. Near $\nu = N$, moving the delay by one $\theta$ is exactly the difference between the degenerate case, in which every round trip returns to the same mask entry, and the shifted case, in which it does not. Version 0.2 follows the paper's $\tau = \nu\theta$ by default, and `-delayConvention legacy` keeps old results reproducible. The tests now check, for three parameter sets, that the closed form agrees with direct simulations to within 0.01 per recall step, and that the C++ program and the Python package agree to $10^{-8}$ given the same mask.

## Limitations

- The function is linear. It gives the linear memory capacity of the linearised system, valid for small inputs around a stable fixed point. Nonlinear capacity, and reservoirs operated near instabilities, need simulation and tools such as [MC_calc](/projects/mc-calc/).
- Single-variable dynamics only. A laser with carrier and field dynamics, or any node with more than one relevant variable, does not reduce to this scalar map without further approximation.
- In this derivation the delayed term is piecewise constant over one node interval. That is accurate when $\theta$ is short compared with the node's response time, and it becomes an approximation otherwise.
- The default regulariser ($\lambda = 10^{-6}$ times the largest entry of $\tilde S \tilde S^\top$) sets how small a contribution still counts as memory; noise in a physical system would cut capacity earlier.

## Reproduce it

```bash
pip install git+https://github.com/fekoester/MMF.git
```

```python
from mmf import master_memory_function
C = master_memory_function(a=-0.5, b=0.4, theta=0.5, N=100, tau_in_theta=141)   # capacity per recall step
print(C.sum())                                                                   # total linear memory capacity
```

The C++ program (needs Armadillo and Boost headers), or Docker:

```bash
make && ./MMF -a -0.5 -b 0.4 -N 100 -tauInTheta 141 -theta 0.5
docker build -t mmf .
docker run --rm -v "$PWD":/work mmf -a -0.5 -b 0.4 -N 100 -tauInTheta 141 -theta 0.5
```

The Python package also provides `simulate_memory_capacity`, which runs the linear map with random inputs as ground truth, and `scan`, which sweeps one parameter. Both accept your reservoir's actual mask via `mask=`.

- Code: [github.com/fekoester/MMF](https://github.com/fekoester/MMF)
- Paper: F. Köster, S. Yanchuk and K. Lüdge, *Master memory function for delay-based reservoir computers with single-variable dynamics*, [IEEE Trans. Neural Netw. Learn. Syst. 35, 7712 (2024)](https://doi.org/10.1109/TNNLS.2022.3220532), [arXiv:2108.12643](https://arxiv.org/abs/2108.12643)
