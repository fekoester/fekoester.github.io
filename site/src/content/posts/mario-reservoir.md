---
updated: '2026-12-15'
description: 'A frozen 3000-neuron echo state network with a ridge readout, taught by a save-state planner, plays Super Mario World. Method, baselines, ablations and limits.'
---

## Reservoir computing as a controller

Reservoir computing divides a recurrent network into two parts. One is a fixed random dynamical system, the reservoir. The other is a linear readout, which is the only part that is trained (Jaeger, 2001; Maass et al., 2002; Lukoševičius & Jaeger, 2009). Training is therefore one linear regression with a closed-form solution. The reservoir can even be a physical system (Appeltant et al., 2011; Tanaka et al., 2019). Almost all of the literature uses it for time-series prediction, where its memory and nonlinearity can be quantified.

Control is a harder test:

- The input is high-dimensional and partially observed.
- One wrong jump ends the episode.
- The data depend on the agent's own earlier actions.

Earlier work combined reservoirs with reinforcement learning (Szita et al., 2006; Chang & Futagami, 2020). A reward signal, however, is a weak teacher for a linear readout. It does not say which of 24,000 weights to change.

This project, which grew out of [EchoMario](/projects/echomario/) and is written up as a preprint ([arXiv:2612.21265](https://arxiv.org/abs/2612.21265)), keeps the classical recipe instead: a closed-form ridge readout, with targets from a teacher. The teacher is a planner that uses the emulator's save states to look ahead. That resource exists during training but not at play time, as with planning teachers for Atari (Guo et al., 2014) and state-restoring exploration (Ecoffet et al., 2021). The test bed is the real Super Mario World (SNES) in stable-retro. Platform games are a long-standing AI benchmark (Karakovskiy & Togelius, 2012).

<figure class="dark"><img src="/media/mario-reservoir/post-brain-view.webp" alt="Dashboard frame: the game screen with Mario after a shell hit a row of Koopas, the tile-grid input, 3000 reservoir neurons, traces of 48 key neurons and the readout score per button combination." width="1280" height="720" loading="lazy" decoding="async" /><figcaption>Yoshi's Island 2, 2.7 s into the run: the shell Mario carried has just knocked out a Koopa. Panels: the tile grid read from RAM, all 3000 neurons, the 48 neurons with the largest readout weights, and the readout's score for each button combination. <a href="https://github.com/fekoester/mario-reservoir/tree/main/paper/figures">Source ↗</a></figcaption></figure>

## The setup

### What the reservoir sees

The agent does not see pixels. After every environment step (two frames, 30 steps per second), a $16 \times 20$ tile map centred on Mario's feet is read from the game's working memory. Each tile is one-hot over five channels (solid, platform, coin, enemy, item). Four scalars are appended: the two speeds, an on-ground flag and the power-up state.

$$
u(t) = \bigl[\operatorname{vec} G(t);\; v_x/48;\; v_y/64;\; g;\; p\bigr] \in \mathbb{R}^{5RC+4}.
$$

This gives 1604 inputs, or 2644 for a taller $22 \times 24$ view. The map moves with Mario, so each input unit always refers to the same offset from him. The representation is deliberately coarse:

- It does not distinguish enemy types.
- It has no explicit time: the direction of a moving enemy or the phase of a jump must come from the reservoir's memory.
- Its tile classification misses water, lava and spikes, and treats slopes as walls.

### Reservoir and readout

The reservoir is a leaky-integrator echo state network (Jaeger et al., 2007) with $N = 3000$ units:

$$
x(t) = (1-\lambda)\odot x(t-1) + \lambda\odot\tanh\!\bigl(W x(t-1) + W_{\text{in}}\,u(t)\bigr).
$$

Each unit's leak rate is drawn log-uniformly, $\ln\lambda_i \sim \mathcal{U}(\ln 0.05, \ln 1)$. $W$ has $0.01N^2$ Gaussian entries and is rescaled to spectral radius $0.9$. The input matrix is spatially local: unit $i$ sees all five channels of one $5\times5$ patch around a random centre. Because the map is egocentric, every unit acts as a random convolution filter at a fixed offset from Mario.

The readout scores eight button combinations, $s(t) = W_{\text{out}}^{\top}[x(t); 1]$. That is $3001 \times 8 = 24{,}008$ trained numbers. The agent presses $\arg\max_a s_a$ and holds it for 4 steps, giving 7.5 decisions per second. Holding matters: in Super Mario World, jump height depends on how long the button is held, and switching every step cut jumps short.

### The teacher and its targets

At each decision the teacher saves the emulator state and tries six first actions. Each is held for 4 steps and followed by five 30-step continuation macros: keep running, hop, long jump, wait then hop, and a run-up. An action's score is that of its best continuation:

$$
J(a) = \max_m \Bigl[\Delta x_{\max}(a,m) - 2000\,\mathbb{1}_{\text{dead}} - 300\,\mathbb{1}_{\text{hurt}} + 3000\,\mathbb{1}_{\text{goal}}\Bigr].
$$

A rollout that ends falling with no ground in view counts as a death, because pits are often deeper than the look-ahead. The readout's targets keep the teacher's full ranking rather than a one-hot choice:

$$
y_a = 1 + \frac{1}{\kappa}\operatorname{clip}\!\bigl(J(a) - \max_b J(b),\,-\kappa,\,0\bigr), \qquad \kappa = 32\ \text{px}.
$$

So the best action gets 1, and anything two tiles worse (or deadly) gets 0. Ties share 1. The readout is ridge regression with the penalty scaled to the mean feature energy and an unpenalised bias:

$$
W_{\text{out}} = \Bigl(G + \alpha\,\tfrac{\operatorname{tr} G}{3001}\,D\Bigr)^{-1} B, \qquad G = \tfrac{1}{n}\textstyle\sum_n z_n z_n^{\top},\quad B = \tfrac{1}{n}\textstyle\sum_n z_n y_n^{\top},
$$

where $D = \operatorname{diag}(1,\dots,1,0)$. $G$ and $B$ are accumulated across rounds, so the data never has to be stored, and a refit takes seconds. $\alpha \in \{0.01, 0.1, 1\}$ is chosen by the agent's own progress.

The paper documents a subtle point. The code was meant to upweight samples by the spread of their targets, $w_n = 1 + 4(\max_a y_{n,a} - \min_a y_{n,a})$. But the two actions the teacher never tries always have target 0, and the best always has 1. The spread is therefore 1 for every sample, the weight cancels, and all main runs are plain ridge regression. The intended weighting, with the spread taken over the six tried actions, is tested separately as an ablation.

### DAgger with rescues

In round $k$ the teacher's action is executed with probability $\beta_k = 0.5^k$ and the student's otherwise (Ross, Gordon & Bagnell, 2011). The teacher labels every decision either way. Plain DAgger has a coverage problem: the student dies early, so almost all labels come from the first tenth of each level.

*Rescues* fix this. On a death, both the emulator and the reservoir state are rewound about two seconds. The teacher then drives for 80 steps and hands control back, with up to eight rescues per episode. A round then yields about 2030 labels instead of about 530.

## Results

Training uses seven levels. Evaluation covers those seven and seven held-out levels that are never labelled. Progress is the furthest $x$ reached as a fraction of the level length. Every student variant is trained with five random reservoirs (seeds 0–4). The emulator and reservoir are deterministic, so each saved readout reproduces its numbers exactly.

Two constant baselines set the floor. Holding right + run reaches 0.09. *Bunny-hopping* (right + run, with jump pressed for 12 of every 14 steps) reaches 0.35. This is a much stronger baseline than it sounds: a jump starts only on a fresh press, and constant hopping clears most early obstacles, including all of Yoshi's Island 2.

| agent | training levels | held-out levels | finishes YI2 |
|---|---:|---:|---:|
| hold right | 0.09 | 0.08 | no |
| bunny-hop | 0.35 | 0.12 | yes |
| round 0 (teacher data only) | 0.18 ± 0.03 | 0.09 ± 0.01 | 0/5 |
| DAgger | 0.30 ± 0.02 | 0.10 ± 0.01 | 4/5 |
| + rescues | 0.33 ± 0.04 | 0.11 ± 0.02 | 5/5 |
| + rescues, $22\times24$ view | **0.38 ± 0.06** | 0.10 ± 0.01 | 5/5 |
| teacher | 0.79 | 0.56 | yes |

Each entry is the mean ± standard deviation over five reservoirs at the best DAgger round. Choosing the round on the training levels is optimistic: over the last three rounds the means are 0.28, 0.29 and 0.32.

Read against the floor, the results are modest but real:

- **On par with bunny-hopping overall.** The best variant scores 0.38 against 0.35. The 95 % confidence interval of its mean (0.30–0.45) contains the baseline.
- **Per level, the picture is clearer.** The best variant beats bunny-hopping on five of seven training levels, where it must wait for and time jumps over moving obstacles: Donut Plains 1 (0.39 vs 0.28) and Yoshi's Island 4 (0.42 vs 0.28). Its mean is pulled down by Yoshi's Island 1 alone (0.19 vs 0.62), an enemy-heavy level that constant hopping happens to clear.
- **The random reservoir matters as much as the training variant.** Under identical data protocols, the best round ranges from 0.32 to 0.48 across seeds. The first run happened to be the best of the five.
- **More data helps little; a taller view helps more.** Rescues roughly triple the labels but move the last-three-round mean only from 0.28 to 0.29. In a high jump Mario rises out of the 16-row view and the reservoir loses sight of where he will land, and the $22\times24$ view removes that blind spot.
- **Agreement with the teacher stays low**, between 0.37 and 0.51 in every variant and round. Part of the reason is that the teacher often rates several actions equally and breaks ties by a fixed order.

<figure><img src="/media/mario-reservoir/post-training.webp" alt="Left: training progress against thousands of teacher labels for DAgger, DAgger with rescues and the taller view, with held-out levels dashed. Right: progress of six feature-map variants, best round and from shifted starts." width="1600" height="670" loading="lazy" decoding="async" /><figcaption>(a) Progress against teacher labels for the three DAgger variants (means over five reservoirs, bands ± 1 s.d.; dashed lines show held-out levels). (b) The comparison of feature maps on the best setup: best round (diamonds) and the same readouts from shifted starts (circles). From the paper. <a href="https://github.com/fekoester/mario-reservoir/blob/main/paper/main.pdf">Source ↗</a></figcaption></figure>

## What the reservoir contributes

To isolate the reservoir's role, the paper retrains the best setup with only the feature map changed. Each variant again uses five seeds and the same data protocol.

| feature map | best round |
|---|---:|
| proposed reservoir | 0.38 ± 0.06 |
| leaky units, no recurrent connections | 0.38 ± 0.04 |
| a single leak rate 0.5 | 0.36 ± 0.03 |
| proposed reservoir with the intended sample weighting | 0.37 ± 0.04 |
| no memory (leak 1, no recurrence: a random projection of the current frame) | 0.32 ± 0.02 |
| no reservoir (readout on the raw observation, one run) | 0.32 |

The one ingredient whose removal hurts is memory. Leaky units with no recurrent connections do as well as the full reservoir. Without memory, or with no reservoir at all, the agent falls below bunny-hopping. With five reservoirs per arm the gap is not significant (Welch's $t$-test, $p = 0.14$), so the paper presents it as a hypothesis, not a result. If it holds, it is good news for physical reservoirs: leaky integration is much easier to build in hardware than a recurrent network with a controlled spectral radius.

The memory itself was measured directly. One input frame is zeroed at a random moment of a recorded run, and the state difference is tracked from there. For a single leaky unit without recurrence, a perturbation decays as

$$
\delta x_i(t) \approx (1-\lambda_i)^{t}\,\delta x_i(0) \quad\Rightarrow\quad t_{1\%} \approx \frac{\ln 100}{-\ln(1-\lambda_i)}\ \text{steps}.
$$

For the slowest unit ($\lambda = 0.05$) that is about 90 steps, or 3 s at 30 steps per second. This matches the measured 2.8 s for the slowest third of the units ($\lambda_i < 0.14$). Across the whole reservoir the difference falls to 1 % after 1.6 s and to 0.1 % after 3.4 s. A control with the same weights and a single leak of 0.5 takes 0.6 s and 1.0 s. The reservoir therefore gives the readout a memory of one to three seconds, roughly the length of a jump or an enemy's approach. Remembering an enemy that has left the view is beyond it.

<figure><img src="/media/mario-reservoir/post-memory.webp" alt="Histogram of log-uniform leak rates; decay of a dropped-frame perturbation for the multi-timescale reservoir and a single-leak control; the same for fast, medium and slow thirds of the neurons." width="1600" height="566" loading="lazy" decoding="async" /><figcaption>Fading memory on the agent's own input streams: (a) leak rates, (b) decay of a single dropped frame for the multi-timescale reservoir and a single-leak control, (c) the fast, medium and slow thirds of the units. From the paper. <a href="https://github.com/fekoester/mario-reservoir/blob/main/paper/main.pdf">Source ↗</a></figcaption></figure>

## Lessons and limits

- **Nothing transfers.** On seven unseen levels every student stays around 0.10, below bunny-hopping (0.12), while the teacher reaches 0.56 there. The readout has learned these levels, not the game. The paper names three untested causes:
  - seven training levels, where deep RL agents need hundreds to thousands to generalise (Cobbe et al., 2019, 2020);
  - a teacher limited by fixed one-second macros, which finishes only four of seven training levels;
  - an imperfect tile map.
- **Timing is brittle.** If Mario waits 7–31 steps before the agent takes over, every policy loses progress, bunny-hopping included (0.35 to 0.27). The learned variants converge to 0.28–0.30. The agents' margin over the floor from shifted starts is only 0.01–0.03.
- **Report the floor and the seeds.** An open-loop policy that gets a third of the way through the levels and finishes one of them can make a slightly better learned agent look impressive in a video. The paper recommends reporting constant-action baselines, per-level results and several random reservoirs for this kind of work.
- **Emulation is the cost, not learning.** A teacher decision costs about 1600 emulated frames. A modified snes9x core (no drawing or audio synthesis when nobody watches, compiled with profile-guided optimisation) is 2.7× faster per frame. Together with shared continuations and a rollout pool, it brings eight DAgger rounds from 1.3–1.5 h down to 10–20 min on a 16-thread desktop. Readouts are bit-identical with and without these speed-ups.

The proposed next steps are:

- an object-based input with enemy types and velocities;
- attention-enhanced readouts like those that improved reservoir prediction (Köster et al., 2024);
- many more levels and a stronger teacher.

In [EchoMario](/projects/echomario/), the follow-up work moved to such an object input with a learned transformer world model. A reservoir used as that world model planned poorly.

## Reproduce it

You need a Super Mario World ROM you own (US, headerless). The repository contains no ROM or save state.

```bash
git clone https://github.com/fekoester/mario-reservoir && cd mario-reservoir
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"
./scripts/build_snes_core.sh                 # optional: 2.7x faster emulator core
python -m stable_retro.import /path/to/folder/with/the/sfc
pytest

# play the saved agent (about a minute on one core)
python agents/reservoir_v1/play.py --run agents/reservoir_v1/weights/rescue_tall --levels YoshiIsland2

# retrain from scratch, then regenerate the paper's data and figures
./agents/reservoir_v1/reproduce.sh rescue_tall
python paper/scripts/collect.py baselines --workers 4
python paper/scripts/collect.py record --workers 4
python paper/scripts/collect.py teacher --workers 5
python paper/scripts/figures.py
```

Code, trained readouts (five seeds per variant and the ablations), the paper's LaTeX source and the release videos: [github.com/fekoester/mario-reservoir](https://github.com/fekoester/mario-reservoir). The paper: F. Köster, *Reservoir computing plays Super Mario World: a frozen echo state network trained by imitating a save-state planner*, [arXiv:2612.21265](https://arxiv.org/abs/2612.21265) (2026).
