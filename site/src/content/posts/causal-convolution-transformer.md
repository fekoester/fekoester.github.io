---
updated: '2026-12-14'
description: 'Causal Convolution Transformer: a GPT block with a causal Conv1d residual branch for local context. Architecture, parameter cost, prior work and ablation.'
---

## Why give attention a local path

Self-attention is a content-addressed lookup over the whole context. Much of what a small language model has to learn first, though, is local: which characters follow which, how a word continues, what the previous token was. Transformers learn this anyway, but they spend attention heads on it. Olsson et al. (2022) found that one of the first circuits a transformer builds is a *previous-token head*, whose only job is to copy token $t-1$ into position $t$ so that a later *induction head* can match patterns. That is a fixed, content-independent shift: exactly what a short convolution computes for free.

This idea keeps returning in architecture papers:

- **Conformer** (Gulati et al., 2020) put a depthwise convolution module next to self-attention for speech.
- **Primer** (So et al., 2021) found by architecture search that a width-3 depthwise convolution after the Q, K and V projections speeds up language-model training substantially.
- **H3** (Fu et al., 2023) and **Hyena** (Poli et al., 2023) use short "shift" convolutions as the local half of their sequence mixers, and Mamba (Gu and Dao, 2023) puts a width-4 causal convolution in front of its selective state space.
- **RWKV**'s token shift mixes each token with its predecessor, and Allen-Zhu's *Canon layers* (2025) add a short causal mixing step at several places in a block and report gains across architectures.

CCT is a compact, readable testbed for the simplest version of that idea: a causal convolution on the residual stream, added before attention in every block.

## The block

<figure><img src="/media/causal-convolution-transformer/post-block.webp" alt="Diagram of a CCT block: a causal convolution branch added to the residual stream, followed by parallel attention and MLP; right, the growth of the convolution-only receptive field over layers." width="1600" height="615" loading="lazy" decoding="async" /><figcaption>Left: one CCT block. Right: the tokens position t can see through the convolution branches alone grow by L per layer; attention still sees the full causal context. <a href="https://github.com/fekoester/Causal-Convolution-Transformer-CCT/blob/main/cct/model.py">Code ↗</a></figcaption></figure>

Each block updates the residual stream $x \in \mathbb{R}^{T\times d}$ in two steps:

$$
x \leftarrow x + s\sum_{k=1}^{K}\phi_k\!\Big(\mathrm{LN}\big(\mathrm{Conv}^{\text{causal}}_k(x)\big)\Big),
\qquad
x \leftarrow x + \mathrm{Attn}\big(\mathrm{LN}_1 x\big) + \mathrm{MLP}\big(\mathrm{LN}_2 x\big).
$$

$\mathrm{Conv}^{\text{causal}}_k$ is a `Conv1d` with kernel size $L+1$ whose input is padded on the left only, so the output at position $t$ is

$$
\big(\mathrm{Conv}\,x\big)_t = \sum_{j=0}^{L} W_j\, x_{t-L+j}, \qquad W_j \in \mathbb{R}^{d\times d},
$$

a function of $x_{t-L},\dots,x_t$ only; a unit test checks causality. $\phi_k$ is a GELU for all but the last path and $s = 1/K$. Attention and MLP run in parallel on the same input, as in GPT-J. Embeddings are tied with the output layer, and positions are learned absolute embeddings.

Three details matter in practice:

- **The convolution is dense, not depthwise.** Each tap $W_j$ is a full $d\times d$ matrix, so one convolution costs $(L+1)d^2$ parameters. With the default window $L = 2$ that is $3d^2$ per block, next to roughly $4d^2$ for attention and $8d^2$ for a 4× MLP: about 25 % more non-embedding parameters per block. Primer's depthwise version costs $3d$ instead.
- **The branch is normalised before it is added.** A LayerNorm on the convolution output means each block adds a unit-variance vector to the stream from the first step. The `--conv-scale-init 0` option replaces this with a learnable scalar gate that starts at zero (ReZero; Bachlechner et al., 2020), so the network begins as a plain transformer and grows the local path only if it helps.
- **The oldest tap starts at zero.** At initialisation $W_0 = 0$, so the convolution initially mixes only the current and the most recent tokens; the tap then trains normally.

Stacking blocks widens the purely local view linearly: through the convolution branches alone, position $t$ sees $n_\text{layer}\cdot L + 1$ tokens, nine tokens for four layers at $L = 2$. Attention is unchanged and still covers the whole context.

## What the ablation measures

The repository answers "does the convolution help?" with a like-for-like ablation rather than a single impressive curve. `scripts/benchmark.py` trains the same 6-layer, 192-wide model with 6 heads on Tiny Shakespeare at character level (context 256, batch 32, learning rate $10^{-3}$ with warm-up and cosine decay) in five variants:

| variant | flags | conv parameters per block |
|---|---|---|
| plain transformer | `--dyn-layers 0` | 0 |
| CCT, as in v0.1 | defaults ($L = 2$, $K = 1$) | $3d^2$ |
| CCT, ReZero-gated branch | `--conv-scale-init 0` | $3d^2 + 1$ |
| CCT, two stacked convolutions | `--dyn-layers 2 --conv-mode stacked` | $6d^2$ |
| CCT, window 8 | `--dyn-window 8` | $9d^2$ |

All variants get the same number of steps and report the best validation bits per character, optionally over several seeds. The script is resumable, so it can run on a laptop CPU in pieces.

The table makes the main confound explicit: the variants differ in parameter count, not just in architecture. At $d = 192$ the default branch adds about 0.66M parameters to roughly 2.7M in the six plain blocks. A gain from CCT at equal steps could therefore be a gain from size. A fair reading compares CCT against a plain model widened to the same parameter count, or plots both on a loss-versus-parameters curve. A depthwise variant, as in Primer, would separate "local mixing helps" from "more matrices help" at negligible parameter cost.

There is also a concrete mechanism the ablation can probe. An induction head needs two ingredients: a previous-token head that writes $x_{t-1}$ into position $t$, and a later head that matches on it (Olsson et al., 2022). In a plain transformer that takes two attention layers. With the convolution branch, position $t$ already carries a linear map of $x_{t-1}$ and $x_{t-2}$ before the first attention layer, so in principle a single layer could implement the copy. If the mechanism holds, the benefit should be largest in shallow models and early in training, and it should shrink with depth. A benchmark over `--n-layer` would test that prediction. The script reports best validation bits per character, $\text{bpc} = \mathcal{L}/\ln 2$ for a cross-entropy $\mathcal{L}$ in nats, so differences between variants can be read directly as compression.

## Results so far

The only full-scale result in the repository is an early GPT-2-scale CCT on OpenWebText that reached a validation loss of about 2.9 after five epochs (the curve is shown in the figures below). Its exact configuration was not recorded, and there is no matching plain-transformer run, so it says nothing about whether the convolution helps. The ablation results are not published in the repository yet; run the benchmark to get them on your own hardware. I would rather leave this section short than report a number without its baseline.

## Engineering notes

Version 0.2 is mostly about making experiments trustworthy:

- **Exact resume.** Resuming restores the model, optimiser, learning-rate schedule, random-number state and the position inside the epoch, and a test checks that a resumed run produces bit-identical weights to an uninterrupted one. Earlier, a resume silently restarted the schedule.
- **Config inside the checkpoint.** `validate`, `sample` and `--resume` rebuild exactly the trained model; a stale sidecar file can no longer change the architecture.
- **Weight decay** no longer applies to biases, LayerNorm gains or scalar gates.
- **OpenWebText** is streamed from the Parquet copy on the Hugging Face Hub, tokenised with GPT-2 BPE via `tiktoken`, separated by end-of-text tokens and written to a memory-mapped `.bin` file (about 18 GB for about 9B tokens).
- Mixed precision (bf16 autocast, or fp16 with loss scaling) and optional `torch.compile`.

## Reproduce it

```bash
git clone https://github.com/fekoester/Causal-Convolution-Transformer-CCT
cd Causal-Convolution-Transformer-CCT
python3 -m venv .venv && source .venv/bin/activate
pip install torch --index-url https://download.pytorch.org/whl/cpu   # or a CUDA build
pip install -r requirements.txt

# the ablation: plain transformer vs four CCT variants, three seeds
python -m scripts.benchmark --max-steps 5000 --seeds 0 1 2

# a small character-level model, then sample from it
python -m scripts.train --dataset tiny --data-dir data/tiny --tag tiny_demo \
    --epochs 2 --seq-length 256 --n-embd 128 --n-layer 4 --n-head 4 \
    --batch-size 16 --lr 3e-4 --use-scheduler --grad-clip 1.0 --eval-every 500
python -m scripts.sample --ckpt checkpoints/tiny_demo/best.pt --data-dir data/tiny \
    --prompt "To be, or not to be," --temperature 0.8 --top-k 50 --max-new-tokens 200
```

The tests (`pytest`, a few seconds on tiny models) cover causality of both the convolution and attention, the neutral start of the ReZero branch, the learning-rate schedule and exact mid-epoch resume. Code and issues: [github.com/fekoester/Causal-Convolution-Transformer-CCT](https://github.com/fekoester/Causal-Convolution-Transformer-CCT).
