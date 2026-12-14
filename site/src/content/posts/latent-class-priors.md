---
updated: '2026-12-14'
description: 'Do distributional word-class priors help LM embeddings? Controlled tests on toy worlds, TinyStories and FineWeb: semantic gains, shrinkage, a negative result.'
---

## The question

A language model learns one embedding row per token, and each row is trained only by the positions where that token occurs. A word seen ten times gets ten noisy gradient updates; a word seen a million times gets a million. Nothing in plain gradient descent lets the rare word borrow strength from words that behave like it. Classical NLP had a name for that borrowing: class-based language models. Brown et al. (1992) clustered words by their contexts, and Goodman (2001) showed that interpolating class n-grams with word n-grams still helps on top of a strong word model.

The idea tested here is the smallest neural version of that. Cluster the vocabulary once, before training, from co-occurrence statistics, and give every token a shared class vector in addition to its own:

$$
e_t = E_t + C_{c(t)}, \qquad c:\ \text{vocabulary} \to \{1,\dots,K\}.
$$

The map $c$ is unsupervised: positive pointwise mutual information (PPMI) over left and right context counts, a truncated SVD, row normalisation and k-means. It costs $K \cdot d$ extra parameters, a few thousand rows at most.

## Why it should work: empirical Bayes

The motivation is the oldest argument in statistics for pooling. Treat a word's "true" statistic as $\theta_w$, observed $n_w$ times with per-observation noise $\sigma^2$, and let words of the same class scatter around a class mean $\mu_c$ with variance $\tau^2$. The posterior mean shrinks the word's own estimate $\bar x_w$ toward its class:

$$
\hat\theta_w = \mu_c + \frac{n_w \tau^2}{n_w\tau^2 + \sigma^2}\,(\bar x_w - \mu_c),
$$

and the risk saved relative to the word's own estimate is

$$
\Delta(n) = \frac{\sigma^2}{n} - \frac{\sigma^2 \tau^2}{n\tau^2 + \sigma^2} = \frac{\sigma^4}{n\,(n\tau^2 + \sigma^2)} .
$$

This is large in the Zipf tail ($n \lesssim \sigma^2/\tau^2$) and vanishes for frequent words as $1/n^2$. It is the James–Stein logic applied to an embedding table. The question is whether a transformer already does this implicitly, and if not, how much an explicit class prior is worth.

## Four settings, one question

### 1. Synthetic fact worlds

The cleanest test is a world where the classes are known. 512 names live in hidden "villages", and facts of the form `X rel Y` have Y in X's village. A 2-layer transformer stores random facts at about 2 bits per parameter (2.06 at four relations per name, in line with Allen-Zhu and Li's capacity law), but it never discovers the villages: a k-means probe of its embeddings stays at chance at every width from 4 to 24. Spectral clustering of the fact graph recovers the villages exactly, and fixed spectral codes are as good as the oracle.

A degree-corrected stochastic block model version with Zipf-distributed village sizes and held-out facts gives the clearest scaling picture:

<figure><img src="/media/latent-class-priors/post-scale.webp" alt="Held-out probability on the true village against model width for plain, weight-decayed, spectral-code and oracle-code models." width="1600" height="941" loading="lazy" decoding="async" /><figcaption>Toy fact world, held-out facts: probability mass on the correct village against width (best checkpoint ≤ 16k steps; chance 0.107, Bayes 0.8). Spectral codes at d = 8 match the plain model at d = 64. <a href="https://github.com/fekoester/latent-class-priors-lm/tree/main/experiments">Source ↗</a></figcaption></figure>

The excess over Bayes falls roughly as $d^{-0.4}$ for the plain model, i.e. about $N^{-0.2}$ in parameters, against $d^{-0.8}$ with oracle codes. Matching oracle-at-$d{=}256$ with width alone would take on the order of $10^3\times$ the parameters. More facts per entity, by contrast, close the gap fast: the plain excess falls as about $F^{-0.45}$ in facts per name. A latent prior is worth a lot of data but buys its advantage where data per entity is scarce.

A side result from this stage: normalised-adjacency spectral clustering over-splits large sparse communities, because their internal random-graph spectrum (the Kesten–McKay bulk edge) sits above the village eigenvalue. The Bethe Hessian of Saade, Krzakala and Zdeborová (2014) fixes the large villages but merges the small ones below the detectability threshold.

### 2. TinyStories, word level

On real text the mapping is word ↔ entity, training count ↔ facts per entity, distributional class ↔ village. With a 4,096-word vocabulary and K = 64 classes, the token-averaged gain is small, 0.01–0.04 nats, but per word it sits exactly where shrinkage predicts: about 1 nat on words never seen in training and 0.1–0.2 nats on words seen 1–9 times. Plotted against training count $n$, the gap curves for three corpus sizes collapse onto one curve, gap $\propto n^{-b}$ with $b \approx 0.2$–$0.5$. That is shallower than the $1/n$ of the Gaussian estimate, and it survives training to convergence.

The cleanest summary is a data multiplier $k$, defined by $L_\text{plain}(kS) = L_\text{prior}(S)$ on fixed word sets measured at nested corpus sizes:

<figure><img src="/media/latent-class-priors/post-k.webp" alt="Data multiplier k of the class prior by word-frequency bin and width." width="1600" height="462" loading="lazy" decoding="async" /><figcaption>Data multiplier k of the oracle class prior on TinyStories, by word-frequency bin. Where the model is data-limited (d ≥ 64), the prior is worth roughly 1.5–3× the data, nearly uniformly in frequency. <a href="https://github.com/fekoester/latent-class-priors-lm/tree/main/experiments/tinystories">Source ↗</a></figcaption></figure>

Where the model is capacity-limited instead (d ≤ 32), more data does not close the gap at all, and the prior is worth only 10–15 % more width. Worth a lot of data, few parameters: the same asymmetry as in the toy world.

### 3. TinyStories with BPE, and the controls

Real models see sub-word pieces, so the same word streams were re-tokenised with a 512-piece BPE (1.39 pieces per word). The class code is indexed by the causal prefix word, the dictionary word spelled by the pieces so far. Over widths $d = 32 \dots 512$ the effective-parameter multiplier $m$, defined by $L_\text{plain}(mN) = L_\text{class}(N)$, is flat: 1.24, 1.21, 1.26, 1.27, 1.24. With a shared-exponent fit $L = E + A N^{-\alpha}$ ($E = 1.745$, $\alpha = 0.395$) a constant $m$ is a constant shift in $\log N$.

Then the controls, which changed the story:

<figure><img src="/media/latent-class-priors/post-controls.webp" alt="Left: change in test loss versus plain for random classes, class codes, the exact word table and exact table plus classes. Right: FineWeb loss change by bigram training count for a hashed bigram table with and without a class-bigram table." width="1600" height="591" loading="lazy" decoding="async" /><figcaption>Left: paired-seed change in test loss on TinyStories BPE (16M words, 3–6 seeds, error bars = s.e.m.). Right: FineWeb, change in validation loss by training count of the input bigram, one seed. <a href="https://github.com/fekoester/latent-class-priors-lm/tree/main/data">Data ↗</a></figcaption></figure>

| arm (16M words) | Δ d = 64 | Δ d = 128 |
|---|---|---|
| class code, full-corpus classes | −0.077 | −0.058 |
| class code, train-split classes | −0.091 | −0.054 |
| random classes, same K and sizes | −0.044 | +0.004 |
| learned rank-2 table, parameter-matched | −0.032 | −0.023 |
| exact prefix-word table (4,097 rows) | −0.228 | −0.138 |
| exact table + class code | −0.251 | −0.150 |

Δ is test nats per word against the plain model, paired by seed. Four readings:

- **The gain is semantic.** Random classes with identical sizes give nothing at d = 128. Six paired seeds put real-minus-random at −0.050 nats/word. At d = 64 random classes still recover half the gain, because a 64-bucket random partition acts as a coarse hash of word identity; that part disappears by d = 128.
- **Identity is the bigger effect.** An exact table with one row per prefix word gives two to three times the class-code gain. This is the detokenisation and n-gram-embedding effect that Over-Encoding (Huang et al., 2025), Engram, MoWE and the hashed bigram embedding of the modded-nanogpt speedrun already exploit. The class code recovers 34–42 % of it with 1.6 % of the rows.
- **Classes still add on top of identity**, by about 0.016 nats/word in 16 of 18 seed pairs. That is Goodman's class-interpolation residual inside one neural model.
- **Shrinkage works as predicted.** With equal weight decay on the word table, decaying toward the class vector instead of toward zero wins in 8 of 8 cells, more so the stronger the decay.

One apparent finding did not survive. Early runs showed the 64-row class code beating the 4,097-row exact table at 1M training words, a neat "crossover". With classes built from the training split only, and with the exact table regularised (weight decay or row dropout chosen on validation), the exact table wins at every data size and width. The crossover was an artefact of an unregularised baseline plus classes that had seen outside data.

### 4. FineWeb with GPT-2 tokens

TinyStories turned out to be the wrong place to look for a variance-dominated regime. Counting how often each bigram had been seen, at 100M tokens only 2.1 % of TinyStories positions fall in bigrams seen fewer than 10 times, against 19.3 % on FineWeb; for trigrams it is 11.9 % against 61.8 %. The rare-bigram share decays as $D^{-0.49}$ on TinyStories but only as $D^{-0.26}$ on web text. The 50k-row unigram table itself is not in the variance regime on either corpus beyond about 10M tokens; the sparse objects are the n-gram tables.

So the final test put the prior where empirical Bayes should help most: a hashed token-bigram table (251,520 rows, the modded-nanogpt size) on a 6-layer, d = 384 GPT, with an optional class-bigram table $B[c(\text{prev}), c(\text{cur})]$ over K = 256 token classes that the hash table could lean on:

| arm (100M tokens, seed 0) | val nats/token | Δ vs plain |
|---|---|---|
| plain | 4.5176 | |
| hashed bigram | 4.5157 | −0.002 |
| hashed bigram, strong decay | 4.5000 | −0.018 |
| hashed + class bigram | 4.5617 | +0.044 |
| hashed + class bigram, strong decay | 4.5322 | +0.015 |
| token-class code | 4.5271 | +0.009 |

The class-bigram table hurt, and the damage is concentrated on unseen bigrams (+0.25) and rare target tokens, exactly the positions it was meant to help. It was ahead early in training and behind by step 1,500, which looks like a shortcut feature rather than overfitting (train loss was higher too). A scale check on the token-class run found class rows at about half the norm of token rows (0.47 vs 1.04), so a simple scale mismatch is unlikely, although the bigram table itself was not saved. The planned controls (random-class bigram, a hash table with the same parameter count) were not run; this is one seed.

## What carries over

1. **Always run the random-membership control.** At d = 64, half of the apparent class gain came from random classes acting as a hash.
2. **Regularise the baseline before claiming a crossover.** An unregularised table plus classes built with outside data produced a clean-looking result that vanished under fair conditions.
3. **The shrinkage target matters more than the strength.** Pulling a table toward class vectors helps, but only once the class-level statistic is far better estimated than the item-level one. On TinyStories the class-bigram prior hurt at 1M words (about 330 counts per row) and helped at 16M (6 of 6 seed pairs, −0.04 to −0.07).
4. **The corpus decides the regime.** TinyStories bigrams leave the variance regime by about 10M tokens; FineWeb bigrams are still deep in it at 100M.
5. **Tables are free in FLOPs but not in optimisation.** All arms ran at the same ~54k tokens/s, yet a coarse, easy feature can still steer training the wrong way.

## Limitations

The positive results come from 2–6-layer models of at most 6.6M parameters (TinyStories) and from untuned hyperparameters with 3–6 seeds. Four layers already shrink the class gains by about a third, and the semantic part at four layers (−0.015) is not significant. The FineWeb run is a single seed at 100M tokens, with its key controls missing. Effective-parameter multipliers measured on small models are known not to transfer reliably across scale.

## Reproduce it

Everything is in the repository: code, result tables, two literature reviews, and every run as CSV (`data/tinystories_bpe_runs.csv`, 438 runs; `data/fineweb_runs.csv`).

```bash
git clone https://github.com/fekoester/latent-class-priors-lm
cd latent-class-priors-lm/experiments/tinystories
python bpe_prep.py <ts_prep.npz> <out.npz> 512
python bpe_train.py intrain 128 0 16 runs/          # arm, width, seed, million words, outdir
python bpe_train.py inrand 128 0 16 runs/           # the random-class control
```

FineWeb arms run with `experiments/fineweb/fw_train.py <arm> <d> <layers> <seed> <tokens> <outdir>` after `fw_prep.py` builds the token classes. The [README](https://github.com/fekoester/latent-class-priors-lm) has the full chronology, and `reports/` places each result against the literature.
