---
updated: '2026-12-14'
description: 'Continuous Thought Machines (Sakana AI) reimplemented for CIFAR-10/100: neuron-level models, synchronisation, tick losses, adaptive halting and an honest CNN baseline.'
---

## Thinking in ticks

A standard image classifier computes one forward pass and outputs one answer. A Continuous Thought Machine (CTM; Darlow et al., Sakana AI, 2025) instead runs an internal recurrence for several *ticks*, decoupled from the input, and produces a prediction at every tick. Two ideas make it different from an ordinary recurrent network. Each neuron has its own small model of its recent history, so neurons have individual temporal dynamics; and the representation that drives attention and output is not the neuron state itself but the *synchronisation* between pairs of neurons over time.

That design invites questions an image benchmark can test cheaply. Does accuracy improve with more ticks? Can the model stop early on easy images? Which training objective makes the tick dimension useful rather than decorative? This repository rebuilds the CTM for CIFAR-10 and CIFAR-100 to answer those questions, adds a few design options, and compares against a plain CNN with the same backbone.

## The model, tick by tick

A convolutional backbone turns the image into a feature map once; its spatial positions become attention keys $K$ and values $V$. The internal state is $z_t \in \mathbb{R}^D$, and each neuron keeps a first-in-first-out history of its last $M$ pre-activations, $A_t \in \mathbb{R}^{D\times M}$. One tick does the following:

1. **Read.** A query is formed from the *action* synchronisation $S^\text{act}_t$, attention reads the image, $o_t = \mathrm{Attn}(W_q W_\text{in} S^\text{act}_t,\, K, V)$.
2. **Synapses.** A shared U-Net-style MLP mixes state and read-out into new pre-activations, $a_t = \mathrm{Syn}([z_t, o_t])$, which are pushed into the history $A$.
3. **Neuron-level models.** Every neuron $d$ applies its own private MLP $g_d$ to its own history: $\Delta z_{t,d} = g_d(A_{t,d})$.
4. **State update.** Either overwrite, $z_{t+1} = \Delta z_t$ (the paper), or the residual variant added here, $z_{t+1} = z_t + \eta\,\Delta z_t$.
5. **Output.** Logits come from the *output* synchronisation, $\ell_t = W_\text{out} S^\text{out}_{t}$.

Synchronisation is a decayed running inner product over sampled neuron pairs $(i,j)$ with a learned decay rate $r_{ij} \ge 0$:

$$
\alpha^{ij}_t = e^{-r_{ij}}\,\alpha^{ij}_{t-1} + z^i_t z^j_t,
\qquad
\beta^{ij}_t = e^{-r_{ij}}\,\beta^{ij}_{t-1} + 1,
\qquad
S^{ij}_t = \frac{\alpha^{ij}_t}{\sqrt{\beta^{ij}_t}} .
$$

With $r \to 0$ this is an unweighted correlation over all ticks so far; large $r$ makes it a snapshot of the current tick. The model learns per pair how long its memory should be.

### The tick-0 fix

Up to version 0.1 this implementation computed the output synchronisation, and with it the logits of tick $t$, from the state *before* tick $t$ updated it. Two consequences followed. The tick-0 logits were identical for every image, because nothing image-dependent had entered the state yet, so the first tick was at chance by construction. And every later tick lagged one step behind its own attention read. The CTM paper reads the logits from the updated state; version 0.2 does the same by default (`--sync_after_update 1`), while `--sync_after_update 0` reproduces the old model bit for bit, which a test checks against the original code.

## Objectives and evaluation rules

A model that predicts at every tick needs a rule for which prediction to train and which one to report. With certainty defined as one minus the normalised entropy, $c_t = 1 - H(p_t)/\log C$, the repository implements four training objectives:

| objective | loss |
|---|---|
| `minmax` (as in the CTM paper) | $\tfrac12\big(\min_t \mathrm{CE}_t + \mathrm{CE}_{t^\star}\big)$, $t^\star = \arg\max_t c_t$ |
| `monotone` | $\mathrm{CE}_T + \lambda\,\overline{\mathrm{ReLU}(\mathrm{CE}_{t+1} - \mathrm{CE}_t + m)}$ |
| `allticks` | mean CE over ticks + the same monotonicity penalty |
| `stochastic` | sample a stop tick $N$ and train only $\mathrm{CE}_N$ |

and four evaluation rules: the final tick, the most certain tick, the tick that is best on a held-out validation split, and the mean of the logits over ticks. Version 0.2 also separates 5,000 training images as a validation split for choosing the epoch and the evaluation tick, evaluates on the test set once, and reports an adaptive-compute curve in which each image halts as soon as its certainty passes a threshold.

## What the runs show

The full-size runs in the repository (CIFAR-10, trained with 25 ticks, evaluated up to 50) compare `minmax`, `monotone` and `stochastic`, each with and without the residual update. Stochastic tick training reaches the best and flattest per-tick accuracy, in the low 80 % range. Monotone training peaks at a middle tick and then degrades, collapsing without the residual update and decaying more slowly with it. Minmax is less stable, and its residual variant is worse. Those runs predate the tick-0 fix and validated on the test set, so they are best read as a comparison between objectives, not as final numbers.

To check the fix, three short runs ran on two CPU cores: the old ordering, the fixed ordering, and the CNN baseline (CIFAR-10, six epochs of 150 steps, a 279k-parameter CTM with $D = 128$, $M = 8$, trained with five ticks and evaluated at ten; epochs chosen on validation, numbers on the test set). The page's figures show the per-tick curves; here are the evaluation rules side by side:

<figure><img src="/media/ctm-cifar/post-eval-rules.webp" alt="Test accuracy and cross-entropy for four evaluation rules, legacy versus fixed tick ordering, with the CNN baseline as a dashed line." width="1600" height="589" loading="lazy" decoding="async" /><figcaption>Short CPU check of the tick-0 fix (CIFAR-10, one seed): test accuracy and cross-entropy under each evaluation rule, with the 150k-parameter CNN baseline (same backbone) as a dashed line. <a href="https://github.com/fekoester/ctm-cifar-bench/tree/main/results/cpu_tick0_check">Data ↗</a></figcaption></figure>

| model | tick 1 | best fixed tick | most certain tick | final tick (10) | halting at certainty 0.5 |
|---|---|---|---|---|---|
| legacy order | 10.0 % (chance) | 45.3 % (tick 4) | 55.0 % | 30.0 % | 45.3 % at 4.3 ticks |
| fixed order | 35.2 % | 48.7 % (tick 3) | 52.8 % | 21.0 % | 50.3 % at 3.5 ticks |
| CNN baseline (150k params) | 61.7 % | – | – | – | – |

Three readings:

- **The fix does what it should.** Tick 1 goes from chance to 35 %, every fixed tick count up to three is better, and certainty-based halting gets its best accuracy with fewer ticks on average.
- **Extrapolating in ticks fails at this scale.** Both models were trained with five ticks and lose 20–30 points by tick ten; the final-tick and mean-of-logits rules suffer most. Evaluating at twice the training horizon does not give "more thinking for free" here.
- **The CNN wins on this budget**, with about half the parameters and twice the throughput. These are tiny, short runs on one seed, and the 2-point gap between the certainty rules is within run-to-run noise. But it is the comparison a CTM result on CIFAR has to beat, and the repository now makes it one flag away (`--model_type cnn`).

## Design options worth testing

Beyond the paper's model, the code exposes several switches that change what the tick dimension can do:

- `--z_residual 1`: the residual state update $z \leftarrow z + \eta\,\Delta z$, which slowed the late-tick decay of the monotone objective.
- `--additive_logits`: cumulative refinement, $\ell_t = \sum_{k\le t}\Delta\ell_k$, so each tick corrects the previous answer instead of replacing it.
- `--state_feat 1`: state-dependent image features per tick through a low-rank hypernetwork that modulates the feature map, instead of fixed keys and values.
- `--stoch_truncate_compute`: in stochastic training, run only $N$ ticks, which saves compute in proportion.

## Limitations

The full-size results predate the tick-0 fix and used the test set for validation; the post-fix evidence is a single short CPU run per model. No run here reaches the accuracy of a well-tuned ResNet on CIFAR-10, and the ticks have not yet been shown to beat a feed-forward network of equal cost. The value of the repository today is an honest harness for that comparison: validation split, four evaluation rules, an adaptive-compute curve and a matched CNN baseline.

## Reproduce it

```bash
git clone https://github.com/fekoester/ctm-cifar-bench
cd ctm-cifar-bench
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"

# a CTM with the paper's objective, residual update on
python scripts/train_ctm_cifar.py --device cuda --dataset cifar10 --epochs 50 \
    --batch_size 256 --loss_type minmax --eval_rule certainty --z_residual 1 --amp

# the matched CNN baseline
python scripts/train_ctm_cifar.py --model_type cnn --eval_rule final --epochs 50

# re-evaluate a checkpoint with more ticks
python scripts/evaluate_checkpoint.py runs/<run>/best.pt --T_eval 50
```

The CPU check above is `results/cpu_tick0_check/run.sh`. If you publish results with this code, cite the original CTM paper, [arXiv:2505.05522](https://arxiv.org/abs/2505.05522). Code: [github.com/fekoester/ctm-cifar-bench](https://github.com/fekoester/ctm-cifar-bench).
