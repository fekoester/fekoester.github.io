---
updated: '2026-12-14'
description: 'Measuring the information processing capacity of a reservoir: Legendre targets, the N-dimensional budget, the chi-squared threshold, known answers.'
---

## What it measures

"How good is this reservoir?" has no answer without a task. Information processing capacity gives a task-independent one. Drive the system with independent random inputs, record its states, and ask how well a linear readout can reconstruct every function of the past inputs in an orthogonal basis: each delayed input on its own, its square, products of two delayed inputs, and so on. Each reconstruction gets a capacity between 0 and 1, and the capacities add up to at most the number of state variables.

The result is an itemised budget. A system with $N$ state variables has $N$ units of capacity to spend, and the measurement shows how it spends them: on recent or distant inputs, on linear memory or on nonlinear transformations. MC_calc computes that budget from recorded states. It contains a C++ program and an equivalent NumPy package, tested to give the same numbers. It is listed as the code of Hülser, Köster, Lüdge and Jaurigue, *Deriving task specific performance from the information processing capacity of a reservoir computer* (Nanophotonics 12, 937, 2023).

## Background

Jaeger (2001) defined the linear memory capacity of an echo state network: the sum over delays $k$ of the squared correlation between $u_{t-k}$ and its best linear reconstruction from the state $x_t$, bounded by $N$. Dambre, Verstraeten, Schrauwen and Massar (Sci. Rep. 2, 514, 2012) generalised it to arbitrary functions of the input history and proved the key structural result: for a system with fading memory, the capacities over a complete orthonormal basis of such functions sum to the number of linearly independent state variables. Their framework made the memory–nonlinearity trade-off measurable, and it has become the standard task-independent benchmark for echo state networks, delay-based and photonic reservoirs. MC_calc is an implementation of that framework, with attention to the finite-sample statistics that decide whether the numbers mean anything.

## The math

**Targets.** Inputs $u_t$ are i.i.d. uniform on $[-1, 1]$. The basis functions are products of normalised Legendre polynomials of delayed inputs,

$$
y_t = \prod_j \tilde P_{d_j}(u_{t-k_j}), \qquad \tilde P_d = \sqrt{2d+1}\,P_d, \qquad k_1 < k_2 < \dots, \quad d_j \ge 1 .
$$

Under the uniform measure, $\mathbb{E}[\tilde P_d(u)\tilde P_{d'}(u)] = \delta_{dd'}$, and products over distinct delays factorise by independence. So all targets have unit variance and are mutually orthogonal. The degree of a target is $\sum_j d_j$: degree 1 is linear memory, degree 2 contains $\tilde P_2(u_{t-k})$ and $u_{t-k}u_{t-l}$, and so on.

<figure><img src="/media/mc-calc/post-basis-threshold.webp" alt="Left: normalised Legendre polynomials of degree 1 to 4 on the interval from minus one to one. Right: the null distribution of the capacity of an unrelated target, peaked near 0.005, and the threshold line at 0.0418." width="1235" height="579" loading="lazy" decoding="async" /><figcaption>Left: the single-delay building blocks, orthonormal under the uniform input distribution. Right: the capacity of a target unrelated to the states, for N = 50 and T = 10,000, against the default significance threshold. Drawn from the formulas in this article. <a href="https://github.com/fekoester/MC_calc">Source ↗</a></figcaption></figure>

**Capacity.** With states $X \in \mathbb{R}^{T\times N}$ and target $y \in \mathbb{R}^{T}$, both centred over time, the capacity is the fraction of the target's variance that the ridge readout reproduces:

$$
C[y] = \frac{y^\top X\,(X^\top X + \lambda I)^{+}\,X^\top y}{y^\top y} \in [0, 1] .
$$

At $\lambda \to 0$ this is $\lVert P_X y\rVert^2/\lVert y\rVert^2$, with $P_X$ the orthogonal projector onto the column space of $X$.

**Why the total is at most $N$.** For orthonormal targets $\hat y_\alpha$ (unit vectors in the sample), $\sum_\alpha \hat y_\alpha \hat y_\alpha^\top \preceq I$, so

$$
\sum_\alpha C[y_\alpha] = \sum_\alpha \hat y_\alpha^\top P_X\, \hat y_\alpha = \operatorname{tr}\Big(P_X \sum_\alpha \hat y_\alpha \hat y_\alpha^\top\Big) \le \operatorname{tr} P_X = \operatorname{rank} X \le N .
$$

That is Bessel's inequality in matrix form. Dambre et al. showed that equality holds in the population limit for a fading-memory system and a complete basis: the capacity is conserved, only redistributed between degrees and delays.

## The finite-sample threshold

In a finite sample the targets are not exactly orthogonal to the states, even when they are unrelated. If $y$ is independent of $X$, its normalised projection onto an $N$-dimensional subspace of $\mathbb{R}^T$ is distributed (exactly for Gaussian $y$, approximately otherwise) as a $\mathrm{Beta}(N/2, (T-N)/2)$ variable, so for $T \gg N$

$$
C[y] \approx \frac{\chi^2_N}{T}, \qquad \mathbb{E}\,C[y] \approx \frac{N}{T} .
$$

For $N = 50$ and $T = 10{,}000$ that is 0.005 per target. It looks negligible until one counts targets. With delays $0$–$49$ there are 50 degree-1 targets, $50 + \binom{50}{2} = 1{,}275$ of degree 2 and $50 + 50\cdot 49 + \binom{50}{3} = 22{,}100$ of degree 3. Summed without a threshold, the degree-3 noise alone would contribute about $22{,}100 \times 0.005 \approx 110$ units of spurious capacity, more than twice the true upper bound of 50.

MC_calc therefore counts a capacity only if it exceeds

$$
\theta = F\,\frac{\chi^2_{N}\text{-quantile}(1-p)}{T}, \qquad F = 4,\ p = 10^{-5} .
$$

For $N = 50$ the quantile is 104.5, so $\theta \approx 0.0418$. The small $p$ keeps the expected number of false positives below one even over tens of thousands of targets, and the factor $F$ adds margin for the ridge term and for correlations between targets in a finite sample. A scan along increasing delay stops after `-patience` (default 20) consecutive sub-threshold delays, which keeps degree-3 scans affordable; `-patience 0` scans every delay.

## Checks and conventions

The tests use systems whose capacity is known exactly.

- A delay line $x_t = (u_t, \dots, u_{t-9})$ has linear capacity exactly 10 and no nonlinear capacity.
- Appending $u_t^2$ and $u_t u_{t-3}$ to it adds exactly 2 in degree 2.
- A tanh echo state network without bias is an odd function of its inputs, so it has no even-degree capacity.
- The total never exceeds $N$.

The bundled example, a 50-node tanh ESN with bias (spectral radius 0.95, input scale 0.5, bias 0.2, $T = 10{,}000$ after a washout of 500), has a total capacity of 43.2 out of 50.

**Alignment** is where most wrong capacities come from. In the C++ program, state row $k$ belongs to input index $k + K$ (`start_target_row`, default 1,000), so that a washout of 1,000 steps can be dropped from the states but not from the inputs. The Python package defaults to aligned arrays, `inputs[t]` driving `states[t]`, and drops the first `max_delay − 1` rows so that every delay is defined; `offset=K` switches to the C++ convention. Version 0.2 fixed two silent failures here: `-threshold` was overwritten by the χ² value and had no effect, and an input file shorter than the state rows plus `start_target_row` was read past its end, giving wrong capacities with exit code 0. Both are now caught. With default settings the capacities are identical to v0.1, checked on a delay line, a delay line with quadratic features and a 50-node ESN.

## Limitations

- The measure is defined for i.i.d. uniform inputs. Capacities for a structured input signal, the one a reservoir sees in an application, are not the same numbers; the Nanophotonics paper above relates capacities to task performance.
- Legendre products are the right basis for uniform inputs only. Gaussian inputs would need Hermite polynomials, and the code does not switch bases.
- High degrees are expensive. The number of targets grows combinatorially with degree and delay range, and the patience heuristic can stop a scan before a late, isolated contribution.
- The capacity is a property of the system together with $T$, $\lambda$ and the threshold. Comparisons between reservoirs are fair only with the same settings.

## Reproduce it

```bash
pip install git+https://github.com/fekoester/MC_calc.git
python -m mc_calc states.npy inputs.npy --plot capacity.png    # states: (T, N), inputs: (T,) uniform in [-1, 1]
```

```python
from mc_calc import information_processing_capacity
res = information_processing_capacity(states, inputs, max_degree=3, max_delay=50)
print(res.total_per_degree[1:], res.total)
```

For large state files, the C++ program (needs Armadillo and Boost headers) gives the same numbers:

```bash
make
./MC -state_file states.txt -input_file inputs.txt -output_file capacities.txt -max_power_nonlinear_memory 4
```

Its output has one row per significant target, with delays, Legendre orders, the capacity and running totals per degree; the last row holds the totals.

- Code: [github.com/fekoester/MC_calc](https://github.com/fekoester/MC_calc)
- Method: J. Dambre, D. Verstraeten, B. Schrauwen and S. Massar, *Information processing capacity of dynamical systems*, [Sci. Rep. 2, 514 (2012)](https://doi.org/10.1038/srep00514)
- Application: T. Hülser, F. Köster, K. Lüdge and L. Jaurigue, [Nanophotonics 12, 937 (2023)](https://doi.org/10.1515/nanoph-2022-0415)
- Related: the [master memory function](/projects/master-memory-function/) gives the linear part in closed form for delay-based reservoirs.
