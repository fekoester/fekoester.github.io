---
updated: '2026-12-14'
description: 'A Super Mario World player that plans inside a learned transformer world model and improves on unseen levels by learning from its own attempts; earlier, frozen echo-state reservoirs as policy memory. Work in progress.'
---

## What it is

EchoMario plays the real Super Mario World (SNES) on levels it has never trained on. It does not react with a trained policy. It *imagines*: a learned world model predicts how the game will unfold for many possible button sequences, and the player presses the first button of the most promising one. The current player:

1. reads the game's objects and terrain from the emulator's RAM;
2. imagines 128 button plans 30 decisions (4 s) ahead with a transformer world model;
3. plays the first button of the best plan and plans again 0.13 s later;
4. treats things it has (almost) never seen as dangerous;
5. after each attempt at a level, fine-tunes the world model on its own play.

<figure><video controls preload="none" playsinline poster="https://github.com/fekoester/EchoMario/releases/download/v0.4.0/echomario_brain_view.jpg" src="https://github.com/fekoester/EchoMario/releases/download/v0.4.0/echomario_teaser.mp4" style="width:100%;border-radius:8px;background:#11151c"></video><figcaption>1-minute teaser: YoshiIsland1, a level it never trained on, at attempt 6 after learning from its own attempts. The dashboard shows the game with the imagined future, the model's input, the transformer's neuron activity and attention, the 128 imagined plans, the buttons pressed and the learning curve. <a href="https://github.com/fekoester/EchoMario/releases/download/v0.4.0/echomario_brain_view.mp4">Full video</a> (4 min, 1080p): attempt 1 against attempt 6 on YoshiIsland1 and VanillaDome5. The video is hosted on the GitHub release; no game footage is stored on this site.</figcaption></figure>

The project started somewhere else: as a test of whether a frozen random recurrent network, an echo-state reservoir, can be the memory of a game-playing agent. That history is at the end of this page, because it explains why the world model exists.

## Lookahead without the emulator

Students that imitate a teacher on the real game reach 0.13–0.19 mean progress on held-out levels. This holds for ridge, CNN, transformer and PPO-fine-tuned students alike (progress is the furthest $x$ reached as a fraction of the level; 1.0 is the goal). Give the same student an emulator lookahead, so that its top buttons are played out in a copy of the game before it commits, and it reaches 0.59. A standalone player cannot do that: it needs to save and reload the emulator. So the idea is to **learn the simulator** and plan inside it, in the spirit of World Models (Ha & Schmidhuber, 2018) and MuZero-style planning in a learned model (Schrittwieser et al., 2020). The model imagines; the real game is only played.

All numbers below are on fold 0: the world model and the player train on 48 levels and are scored on the other **16 held-out levels × 2 start points**, 32 episodes that no model ever trained on.

## The world model

**State.** Every frame, `smw_objects.py` reads from RAM up to 12 sprites, 10 shots, 20 cluster sprites and 4 blocks (type, position, speed, timers), a $22 \times 28$ window of Map16 terrain tiles around Mario, Mario's own state and the frame counter. No pixels.

**Architecture.** A 6-layer transformer with $d = 256$ and 5.3M weights. Each present object is one token, together with a Mario token, a button token and 4 "spawn" tokens that announce new objects. The terrain enters as 42 patch tokens that every layer can attend to ("sparse": objects do not have to be packed into a grid).

**One step.** A decision is one button held for 4 frames (0.13 s). Given the current state $z_t$ and a button $a_t$, the model predicts

$$
f_\theta(z_t, a_t) \;\to\; \big(\, p(\text{alive},\text{dead},\text{goal}),\; \Delta x_{\text{Mario}},\; \text{Mario}'\text{s state},\; \{\text{type}_i', x_i', v_i'\}_i,\; \text{new objects} \,\big),
$$

and its own prediction is fed back in 30 times to imagine a whole plan.

**Data.** 13.1M transitions recorded along an A* teacher's runs on the training levels. At every second decision, 8 plans of 30 decisions are played from the same state in a copy of the game, and their real outcomes are recorded. The model therefore sees many futures that branch from one state, including the ones that die.

**Training on its own imagination.** A model trained only on one-step targets is evaluated, during planning, on inputs it produced itself. So the loss combines the one-step loss with a short rollout in which the model continues from its own prediction:

$$
\mathcal L = \ell\big(f_\theta(z_t,a_t),\, z_{t+1}\big) + \ell\big(f_\theta(\hat z_{t+1}, a_{t+1}),\, z_{t+2}\big), \qquad \hat z_{t+1} = f_\theta(z_t,a_t).
$$

Together with tile classes, a short frame history and randomised sprites, this made the imagination clearly better: the Brier score of the death prediction 30 decisions out fell from 0.238 to 0.181, and sprite drift after 30 decisions from 158 to 121 px. As the next sections show, none of it made the player better.

## The planner

Every decision the planner builds 128 candidate plans of 30 decisions: the previous best plan shifted by one, 8 mutations of it, every button held, and sticky random plans. All of them are imagined in one batch on the GPU. A plan is scored by

$$
V = \tilde g \cdot s - 20\, P_{\text{dead}} + 5\, P_{\text{goal}},
$$

where $\tilde g$ is the ground gained (capped at 27 tiles) and $s$ the predicted survival. The player executes the first button of $\arg\max V$ and plans again.

**Unknown territory.** On held-out levels, the episodes end where objects or tiles appear that are rare in training. The model has no idea what they do and tends to rename or delete them during imagination. The planner therefore adds a death probability of 0.5 to every imagined decision with a rare object type within 24 px of Mario, and 0.2 for a rare tile. Rare objects present at the start are tracked through the rollout by slot and position, since the model may make them disappear. "Never seen = dangerous by default" cut deaths from 24 to 17 of 32 episodes without costing progress.

## Results

| player | held-out progress | goals / 32 |
|---|---:|---:|
| imitation students (ridge, CNN, transformer, PPO-tuned) | 0.13–0.19 | |
| world model = fixed random reservoir + linear readout (resF) | 0.112 | |
| world-model player, greedy (ospF / ospFR) | 0.378 / 0.384 | |
| + "unknown = dangerous" (same batch: greedy 0.324, 24 deaths) | 0.346, 17 deaths | 2 |
| **+ learning from its own attempts, attempt 6** | **0.444** (attempt 1: 0.270) | 5 |
| + learning from its own attempts, attempt 7 | 0.426, 7 deaths | **7** |
| same planner with the real game as its model (oracle MPC) | 0.590 | |

One play of the same player varies by up to about 0.05, and by up to 0.076 in the worst case measured; smaller differences are noise. Attempt 1 (0.270) is the same model and rule as the 0.346 row.

## Learning from its own attempts

After every attempt at the 16 held-out levels, the player's own recordings of them, meaning what it did and what really happened, are added to the world model's training data for one short fine-tune: one epoch over 80 base files plus all its own recordings so far, with the rollout loss. Object types it has met for at least 300 frames stop counting as unknown. It never sees a teacher play these levels. It only sees itself, like a human retrying a level.

The control matters. More fine-tuning steps alone could also change the model, so a control arm gets exactly the same fine-tunes without the own recordings.

<figure><img src="/media/echomario/post-attempts.webp" alt="Mean held-out progress across eight attempts: two learning seeds rise from about 0.27-0.31 to 0.40-0.44, the control stays flat around 0.26-0.31; reference lines at 0.590 for the oracle planner and 0.112 for the reservoir world model." width="1536" height="832" loading="lazy" decoding="async" /><figcaption>Progress per attempt for two fine-tune seeds and the control. Numbers from <a href="https://github.com/fekoester/EchoMario/blob/main/docs/world_model.md">docs/world_model.md</a>. <a href="https://github.com/fekoester/EchoMario">Source ↗</a></figcaption></figure>

- **It beats the control.** At attempt 4, paired per (level, start), the learning arm leads the control by +0.145 (se 0.049, better on 18 episodes and worse on 6) on seed 0, and by +0.104 (se 0.048) on seed 1. The control drifts down slightly (−0.038, se 0.030), so the gain comes from the own recordings and not from more training.
- **Most of the gain comes early.** The first 2–3 attempts give most of it; then progress levels off around 0.42–0.44. Best: 0.444 at attempt 6 (seed 0) and 0.439 at attempt 5 (seed 1).
- **It generalises beyond the plans it tried.** The death prediction on a held-out *teacher* test set, which the learning arm never trains on, also improves: Brier score at 30 decisions from 0.177 to 0.120 after four fine-tunes. After that it slowly worsens while play stays at its best, as the model specialises on what its own play meets.
- **It learns where new things killed it.** The levels it masters are those where it first died at something it had never seen: YoshiIsland1 0.01 → 0.95, VanillaDome5 0.06 → 0.95, ChocolateIsland3 0.14 → 0.62.
- **It cannot learn what it never reaches.** On six levels (L0F, L49, L5A, LEC, DonutPlains3, Bridges1) it stalls at the same spot in every attempt, mostly without dying. It never gets past the obstacle, so it never sees what lies behind it. These need exploration, or manoeuvres (doors, keys, climbing) outside what a 4-second plan from this candidate set can find.

## What limits the world model

**The planning scheme is sound.** With the real game as its model, the same planner reaches 0.590. An AlphaZero-style teacher, which combines that search with a policy network trained on the search's own results, reaches 0.847 progress and the goal in half the episodes over all 64 levels.

**Better imagination did not mean better play.** Rollout training, a history of 8 frames, tile classes and randomised sprites each made the model measurably better at predicting, and its decisions on 2345 recorded real play states better. None of them raised play. To find out why, a hybrid test let the real game judge parts of the same candidate plans. The emulator plays every one of 32 candidates per decision, the model judges the same candidates, and each mode mixes the two judgements.

<figure><img src="/media/echomario/post-hybrid.webp" alt="Horizontal bars of held-out progress: model only 0.311, model shortlists 4 and real game picks 0.374, real game only near rare things 0.456, model death with real ground 0.468, real death with model ground 0.560, real game only 0.644." width="1536" height="704" loading="lazy" decoding="async" /><figcaption>Hybrid diagnosis, one run per mode on the 32 held-out episodes. A perfect death judgement with the model's own ground estimate (H1) recovers 75 % of the gap; perfect ground with the model's death judgement (H2) only 47 %. <a href="https://github.com/fekoester/EchoMario/blob/main/docs/world_model.md#hybrid-diagnosis-which-part-of-the-judgement-loses-the-game-2026-12-13">Source ↗</a></figcaption></figure>

**The gap is the judgement of death, not physics.** For the plans the model-only player actually chooses, the predicted death probability is 0.095. In reality they die 44.7 % of the time. They promise 16.9 tiles of ground and deliver 11.1. Yet a surviving candidate existed in 95 % of the decisions.

**The optimiser's curse.** Let each candidate's estimated value be $\hat V_i = V_i + \varepsilon_i$. Even if every error is unbiased, $\mathbb E[\varepsilon_i] = 0$, the error of the chosen plan is not:

$$
\mathbb E\big[\,\varepsilon_{i^*}\big] > 0, \qquad i^* = \arg\max_i \hat V_i ,
$$

because the argmax selects for optimistic errors (Smith & Winkler, 2006). A planner is an adversary of its own world model: it finds exactly the plans the model is wrong about. The data show this cleanly. Drawing $k$ random candidates and letting the model pick:

| candidates $k$ | 1 | 4 | 8 | 32 |
|---|---:|---:|---:|---:|
| model's $P_{\text{dead}}$ of the pick | 0.43 | 0.18 | 0.13 | 0.10 |
| real death rate of the pick | 0.53 | 0.45 | 0.42 | 0.45 |

Beyond about 8 candidates, a larger search makes the model more confident, not the pick safer. Within one state the danger ranking is not blind (AUC 0.75 between dying and surviving candidates of the same decision). It fails at the top, where the plans promise the most ground.

**Random errors are survivable; systematic ones are not.** The oracle planner with its death verdicts flipped at random (a dying plan judged alive with probability 0.5) still reaches 0.540. Even being blind to every death in a random half of the decisions is survivable (0.466 against 0.539 on the same runs), because the planner re-plans 0.13 s later and sees the danger then. The world model's errors are different. They are correlated across all candidates in a situation and persist over the whole approach to a hazard: in 72 % of deaths the chosen plan's $P_{\text{dead}}$ was below 0.3 four decisions (about 0.5 s) before the death, when an escape was still possible. That is what defeats re-planning, and it is what learning from its own attempts fixes, one level at a time.

## Inside its head

`brain_record.py` plays a level and keeps, per decision, the model's input, every token's hidden state after each of the 6 layers (captured with forward hooks), the Mario token's attention, and all 128 imagined futures with their values. `brain_video.py` replays the episode in the emulator and draws a 1920 × 1080 dashboard: the game with the imagined future (dots from green to red with the predicted risk), attention lines to the objects, a minimap of what the model reads, neuron activity as z-scores over the episode, the chosen plan's buttons and risk curve, a scatter of all 128 candidates, a SNES controller, and the learning curve over attempts.

| level, start | attempt 1 | attempt 6 (after 5 fine-tunes on its own attempts) |
|---|---|---|
| YoshiIsland1, 20 | 0.82, died | 0.95, goal |
| VanillaDome5, 0 | 0.30, stalled | 0.95, goal |
| ChocolateIsland3, 20 | 0.14, stalled | 0.62, stalled |

## Earlier: a frozen reservoir as memory

A platformer controller needs memory. A single frame does not show how fast the player is moving, whether a jump is still rising, or what the gap that just scrolled off screen looked like. Reservoir computing offers a cheap alternative to learning that memory end to end. A fixed random recurrent network carries the history, and only a linear readout is trained (Jaeger, 2001; Maass et al., 2002; see Lukoševičius & Jaeger, 2009, for a review). The reservoir is a leaky-integrator echo-state network with a sparse random $W$ rescaled to spectral radius $\rho(W) = 0.9$:

$$
x_{t+1} = (1-\lambda)\odot x_t + \lambda \odot \tanh\!\left(W x_t + W_{\text{in}}\, u_t\right), \qquad \hat y_t = W_{\text{out}}\,(x_t, 1).
$$

Two choices mattered. With **local receptive fields**, each neuron sees one random $5 \times 5$ tile patch at a fixed offset from the player. With **multi-timescale leaks**, $\lambda_i$ is log-uniform in $[0.05, 1]$, so fast units track velocity and slow units hold context.

To separate *does a good linear readout exist?* from *can PPO find it?*, the readout was taught rather than rewarded. A receding-horizon planner labels every frame, and the readout is a weighted ridge fit, refined with DAgger (Ross, Gordon & Bagnell, 2011). One-hot labels of the planner's choice failed, because the planner breaks near-ties by a fixed priority, so to a linear readout the labels look arbitrary. The working target keeps the planner's score $S_a$ for every action and clips it relative to the best action:

$$
y_a = 1 + \frac{\operatorname{clip}\!\left(S_a - \max_b S_b,\; -c,\; 0\right)}{c}, \qquad c = 5,
$$

$$
W_{\text{out}}^{\top} = \Bigl(\tfrac{1}{n}\textstyle\sum_t w_t\, \phi_t \phi_t^{\top} + \Lambda\Bigr)^{-1} \tfrac{1}{n}\textstyle\sum_t w_t\, \phi_t\, y_t^{\top}, \qquad w_t = 1 + 4\,(\max_a y_{t,a} - \min_a y_{t,a}).
$$

The weight $w_t$ puts the few frames where a jump must happen *now* above the many uneventful ones.

<figure><img src="/media/echomario/post-toy.webp" alt="Bar chart of unseen gaps levels finished: teacher 100 %, constant run-jump 40 %, frame-linear 0 %, reservoir 1200 35 %, reservoir 3000 55 %, PPO mean 30 % with a 0-49 % seed range." width="1344" height="704" loading="lazy" decoding="async" /><figcaption>The original toy platformer (written for the project, no Nintendo assets), gaps stage, 20 unseen levels, single runs. The dotted line is the constant-action floor. <a href="https://github.com/fekoester/EchoMario/blob/main/docs/imitation.md">Source ↗</a></figcaption></figure>

What held up:

- **The memory is what the reservoir adds.** On the same data, a linear readout of the current frame finishes no gaps level, while the 3000-unit reservoir finishes 55 %.
- **The floor is high.** Holding right + run + jump with no perception finishes 40 % of gaps levels. PPO mostly rediscovers this "bunny hop": its plateaus on the harder stages match the constant policy to the percent.
- **Enemies break the linear readout.** With enemies and at full difficulty the reservoir students fall to 5–10 %, below the constant floor. They copy the running and jumping, not the multi-step plans.

That gap between copying and planning is what led to the world model. The reservoir got one more chance there, as the world model itself (resF: 4096 units, ridge readout fitted in one pass over the same 13.1M transitions). Its one-step predictions look reasonable ($R^2 = 0.80$ for Mario's move), but planning compounds errors. Its move error is 7.9 px against the transformer's 1.6 px, and imagined Mario drifts 219 px in 30 decisions against 83 px. Play drops to 0.112 with 98 % deaths. The first real-game reservoir agent has its own repository and paper ([mario-reservoir](/projects/mario-reservoir/)).

## Where it stands

- **One fold, small samples.** 32 episodes per number, one play per attempt, two fine-tune seeds. The learning-from-attempts effect is replicated across both seeds and beats a matched control, but the levels of individual attempts are noisy.
- **0.444 against 0.590.** The oracle gap is still a third of the score. The diagnosis says where it is: plan-level danger judgement on new things, at the top of the ranking.
- **Stalls need exploration.** Learning from its own play cannot help where the player never gets past an obstacle.
- **No reservoir advantage.** As a policy memory, the reservoir wins on one toy stage only; as a world model it fails.

## Reproduce it

```bash
git clone https://github.com/fekoester/EchoMario && cd EchoMario
python -m venv .venv && . .venv/bin/activate
pip install -e ".[smw,viz,dev]"      # emulator, video, tests
pip install torch                    # GPU build for your card (CUDA or ROCm)
pytest -q                            # toy platformer, reservoir, PPO, imitation

# needs a dump of a Super Mario World cartridge you own (headerless US ROM)
python -m stable_retro.import <dir containing smw.sfc>

# play the held-out levels with the pretrained world model from the v0.4.0 release
PYTHONPATH=scripts python scripts/smw_wm_play.py ospFR.npz --obj --workers 15 --plans 128 --cem 0 --mutations 8 \
    --parts test --gain-cap 27 --compile --wide-terrain --unk-p 0.5 --unk-tile 0.2 --unk-luts unk_base.npz --tag a1
```

The [v0.4.0 release](https://github.com/fekoester/EchoMario/releases/tag/v0.4.0) has the world models (`ospFR.npz` before learning, `Lft5.npz` after five attempts), the unknown-territory tables, per-episode results of every attempt and the videos. No ROM, save state or game footage is in the repository. [docs/world_model.md](https://github.com/fekoester/EchoMario/blob/main/docs/world_model.md) is the lab notebook with the command behind every number on this page. The toy environment registers as `EchoMario/ToyPlatformer-v0` after `import echomario`.

Code and lab notes: [github.com/fekoester/EchoMario](https://github.com/fekoester/EchoMario).
