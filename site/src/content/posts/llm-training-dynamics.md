---
updated: '2026-12-15'
description: 'Training a transformer written as classical mechanics, and its claims tested on a language with exactly known probabilities: the exposure law, why reweighting data cannot win, Muon, momentum, and where the naive picture fails.'
---

## The question

What actually makes a language model learn faster at a fixed budget of compute and data? There is a lot of folklore: upsample rare data, tune the learning rate, use a better optimizer, add momentum. A physicist's instinct is to write the whole process down as one dynamical system and ask which knobs can change *what* is learned and which only change *how fast*.

That system exists. The forward pass, backpropagation and the weight update all follow from one action, with network depth as one time and training as a second, much slower one. The picture makes concrete predictions: a per-pattern exposure law, a no-go theorem for data reweighting, a single universal learning path that most hyperparameters only move along, and momentum as inertia. This page tests each of them on a small GPT trained on a synthetic language whose next-token probabilities are known exactly, so that every loss below is the exact excess over the best possible model, per token type, with no estimate of an unknown entropy in the way. Some predictions hold cleanly, two fail, and one fails in an instructive way.

**The short version.**

- A token type's loss depends on how often that type has been seen, not on training time: 0.108 nats less per e-fold of exposures.
- Therefore no reweighting of the data beats the natural distribution, and none did.
- A loss weight is mostly not "more exposures": the network turns 90–95 % of it into a shifted output prior. Rare tokens gain about ten times less than the naive law predicts; starving frequent tokens costs in full.
- Learning rate, β₂, width, depth and the optimizer change the speed along one learning path, not the path. Muon is about 1.5× faster in data late in training.
- Momentum is inertia: 5–10 steps of it track gradient flow best.

## Background

Backpropagation as a Lagrangian, adjoint system is old: LeCun (1988) derived it from exactly this constrained action, and the adjoint method behind Neural ODEs (Chen et al., 2018) is its continuous-depth form. Momentum as a damped particle goes back to Polyak's heavy ball (1964). None of that is claimed as new here; it sets up notation.

The data side is more recent. Language models are known to learn facts roughly in proportion to how often they saw them (Kandpal et al., 2023), and changing the data mixture can speed up pretraining when the mixture is chosen well (DoReMi, Xie et al., 2023). For classification with long-tailed labels, Menon et al. (2021) showed that much of what loss reweighting does is equivalent to shifting the logits by $\log$ of the label prior: logit adjustment. That observation turns out to be the key to the reweighting results below. Muon (Jordan et al., 2024) orthogonalises the momentum of each hidden weight matrix with a Newton–Schulz iteration and trains small transformers faster than AdamW.

## The test bed

The language has $V = 1024$ token types with Zipf frequencies $p_v \propto v^{-1}$. Each next token is drawn from a mixture: with probability 0.2, if the current token occurred earlier in the sequence, the token that followed it last time (an induction rule that needs attention); otherwise, with probability 0.6, one of four fixed successors of the current token, else a fresh Zipf draw. The generator records $-\log p_{\text{true}}$ for every position. The entropy rate is 3.247 nats per token, and a model's excess loss $\ell = H(p_{\text{true}}, q) - H(p_{\text{true}})$ is exact.

<figure><img src="/media/llm-training-dynamics/language.webp" alt="Top left: diagram of the generative rule; the current token leads to copy with probability 0.2 if it occurred before, to one of four fixed successors with probability 0.48, or to a fresh Zipf draw with probability 0.32. Top right: unigram frequency against rank on log-log axes, a straight Zipf line coloured by eight frequency buckets. Bottom: a sample sequence of 30 token ids coloured by the rule that produced each, with arcs from copied tokens to their sources." width="1582" height="933" loading="lazy" decoding="async" /><figcaption>The test language. Colours in the top right mark the eight frequency buckets used in every later figure. <a href="https://github.com/fekoester/llm-training-physics#the-setup">Source ↗</a></figcaption></figure>

The model is a pre-LayerNorm GPT with width 128, two layers, four heads and context 64: 0.66 M parameters, with width 64 and 192 and four layers as variants. Every run trains for 8000 steps of $32 \times 64$ tokens (16.4 M tokens) with 100 warm-up steps and then a constant learning rate, and logs the exact per-type excess loss on 131 k held-out tokens together with the exact number of times each type has been seen. A full run takes 10–15 minutes on two CPU threads.

## One action for computing and learning

<figure><img src="/media/llm-training-dynamics/two-times.webp" alt="Left: a chain of activations x0 to xL through residual blocks to the loss, and below it the costates lambda flowing backwards from the loss, with the action S and its two stationarity conditions. Right: contour lines of a curved valley with four trajectories to the minimum: gradient flow, a heavy ball without inertia that zig-zags, one with 5 steps of inertia that follows the flow, and one with 33 steps of inertia that overshoots and swings." width="1582" height="772" loading="lazy" decoding="async" /><figcaption>The two times. Left: forward pass and backpropagation as one stationary action in depth. Right: training as a damped particle; the toy valley is only an illustration of the comparison made on the real network further down. <a href="https://github.com/fekoester/llm-training-physics#1-one-action-for-computing-and-learning">Source ↗</a></figcaption></figure>

Write the residual stream as $x_{l+1} = x_l + f_l(x_l, \theta_l)$ and enforce it with a multiplier $\lambda$:

$$
\mathcal S[x,\lambda,\theta] = \Big\langle \ell(x_L) + \sum_l \lambda_{l+1}\cdot\big(x_{l+1} - x_l - f_l(x_l,\theta_l)\big)\Big\rangle_{\text{data}} .
$$

Stationarity in $\lambda$ is the forward pass. Stationarity in $x$ is the costate recursion $\lambda_l = \lambda_{l+1} + (\partial f_l/\partial x_l)^{\top}\lambda_{l+1}$ with $\lambda_L = -\partial\ell/\partial x_L$, which is backpropagation, and on shell $\partial\mathcal S/\partial\theta_l = \partial\ell/\partial\theta_l$. Integrating the costate recursion by hand reproduces PyTorch's gradients to $7.6\times10^{-16}$ (two layers) and $1.2\times10^{-15}$ (eight layers) in double precision.

Training adds a second time $t$ with a kinetic term for the weights only:

$$
\mathcal A = \int dt\; e^{\gamma t}\Big(\tfrac m2\lVert\dot\theta\rVert^2 - \mathcal S\Big) \;\Longrightarrow\; m\ddot\theta + m\gamma\,\dot\theta = -\nabla_\theta\mathcal S .
$$

Discretised with step $\Delta t$ this is exactly heavy-ball SGD, $\theta_{n+1} = \theta_n + \beta(\theta_n-\theta_{n-1}) - \eta\nabla\mathcal S$, with $\beta = 1/(1+\gamma\Delta t)$ and $\eta/(1-\beta) = \Delta t/(m\gamma)$. The activations and the costate have no kinetic term: they are slaved to the weights, which is the separation of time scales between computing and learning. Gradient flow is the limit of vanishing mass and step.

## The exposure law

<figure><img src="/media/llm-training-dynamics/exposure.webp" alt="Left: excess loss of eight frequency buckets against training tokens, rare buckets falling later. Right: the same curves against the number of exposures to each type, collapsing onto one decreasing line with a logarithmic and a power-law fit." width="1600" height="613" loading="lazy" decoding="async" /><figcaption>Per-type excess loss, eight frequency buckets. Against training time the rare types lag; against their own exposures they fall on one curve. <a href="https://github.com/fekoester/llm-training-physics#2-the-exposure-law">Source ↗</a></figcaption></figure>

Against training tokens the frequency buckets fall at very different times. Against the number of times each type itself has been seen they collapse onto a single curve after the common onset transient:

$$
\ell(c) \simeq \ell_0 - \beta\ln c, \qquad \beta = 0.108 \pm 0.003 \ \text{nats per e-fold (three seeds)} .
$$

A power law $\ell \propto c^{-0.31}$ fits as well; over two decades of exposures the two cannot be told apart. The two most frequent buckets sit on a capacity floor of 0.05–0.1 nats.

## Why reweighting the data cannot win

If each type's loss depends only on its own exposures, giving the types a distribution $q$ instead of the natural $p$ sets $c_i \propto q_i$, and the loss on natural text becomes

$$
L(q) = \text{const} - \beta\sum_i p_i\ln q_i = L(p) + \beta\,\mathrm{KL}(p\,\Vert\,q) \;\ge\; L(p) .
$$

Gibbs' inequality puts the minimum at $q = p$. Rare types gain exactly what the others lose, $\Delta\ell_i = -\beta\ln(q_i/p_i)$, and the books never balance in your favour. The interactive demo on this page plays this model out for resampled data.

The experiment uses the common practical version, a loss weight $w_v \propto p_v^{-\alpha}$ normalised to $\sum_v p_v w_v = 1$. It needs one correction first. A weighted cross-entropy is minimised by $q(y\mid x) \propto w_y\,p(y\mid x)$, not by $p$, so a weighted model's output prior is shifted by $\log w$. Taken at face value the weighted models look disastrous: +0.44 nats at α = 0.5. Most of that is the shift, which a single vector of logit offsets undoes (Menon et al.'s logit adjustment). So every model, weighted or not, gets one fitted offset per frequency bucket, eight numbers on held-out data, before the comparison.

<figure><img src="/media/llm-training-dynamics/zero-sum.webp" alt="Three panels. Left: measured cost of three weightings against the naive prediction beta KL, all positive and below the diagonal except the strongest near it. Middle: per-bucket change for mild weightings, rare types slightly better and frequent types slightly worse, far flatter than the dashed naive predictions. Right: for w proportional to 1/p no gain for rare types and a 0.6 nat loss for the two most frequent types." width="1600" height="521" loading="lazy" decoding="async" /><figcaption>Loss weighting after recalibrating the output prior. Dashed lines: the naive exposure-law prediction. Error bars: spread over unweighted runs. <a href="https://github.com/fekoester/llm-training-physics#3-reweighting-the-data-gibbs-and-where-the-weight-goes">Source ↗</a></figcaption></figure>

| weighting | after recalibration | cost on natural text | naive $\beta\,\mathrm{KL}$ |
|---|---|---|---|
| none (6 runs) | 0.1558 ± 0.0010 | – | – |
| $w \propto p^{-1/4}$ | 0.1587 | +0.003 | +0.015 |
| $w \propto p^{-1/2}$ | 0.1717 | +0.016 | +0.059 |
| $w \propto p^{-1}$ | 0.3506 | +0.195 | +0.214 |

Three things come out.

**Gibbs holds.** Every weighting is worse on natural text than none, and more so the stronger it is.

**Most of the weight never reaches the network's representation.** The fitted offsets fall with $\ln p$ at 0.90–0.95 times the weighting exponent: the network puts nearly all of $\ln w$ into its output prior, the one direction that is free to learn and free to undo.

**What does reach it is small and lopsided.** With mild weighting the rarest types gain 0.01–0.015 nats where the naive law promises 0.1–0.2, and the total cost is four to five times below $\beta\,\mathrm{KL}$. With $w \propto 1/p$ the rare types gain nothing at all, while the two most frequent types, weighted down to $w \approx 0.008$, lose 0.6 nats, close to the naive prediction. Up-weighting buys little; starving costs in full.

A natural suspect is Adam's per-parameter normalisation, which divides a loss weight on a rare token's output row out again. It is not the cause: the same weighting under heavy-ball SGD, which normalises nothing, gives the same cost to 0.0001 nats (+0.0158 against +0.0159), the same per-bucket profile and the same absorbed prior. The weak response belongs to the network and the objective. Why up-weighting does so little beyond shifting the prior is an open question.

## When to switch a weighting off

If a weighting had a real gain, switching it off before the end would be a trade-off between keeping the gain and paying back its bias, and a two-timescale relaxation model would give an optimal switch point. Here the weighting $w \propto p^{-1/2}$ is switched off at six points of an 8000-step run.

<figure><img src="/media/llm-training-dynamics/switch.webp" alt="Left: excess loss after switching the weighting off, dropping from about 0.6 to near the unweighted curve within tens of steps. Right: final loss minus unweighted loss against the steps left after the switch, decreasing monotonically from 0.016 nats to the noise level." width="1600" height="587" loading="lazy" decoding="async" /><figcaption>Switching a loss weighting off. Left: relaxation after the switch (dotted: never weighted). Right: what is left at the end. <a href="https://github.com/fekoester/llm-training-physics#7-when-to-switch-a-token-weighting-off">Source ↗</a></figcaption></figure>

The answer is monotone: the earlier, the better. With 7000 steps left the final loss is indistinguishable from never weighting; with 400 steps left it is 0.004 nats worse; never switching off costs 0.016 after recalibration. Fitting the two-timescale model gives a gain amplitude of zero, so its optimum is "never weight", the Gibbs result again. The relaxation itself has two clearly separated stages: the output prior snaps back within tens of steps (a run evaluated every 5 steps after the switch: half of the excess is gone after 5 steps, 90 % after 20; a jump faster than the 5-step resolution plus a component with τ ≈ 12 steps), and the representation's cost then decays slowly, over thousands of steps.

<figure><img src="/media/llm-training-dynamics/switch-fast.webp" alt="Excess loss in the first 300 steps after switching the weighting off, sampled every 5 steps: a drop from about 0.68 to 0.35 within 5 steps, then a decay to about 0.17 within roughly 50 steps, with a two-exponential fit." width="1024" height="640" loading="lazy" decoding="async" /><figcaption>The first 300 steps after the switch, evaluated every 5 steps. <a href="https://github.com/fekoester/llm-training-physics#7-when-to-switch-a-token-weighting-off">Source ↗</a></figcaption></figure>

## One path, travelled at different speeds

Plot the loss of each frequency bucket against the *global* loss instead of against time. The speed of training drops out and only the path through loss space remains.

<figure><img src="/media/llm-training-dynamics/universal.webp" alt="Loss of three frequency buckets against the global loss for nine AdamW variants and several Muon runs; for each bucket all curves lie on one noisy band." width="1248" height="800" loading="lazy" decoding="async" /><figcaption>Per-bucket loss against global loss. Solid: AdamW with different learning rates, β₂, widths and depths; dashed: Muon. <a href="https://github.com/fekoester/llm-training-physics#4-one-path-per-type-travelled-at-different-speeds">Source ↗</a></figcaption></figure>

Between 0.2 and 0.6 nats of global loss, the rms distance of a run from the mean path of three reference seeds is 0.045 nats for another seed of the same run, the noise floor. Learning rates from $10^{-3}$ to $4\times10^{-3}$, $\beta_2 = 0.99$, widths 64 and 192 and four layers all land at 0.036–0.048: on the path, within noise. They change how fast training moves along it, nothing else.

The picture predicted that only the optimizer's metric, the kinetic term, could bend the path. Muon does not: its runs sit at 0.024–0.037, on the same path. At this scale the optimizer changes the speed, not the route.

## Muon against AdamW

<figure><img src="/media/llm-training-dynamics/muon.webp" alt="Left: excess loss against tokens for learning-rate sweeps of AdamW and Muon, Muon lowest at the end. Right: ratio of tokens AdamW needs to tokens Muon needs to reach a loss level, rising from about 1.05 at 0.3 nats to about 1.6 at 0.156 nats, with a band over three seeds." width="1600" height="587" loading="lazy" decoding="async" /><figcaption>Muon against AdamW, each at its best setting, three matched seeds. <a href="https://github.com/fekoester/llm-training-physics#5-muon-against-adamw">Source ↗</a></figcaption></figure>

At their best settings, three seeds each, Muon ends at 0.1467 ± 0.0013 nats and AdamW at 0.1557 ± 0.0009, a gap of eight standard deviations. As data the gain is small early and grows: AdamW needs 1.04–1.10 times Muon's tokens to reach 0.30 nats, about 1.24 times for 0.23 nats, 1.4–1.6 times for 0.17–0.19 nats, and at least 1.5 times to reach AdamW's own final level (one AdamW seed never gets there). Together with the previous section: Muon travels the same road faster, and its lead grows the further down the road training goes.

## Momentum is inertia

<figure><img src="/media/llm-training-dynamics/momentum.webp" alt="Left: excess loss against training time for six heavy-ball runs at equal effective learning rate and two small-step reference runs; momentum 0.8 and 0.9 track the reference, low momentum spikes and plateaus, high momentum lags. Right: rms distance from the reference against inertia time, U-shaped with a minimum at 5 to 10 steps." width="1600" height="587" loading="lazy" decoding="async" /><figcaption>Heavy-ball SGD at fixed η/(1−β) = 0.5 against plain small-step SGD, compared at equal training time t. <a href="https://github.com/fekoester/llm-training-physics#6-momentum-is-inertia">Source ↗</a></figcaption></figure>

The second-time action says momentum is inertia, with mass $m$ and friction $m\gamma$, and that gradient flow is the massless limit. Six heavy-ball runs share the effective learning rate $\eta/(1-\beta) = 0.5$ and differ only in inertia, from one step ($\beta = 0$, raw step 0.5) to fifty ($\beta = 0.98$, raw step 0.01). The reference is plain SGD with small steps, run to the same training time $t = \sum\eta/(1-\beta)$.

The distance from the flow is U-shaped in the inertia, the two ways a discrete heavy ball can fail to be a flow. With short inertia the raw step is large and the loss spikes and stalls on plateaus: a discretisation instability. With long inertia the ball lags the flow by its relaxation time. At 5–10 steps of inertia the trajectory follows the flow most closely (rms log-distance 0.23–0.25), closer even than plain SGD at $\eta = 0.1$, whose own early spike puts it 0.33 away from the $\eta = 0.05$ reference.

Equal $t$ means the small-step runs see far more data, so this compares trajectories, not cost. Per token, inertia is what makes the flow affordable: heavy ball with 10 steps of inertia reaches 0.25 nats in 773 steps, plain SGD needs 2424 to 4206 and AdamW 515. Inertia buys a large effective step while the raw step stays inside the stability limit. Over the full 8000 steps, heavy ball at $\beta = 0.9$ ends at 0.157 nats, level with AdamW at its default setting.

## What this means

The clean parts of the physics picture survive contact with data: backprop is a costate equation, a type's loss is a function of its own exposures, and reweighting cannot beat the natural distribution. Learning rate, $\beta_2$, width and depth are speeds along one path. The parts that fail are informative. A loss weighting is not more exposure: networks absorb it almost entirely as a cheap shift of their output prior, which is why its measured cost and gain are far smaller than the exposure law suggests and why starving a type hurts much more than feeding one helps. And at this scale a better optimizer, Muon, is a faster vehicle on the same road rather than a different road.

Whether the optimizer can change the path for real text and larger models, where "types" become phrases, facts and skills, is the open question this toy cannot answer. That is where the current work goes; results will follow when they are in.

## Limitations

- Small and synthetic: 0.66 M parameters, 16 M tokens, one language. The exposure law here is about token types; real text has structure beyond types.
- Constant learning rate after warm-up and no weight decay, to keep "time" simple; schedules interact with every result.
- One seed for most variants; three for the reference AdamW run and for the best AdamW and Muon settings.
- The rarest bucket has about ten occurrences per type in the evaluation set, so its per-bucket numbers carry the largest noise.

## Reproduce it

```bash
git clone https://github.com/fekoester/llm-training-physics && cd llm-training-physics
pip install torch numpy scipy matplotlib
python -m ltp.adjoint 2                 # costate check
bash run_queue.sh queue_main.txt        # sweeps: seeds, lr, beta2, width, depth, Muon, heavy ball
bash run_queue.sh queue_weight.txt      # reweighting and switch runs
bash run_queue.sh queue_extra.txt       # extra seeds, gradient-flow reference, SGD reweighting
python -m ltp.calibrate rw_a0.5 ...     # per-bucket logit recalibration of named runs
python -m ltp.report                    # every figure and results.json
```

Runs are restartable and resume bit-exactly from checkpoints. The whole suite takes five to six hours on four CPU cores.

- Code and every number on this page: [github.com/fekoester/llm-training-physics](https://github.com/fekoester/llm-training-physics)
- Y. LeCun, *A theoretical framework for back-propagation*, Proceedings of the 1988 Connectionist Models Summer School
- R. T. Q. Chen, Y. Rubanova, J. Bettencourt and D. Duvenaud, *Neural ordinary differential equations*, NeurIPS 2018
- B. T. Polyak, *Some methods of speeding up the convergence of iteration methods*, USSR Comput. Math. Math. Phys. 4(5), 1–17 (1964)
- A. K. Menon, S. Jayasumana, A. S. Rawat, H. Jain, A. Veit and S. Kumar, *Long-tail learning via logit adjustment*, ICLR 2021
- N. Kandpal, H. Deng, A. Roberts, E. Wallace and C. Raffel, *Large language models struggle to learn long-tail knowledge*, ICML 2023
- S. M. Xie et al., *DoReMi: Optimizing data mixtures speeds up language model pretraining*, NeurIPS 2023
- K. Jordan et al., *Muon: An optimizer for hidden layers in neural networks* (2024), [kellerjordan.github.io/posts/muon](https://kellerjordan.github.io/posts/muon/)
