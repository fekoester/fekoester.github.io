---
updated: '2026-12-14'
description: 'FitzHugh–Nagumo neuron networks learn MNIST by BPTT and by three-factor plasticity without backprop: model, learning rules, benchmark and what the dynamics really do.'
---

## Excitable neurons as a learning substrate

The FitzHugh–Nagumo (FHN) model (FitzHugh, 1961; Nagumo et al., 1962) is the simplest caricature of an excitable neuron: a fast voltage-like variable $v$ with a cubic nonlinearity and a slow recovery variable $w$. Depending on its drive it rests, fires a single pulse, or oscillates. It is the standard two-dimensional reduction of Hodgkin–Huxley and a workhorse of nonlinear dynamics.

Two questions motivated this project. Can a network built from such units be trained to do something useful, here classifying MNIST and Fashion-MNIST digits? And how far do learning rules that a brain could plausibly implement, with only local signals plus one global "third factor", get compared with backpropagation through time on the same network? The answers turned out to be "yes", "surprisingly far", and "but the dynamics are not doing what you might expect".

## The network

An image $x$ is flattened and projected once into a constant drive $u = W_\text{in} x$. A dense recurrent network of $N = 512$ FHN units is then integrated with explicit Euler for $T = 16$ steps of size $dt = 0.1$:

$$
\dot v_i = v_i - \tfrac13 v_i^3 - w_i + u_i + \sum_j W^\text{rec}_{ij} v_j,
\qquad
\tau\,\dot w_i = v_i + a - b\,w_i ,
$$

with $a = 0.7$, $b = 0.8$, $\tau = 12.5$, both variables softly bounded by $5\tanh(\cdot/5)$, and an orthogonal $W^\text{rec}$ scaled by $g/\sqrt N$. A linear readout of the time-averaged voltage $\bar v = \tfrac1T\sum_t v_t$ gives the class logits.

Backpropagation through time (BPTT) treats this as an unrolled 16-step recurrent network and differentiates through the Euler steps, optionally training $W_\text{in}$, $W^\text{rec}$ and the readout.

## Learning without backprop: three-factor rules

Three-factor learning rules (Frémaux and Gerstner, 2016) split a weight change into a local part and a global part. During a trial, each synapse accumulates an *eligibility trace* from pre- and postsynaptic activity, an STDP-like memory of "these two neurons were active in this order". At the end of the trial a third signal, a neuromodulator in biology, decides whether that trace becomes a weight change. Here the spike proxy is a smooth sigmoid $s = \sigma\big((v-\theta)/\kappa\big)$, and the traces are

$$
E^\text{rec}_{ij} \leftarrow \alpha_e E^\text{rec}_{ij} + A_+\, s_i\, x^\text{pre}_j - A_-\, y^\text{post}_i\, s_j,
\qquad
\Delta W_{ij} = \eta\, l_i\, E_{ij},
$$

where $x^\text{pre}$ and $y^\text{post}$ are low-pass filters of $s$. Two choices of the third factor $l_i$ are implemented:

- **Teacher mode.** The output error $\mathrm{onehot}(y) - p$ is sent back to the hidden neurons through a *fixed random* matrix $B_\text{fb}$. This is feedback alignment (Lillicrap et al., 2016) in an eligibility-trace form close to e-prop (Bellec et al., 2020); the readout itself learns with the delta rule, which is the exact cross-entropy gradient.
- **Reward mode.** The only signal is the reward-prediction error $M = r - \bar r$ after the network commits to an answer, a dopamine-like scalar. By default it is combined with the same random feedback of the chosen action; the readout learns by REINFORCE (Williams, 1992), the exact policy gradient.

Because the third factor arrives once per trial, the final eligibility is a discounted sum over steps, $E_T = \sum_t \alpha_e^{T-1-t}(\cdots)_t$. That lets the update be computed with a few batched matrix products instead of updating an $N\times N$ trace at every step, and since the image drive is constant, the input eligibility is even rank one. With batch size one the batched update matches the original per-sample rule to float precision, which a test checks. In version 0.2 this made plasticity about 15× faster, 47 s per epoch on two CPU cores.

## Results

All methods use the same protocol: 5,000 training images held out for validation, the best epoch chosen on them, and the test set evaluated once; five epochs for backprop and three for plasticity, one seed, two CPU cores.

<figure><img src="/media/fhn-mnist/post-benchmark.webp" alt="Bar chart of test accuracy on MNIST and Fashion-MNIST for nine methods, and validation accuracy per epoch for six of them." width="1600" height="616" loading="lazy" decoding="async" /><figcaption>Left: test accuracy for every method (MNIST solid, Fashion-MNIST faded). Right: MNIST validation accuracy per epoch; plasticity runs train for three epochs. <a href="https://github.com/fekoester/FHN_MNIST/tree/main/results/benchmark">Data ↗</a></figcaption></figure>

| method | trainable params | MNIST | Fashion-MNIST |
|---|---|---|---|
| logistic regression on pixels | 7.9k | 92.18 % | 83.68 % |
| MLP 784-512-10 (backprop) | 407k | 97.75 % | 87.45 % |
| FHN, random network, readout only | 5.1k | 92.32 % | 84.26 % |
| FHN, BPTT, $W^\text{rec}$ frozen | 407k | 97.06 % | 85.65 % |
| FHN, BPTT, all weights | 669k | 96.24 % | 86.02 % |
| FHN, teacher plasticity, readout only | 5.1k | 90.96 % | 81.83 % |
| FHN, teacher plasticity, three-factor | 669k | 95.03 % | 83.59 % |
| FHN, reward plasticity, readout only | 5.1k | 87.36 % | 77.24 % |
| FHN, reward plasticity, three-factor | 669k | 89.72 % | 77.40 % |

What the table says:

- **Local learning in the hidden layers is real.** With teacher plasticity, letting the input and recurrent weights learn adds about four points on MNIST over training the readout alone, and lands within one to two points of BPTT on the same network, with no gradient ever propagated backwards through time.
- **One scalar reward per image is a weak teacher.** Reward-modulated plasticity in the hidden layers still adds 2.4 points on MNIST but nothing on Fashion-MNIST.
- **Frozen recurrence is as good as trained recurrence here.** BPTT with $W^\text{rec}$ frozen beats training everything on MNIST and nearly ties on Fashion-MNIST.
- **The plain MLP is the best model on this budget.** A random FHN network with only a readout is no better than logistic regression on the pixels.

## What the dynamics actually do

The last two points have a dynamical explanation. With the defaults the simulated time is $T\,dt = 1.6$, much shorter than the recovery time constant $\tau = 12.5$, so $w$ barely moves during a trial and no neuron completes a spike. Instead, each neuron relaxes onto one of the two stable outer branches of the cubic $v$-nullcline, near $v \approx \pm 3$ with the recurrent input, and stays there. The network is effectively a recurrent *bistable relaxation network*: the input decides which neurons flip up and which flip down, and the readout reads that binary pattern.

Running a trained model 25 times longer than it was trained for ($T = 400$) confirms this: fewer than 4 % of neurons oscillate, and accuracy drops from 94 % to 79 %. The excitable, spiking regime of the FHN model is simply not used at these settings. That regime, with longer $T\,dt$, smaller $\tau$, or $a$ near the Hopf point where the rest state destabilises, is where the dynamics could start to contribute computation of their own, and it is the obvious next experiment. `scripts/animate_dynamics.py --T ...` makes it easy to watch.

## Limitations

Every number comes from short CPU runs with a single seed, so differences under about half a point should not be over-read. The network operates in a non-spiking regime, so these results say little about learning with genuinely excitable dynamics. MNIST and Fashion-MNIST are easy enough that the dynamical system is not needed at all.

### Bugs that mattered

Version 0.2 fixed three errors that changed results, which is a useful reminder of how fragile biologically motivated learning code is:

- The plasticity readout predicted from $v$ but learned from $\sigma(v)$, so its update was neither the cross-entropy gradient nor the policy gradient.
- In reward mode, the learning rates were orders of magnitude too large for the eligibility scale (the input eligibility grows like $\sum_t c_t \approx 70$ times the image), so hidden updates wiped out the features. Fixing this took test accuracy from 24 % to 89.7 %.
- With label injection enabled, the label leaked into the input of the reported prediction. Prediction and error now come from a separate free pass.

## Reproduce it

```bash
git clone https://github.com/fekoester/FHN_MNIST
cd FHN_MNIST
pip install -e ".[video]"

python scripts/fhn_mnist_train.py --epochs 10 --out_dir runs/bp                 # BPTT
python scripts/fhn_mnist_bioplasticity.py --mode teacher --epochs 3 --out_dir runs/teacher
python scripts/fhn_mnist_bioplasticity.py --mode reinforce --epochs 3
python scripts/animate_dynamics.py --checkpoint runs/bp/best.pt --out dynamics.gif --T 64
python scripts/benchmark.py --datasets mnist fashion                              # the full table
```

Code, tests and the benchmark data: [github.com/fekoester/FHN_MNIST](https://github.com/fekoester/FHN_MNIST).
