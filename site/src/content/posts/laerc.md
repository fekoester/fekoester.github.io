---
updated: '2026-12-14'
description: 'A language model with frozen random reservoirs instead of self-attention: block equations, multi-timescale memory, a diagonal scan, GPT comparisons.'
---

## Why layer reservoirs

The single-layer [reservoir language model](/projects/reservoir-language-model/) showed that a frozen random reservoir with a learned, state-dependent readout gets close to a small Transformer on characters. LAERC asks the next questions. What happens with many layers, with subword tokens, and with a context of 1,024 tokens instead of 32? And where does a GPT of the same width and depth pull ahead?

The design constraint stays the same: the recurrent weights are random and never trained. No gradient flows through any reservoir. Everything that learns is token-wise (MLPs, gates, feed-forward layers, embeddings), and the only path for information between positions is the frozen dynamics.

## The block

Each of the $L$ blocks maps a residual stream $x_t \in \mathbb{R}^D$ to a new one, with a reservoir of $R = 4D$ units:

$$
\begin{aligned}
h_t &= \tanh\!\big(U\,\mathrm{LN}(x_t) + W h_{t-1}\big) \\
r_t &= e^{s}\,\mathrm{MLP}\big(\mathrm{LN}(h_t)\big) \\
g_t &= \sigma\big(\mathrm{MLP}(\mathrm{LN}([x_t, r_t]))\big) \\
y_t &= m_t + \alpha\,\mathrm{FFN}(\mathrm{LN}(m_t)), \qquad m_t = g_t \odot r_t + (1-g_t)\odot x_t .
\end{aligned}
$$

$U$ and $W$ are random and frozen. The readout MLP decides what to extract from the reservoir state, the gate $g_t$ decides per channel how much of it replaces the residual stream, and the feed-forward layer starts switched off ($\alpha = 0$ at initialisation, as in ReZero). Embedding and output weights are tied. This is the "attention" in the name: the model attends to features of a high-dimensional fading memory of the past, not to individual past tokens, so there is no key–value cache and generation costs one reservoir step per token. A test checks that feeding a sequence in pieces gives the same logits as feeding it at once.

The spectral radius $\rho$ of $W$ sets the memory. A perturbation decays roughly like $\rho^t$, so the memory timescale is

$$
\tau_\rho = \frac{1}{\ln(1/\rho)} \approx 10 \text{ tokens at } \rho = 0.9, \qquad \approx 100 \text{ at } \rho = 0.99 .
$$

## Memory: timescales and depth

**Multi-timescale units.** With a single $\rho$, every unit forgets at the same rate. The leaky variant gives unit $i$ its own leak rate $a_i$, log-spaced from $a_{\min}$ to 1:

$$
h_t = (1-a)\odot h_{t-1} + a \odot \tanh\!\big(U\,\mathrm{LN}(x_t) + W h_{t-1}\big).
$$

Units with $a_i \approx 1$ track the last few tokens; units with $a_i \ll 1$ are near-linear running averages with timescale $\tau_i \approx 1/a_i$. Every decade of $\tau$ gets the same number of units, and the number of trainable parameters does not change.

**Why stacking alone is slow.** Linearise each block as a leaky filter with impulse response $e^{-t/\tau}/\tau$, transfer function $1/(1+s\tau)$. Block $L$ sees the input through $L$ such filters in series, so its transfer function is $(1+s\tau)^{-L}$ and its impulse response is the Erlang (gamma) kernel

$$
g_L(t) = \frac{t^{L-1} e^{-t/\tau}}{(L-1)!\,\tau^{L}}, \qquad \langle t\rangle = L\tau, \quad \sigma_t = \sqrt{L}\,\tau .
$$

The reach grows only linearly in depth, and block $L$ mostly holds a band around $L\tau$ rather than everything up to it.

**Geometric depth.** `--res_depth_growth g` divides block $k$'s leak rates by $g^k$, so its timescales lie in $[g^k, g^k/a_{\min}]$ tokens. A context of $T$ then needs only $L \approx \log_g T$ blocks, the idea behind Clockwork RNNs (Koutník et al., 2014) and dilated convolutions, and, in the limit, scale-invariant memories such as Legendre Memory Units (Voelker et al., 2019) and HiPPO (Gu et al., 2020). Choosing $g \approx 1/a_{\min}$ tiles the bands without gaps.

<figure><img src="/media/laerc/post-depth-kernels.webp" alt="Left: gamma kernels of four identical stacked blocks peaking near 10, 20, 30 tokens. Right: exponential responses of four blocks with timescales 10, 40, 160 and 640 tokens." width="1278" height="556" loading="lazy" decoding="async" /><figcaption>Normalised linear response of each block to a token t steps back. Left: identical blocks give gamma kernels whose reach grows linearly with depth. Right: a geometric schedule (g = 4) multiplies the timescale per block. Drawn from the formulas above. <a href="https://github.com/fekoester/LAERC">Source ↗</a></figcaption></figure>

The repository measures this in an untrained 4-block model: perturb the first of 150 tokens and look at each block's reservoir state at the end.

| block | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| $g = 1$ (plain stack) | 2e-7 | 8e-7 | 1e-6 | 1e-6 |
| $g = 4$ ($\tau$ = 1, 4, 16, 64) | 2e-7 | 3e-7 | 5e-3 | 7e-2 |

A long horizon is not exact recall. Each block has a fixed state of $R$ units, and an echo state network's linear memory capacity is bounded by its dimension, $\sum_k \mathrm{MC}_k \le R$ (Jaeger, 2001). With a $D$-dimensional input that is about $R/D = 4$ tokens' worth of linearly recoverable history per block. Spreading timescales divides that budget over $\log \tau$; it cannot enlarge it. Copying a specific token from far back needs a state that grows with the context, such as a KV cache.

**A linear diagonal reservoir.** The tanh recurrence is sequential. `--res_mode diag` uses a frozen linear reservoir written in its eigenbasis, with $R/2$ complex modes:

$$
\tilde h_t = \lambda \odot \tilde h_{t-1} + \gamma \odot B\,\mathrm{LN}(x_t), \qquad \lambda_i = e^{-1/\tau_i + i\theta_i}, \quad \gamma_i = \sqrt{1-|\lambda_i|^2},
$$

and features $[\mathrm{Re}\,\tilde h_t, \mathrm{Im}\,\tilde h_t]$. The choice of $\gamma$ normalises each mode: for unit-variance white input the stationary variance is $\gamma_i^2/(1-|\lambda_i|^2) = 1$, however slow the mode. Because the recurrence is diagonal and time-invariant, the whole sequence is computed at once: within chunks of 32 tokens a small Toeplitz matmul with entries $\lambda^{i-j}$ ($i \ge j$), and a short loop over chunks to carry the state. Only non-negative powers of $\lambda$ appear, so the scan is numerically stable. This is the structure of S4 (Gu et al., 2021), the LRU (Orvieto et al., 2023) and Mamba (Gu and Dao, 2023), except that here $\lambda$, $B$ and $\gamma$ are random and frozen, and all nonlinearity sits in the readout, gate and FFN.

## Results

**Shakespeare, about 200k parameters.** Complete works, a byte-level BPE with 1,024 tokens, $D = 48$, $L = 4$, sequence length 128, 10,000 steps at learning rate $3\times10^{-3}$, one seed. Bits per character make the numbers comparable across tokenisers.

| model | trainable params | best val loss | bits/char |
|---|---|---|---|
| FFN only (no context) | 153,508 | 4.172 | 2.496 |
| LAERC, $\rho \approx 0.47$ (v0.1 scaling) | 201,512 | 3.628 | 2.171 |
| LAERC, $\rho = 0.9$ | 201,512 | 3.582 | 2.143 |
| LAERC, $\rho = 0.99$ | 201,512 | 3.583 | 2.144 |
| **LAERC, multi-timescale** ($a$ from $10^{-3}$ to 1) | 201,512 | **3.491** | **2.089** |
| GPT, same width and depth | 168,480 | 3.568 | 2.135 |

<figure><img src="/media/laerc/post-shakespeare-curves.webp" alt="Validation loss curves on Shakespeare with a 1,024-token BPE for the FFN-only model, LAERC variants and a GPT." width="910" height="520" loading="lazy" decoding="async" /><figcaption>Validation curves of the 200k-parameter Shakespeare benchmark. The multi-timescale reservoir leads from step 1,000 on. <a href="https://github.com/fekoester/LAERC">Source ↗</a></figcaption></figure>

Three things stand out. Longer memory alone does nothing: $\rho = 0.9$ and $0.99$ are identical, and even $\rho \approx 0.47$ gets most of the context gain over the FFN-only model. Spreading the timescales does help, adding 15% to that context gain (0.407 against 0.353 bpc). And the single-$\rho$ reservoir and the GPT are tied, with the GPT using 17% fewer parameters. A rerun on a Kaggle T4 reproduced the ordering: multi-timescale 2.074, geometric depth ($g = 4$) 2.076, GPT 2.136. The diagonal reservoir first landed at 2.142 because its fastest mode had $\tau \approx 9.5$ tokens; once the band started at $\tau = 1$ (v0.6) it reached 2.092, recovering about 70% of the gap to the leaky reservoir at 8× less training time.

**OpenWebText, about 5M non-embedding parameters.** GPT-2 BPE with the full 50,257-token vocabulary, context 1,024, the first 100k documents, 6,000 steps of 16k tokens (≈98M tokens, under one epoch, so no repetition), one Kaggle T4.

| model | non-embedding params | val loss (nats/token) | ppl | bits/char | wall time |
|---|---|---|---|---|---|
| LAERC `diag`, multiscale, $g = 2$, $D = 192$, $L = 8$ | 4.76M | 4.991 | 147 | 1.667 | 69 min |
| GPT, $D = 216$, $L = 8$, 4 heads | 4.72M | **4.570** | **96.5** | **1.526** | 62 min |

<figure><img src="/media/laerc/post-owt-curves.webp" alt="OpenWebText validation loss against tokens seen for LAERC and a GPT; the curves cross near 33 million tokens." width="770" height="440" loading="lazy" decoding="async" /><figcaption>OpenWebText validation loss. LAERC is ahead by 0.12 nats at 8M tokens; the curves cross at about 33M tokens, and the GPT is 0.42 nats ahead at 98M. <a href="https://github.com/fekoester/LAERC">Source ↗</a></figcaption></figure>

The LAERC learns faster early and then flattens, while the GPT keeps improving roughly linearly in log-tokens. It is not overfitting: its final training loss (≈4.90) is close to its validation loss, so the limit is capacity or representation. The likeliest suspect is the linear `diag` reservoir, chosen because the leaky tanh version would have taken about 13 hours at this size. The README also quotes the Kaplan et al. (2020) scaling law at this $N$ and $D$, 3.78 nats; both models are far from it because of the short, small-batch, untuned training, so only the LAERC-versus-GPT comparison under identical conditions is meaningful.

## Limitations

- Every result is one seed. The Shakespeare LAERC models have about 20% more trainable parameters than the GPT they are compared with.
- At about 5M parameters on Shakespeare with a 1,024-token context, LAERC overfits (training loss 2.76 against 3.56 on validation at its best step) and ends at 2.130 bpc against 2.060 for the GPT. The 3.8M training tokens cannot support it.
- At the scale where it matters, OpenWebText, the GPT wins by 0.42 nats per token. The early-training advantage is real but does not persist.
- GPU throughput of `diag` at long context has only been measured on a T4; at $T = 1024$ the GPT still trains about 1.6× faster in wall time.

## Reproduce it

```bash
git clone https://github.com/fekoester/LAERC.git && cd LAERC && pip install -e .
mkdir -p data/raw && curl -L https://raw.githubusercontent.com/fekoester/Shakespeare_Res/main/data/shakespeare.txt -o data/raw/shakespeare.txt
python scripts/prepare_bpe_tokens.py --raw_dir data/raw --out_dir data/shakespeare_bpe1024 --vocab_size 1024
python scripts/train_openwebtext.py --data_dir data/shakespeare_bpe1024 --seq 128 --emb 48 --layers 4 --batch 16 --epochs 10 --steps_per_epoch 1000 --lr 3e-3
```

The 200k-parameter benchmark table:

```bash
python benchmarks/run_benchmark.py --data_dir data/shakespeare_bpe1024 --emb 48 --steps 10000 --eval_interval 500 \
    --out results/shakespeare_bpe1024
```

Add `--res_leak_min 1e-3` for the multi-timescale reservoir, `--res_depth_growth g` for the geometric schedule and `--res_mode diag` for the parallel linear reservoir. `python benchmarks/speed.py` measures throughput on whatever hardware runs it.

- Code: [github.com/fekoester/LAERC](https://github.com/fekoester/LAERC)
- Paper: F. Köster and A. Uchida, *Reservoir computing as a language model*, [Phys. Rev. Applied 26, 024051 (2026)](https://doi.org/10.1103/sd11-x3ny), [arXiv:2507.15779](https://arxiv.org/abs/2507.15779); LAERC is the code base for its LAERC experiments.
