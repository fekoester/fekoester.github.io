---
updated: '2026-12-14'
description: 'Frozen echo-state reservoirs as agent memory: ridge readouts taught by DAgger on a toy platformer, then a learned world model for Super Mario World. Work in progress.'
---

## The question

A platformer controller needs memory. A single frame does not show how fast the player is moving, whether a jump is still rising, or what the gap that just scrolled off screen looked like. The usual answer is to learn that memory end to end with a recurrent network or a stack of frames. Reservoir computing offers a cheaper alternative: let a fixed random recurrent network carry the history and train only a linear readout (Jaeger, 2001; Maass et al., 2002; see Lukoševičius & Jaeger, 2009, for a review). If that works, a policy is a single least-squares solve rather than a gradient-based training run.

EchoMario tests that idea in two stages. The first stage is an original procedurally generated platformer, written for the project and using no Nintendo assets. There a frozen echo-state network (ESN) plus a linear readout is compared with frame-only readouts, a constant action and PPO. The second stage is the real Super Mario World (SNES) in the stable-retro emulator. There the question became "lookahead without the emulator": the agent plans inside a learned world model. The reservoir appears there once more, as a cheap stand-in for that model.

This is unfinished research. On one stage of the toy game the reservoir beats every baseline; everywhere else it does not, and the best Mario player today is a transformer world model.

## A frozen reservoir as policy memory

The reservoir is a leaky-integrator ESN with $N$ units, a sparse random recurrent matrix $W$ rescaled to spectral radius $\rho(W) = 0.9$, and a random input matrix $W_{\text{in}}$:

$$
x_{t+1} = (1-\lambda)\odot x_t + \lambda \odot \tanh\!\left(W x_t + W_{\text{in}}\, u_t\right).
$$

The input $u_t$ is the $18 \times 36$ tile screen (one-hot tile channels) plus 11 state features. Two choices turned out to matter.

- **Local receptive fields.** Each neuron sees one random $5 \times 5$ tile patch. The camera follows the player, so each patch sits at a fixed offset from Mario. In effect the reservoir becomes a bank of random, spatially anchored feature detectors.
- **Multi-timescale leaks.** Each neuron has its own leak rate $\lambda_i$, drawn log-uniformly from $[0.05, 1]$. Fast units track velocity; slow ones hold context.

The policy reads the state out linearly: $\hat y_t = W_{\text{out}}\,\phi_t$, with $\phi_t = (x_t, 1)$, and takes the greedy action. Only $W_{\text{out}}$ is trained.

### Two questions, not one

PPO (Schulman et al., 2017) on top of a frozen reservoir mixes two questions:

1. **Representation.** Does a linear readout of $x_t$ exist that plays the game?
2. **Optimisation.** Can a policy gradient find that readout from reward alone?

The project separates them by answering the first one in the classic reservoir-computing way: supervised targets and a closed-form ridge fit.

## Teaching instead of rewarding

The teacher is a receding-horizon planner. It clones the level, simulates 8 first actions × 4 follow-ups × 2 tails, scores each branch by reward minus a death penalty, and re-plans every 2 frames. It finishes 95 % of full-difficulty test levels and 100 % of the gaps stage.

### Soft targets from planner scores

Copying the planner's chosen action as a one-hot label failed. The planner breaks near-ties between equally good actions by a fixed priority, so to a linear readout the labels look arbitrary. On full-difficulty levels the one-hot student finished 0 % of levels and agreed with the teacher only about 70 % of the time. The working target keeps the planner's score $S_a$ for every action $a$ and clips it relative to the best action:

$$
y_a = 1 + \frac{\operatorname{clip}\!\left(S_a - \max_b S_b,\; -c,\; 0\right)}{c}, \qquad c = 5 .
$$

The best action gets 1. Anything $c$ points worse, including every fatal action, gets 0. The scale of $c$ mattered more than anything else. With $c = 30$, idling (which costs about one point of progress per planning step) looked almost as good as running, and the student learned to stand still until the stall timeout. Lowering $c$ to 5 raised the gaps-stage success rate from 15 % to 35–40 %.

### Weighted ridge and DAgger

Most frames are uneventful: every action is fine. The few frames where a jump must happen now decide the episode. Each sample is therefore weighted by how much its targets spread, $w_t = 1 + k\,(\max_a y_{t,a} - \min_a y_{t,a})$ with $k = 4$. The readout is the weighted ridge solution

$$
W_{\text{out}}^{\top} = \Bigl(\tfrac{1}{n}\textstyle\sum_t w_t\, \phi_t \phi_t^{\top} + \Lambda\Bigr)^{-1} \tfrac{1}{n}\textstyle\sum_t w_t\, \phi_t\, y_t^{\top}.
$$

$\Lambda$ is diagonal. It is $\alpha$ times the mean feature energy, and the bias is not penalised. $\alpha$ is chosen by closed-loop success on validation levels.

Pure behaviour cloning trains only on states the teacher visits. The student drifts into states the teacher never saw and fails there. DAgger (Ross, Gordon & Bagnell, 2011) fixes this by letting the student drive while the teacher keeps labelling: in iteration $i \ge 1$ the student acts with probability $1 - 0.5^{i}$.

### Results on the toy game

A constant action sets the floor. Holding right + run + jump ("bunny-hopping") with no perception at all finishes 40 % of gaps levels, 20 % with slow enemies, and 30 % at full difficulty. On the easiest curriculum stage it finishes 75 %, which was exactly the headline number of an earlier version of the project. Every learned result has to be read against this floor.

| stage | teacher | constant run-jump | frame-linear + DAgger | reservoir 1200 + DAgger | reservoir 3000 + 8 rounds | PPO from scratch |
|---|---:|---:|---:|---:|---:|---:|
| gaps | 100 % | 40 % / 0.60 | 0 % / 0.30 | 35 % / 0.68 | **55 % / 0.84** | 0–49 % (mean 30 %) |
| gaps + enemies | 85 % | 20 % / 0.55 | 0 % / 0.18 | 10 % / 0.42 | – | 11–20 % |
| full | 95 % | 30 % / 0.53 | 0 % / 0.13 | 5 % / 0.32 | – | 30 % |

Cells show *finished / mean progress* on 20 unseen test levels, from single runs. The repository treats differences under about 10 points as noise.

An offline test isolates the input layout. The full-difficulty teacher was recorded on 40 levels, 10 of them held out. On frames where at least one action is fatal, the readout picks a fatal action 20 % of the time with a dense random input projection. With local receptive fields this drops to 9 %. Multi-timescale leaks made no clear offline difference (11 %), and 3000 units gave 7 %. Only 56 held-out frames are critical, so these figures carry about ±5 points of error.

<figure><img src="/media/echomario/post-results.webp" alt="Left: bar chart of unseen gaps levels finished by teacher, constant action, frame-linear, two reservoir students and PPO. Right: mean held-out progress on Super Mario World across eight attempts for two learning seeds and a control, with oracle and reservoir world-model reference lines." width="1600" height="593" loading="lazy" decoding="async" /><figcaption>Left: the toy gaps stage; the dotted line is the constant-action floor, and the PPO whisker spans its 0–49 % seed range. Right: the Super Mario World player across attempts at held-out levels, with the oracle planner and the reservoir world model as reference lines. Numbers from <a href="https://github.com/fekoester/EchoMario/blob/main/docs/imitation.md">docs/imitation.md</a> and <a href="https://github.com/fekoester/EchoMario/blob/main/docs/world_model.md">docs/world_model.md</a>. <a href="https://github.com/fekoester/EchoMario">Source ↗</a></figcaption></figure>

Three conclusions hold up.

- **Memory is what the reservoir adds.** On the same data, a linear readout of the current frame never gets going.
- **PPO mostly rediscovers bunny-hopping.** Its plateaus on the harder stages match the constant policy to the percent. On gaps, the final success rates of 7 runs were 0, 0, 14, 32, 40, 41 and 49 %: the seed matters far more than the reservoir layout. Fine-tuning PPO from the imitation readout collapsed it from 50 % to 0 % within 140k steps.
- **Enemies break the linear readout.** 65–70 % of the student's test episodes on the enemy stages end in an enemy hit, while the teacher clears 85–95 %. So the labels are not the limit. The student copies the running and jumping but not the multi-step plans: it runs faster than its teacher (9.3 vs 6.9 tiles/s on gaps), changes buttons less than a third as often, and rarely stomps.

## From a toy game to Super Mario World

The first real-game reservoir agent has its own repository and paper ([mario-reservoir](/projects/mario-reservoir/)). In EchoMario, imitation students on the real game reached 0.13–0.19 mean progress on held-out levels. That held for ridge, CNN, transformer and PPO-fine-tuned students alike. With the emulator as a lookahead they reach 0.59. The project's current direction is to get that lookahead without the emulator: model-predictive control inside a learned model, in the spirit of World Models (Ha & Schmidhuber, 2018) and the Dreamer line (Hafner et al., 2020).

- **The world model.** An object-centric transformer (6 layers, $d = 256$, 5.3M weights). It reads sprites, shots, blocks and a $22 \times 28$ tile window from RAM and predicts one decision ahead: one button held for 4 steps. Its outputs are Mario's move and state, every object's next state, and the probabilities of death and of reaching the goal.
- **Training data.** The model is trained on 13.1M transitions recorded along an A* teacher's runs. Training combines one-step prediction with a short rollout on the model's own predictions.
- **The planner.** It imagines 128 candidate plans of 30 decisions (about 4 s) in one GPU batch. It plays the first button of the best plan and re-plans. A plan's value is
  $$
  V = \tilde g \cdot s - 20\,P_{\text{dead}} + 5\,P_{\text{goal}},
  $$
  where $\tilde g$ is the ground gained (capped at 27 tiles) and $s$ the predicted survival.

All scores are mean progress on 16 held-out levels × 2 start points (32 episodes, fold 0). One run of the same player varies by up to about 0.05.

| player | held-out progress |
|---|---:|
| imitation students (ridge, CNN, transformer, PPO-tuned) | 0.13–0.19 |
| world model = fixed random reservoir + ridge readout (resF) | 0.112 |
| transformer world model, greedy (ospF / ospFR) | 0.378 / 0.384 |
| + learning from its own attempts, attempt 6 | 0.444 |
| same planner with the real game as its model (oracle MPC) | 0.590 |

### The reservoir as a world model

The resF experiment swaps the transformer for a 4096-unit reservoir (density 0.01, $\rho = 0.9$, leak 0.5, 3 ticks per decision) with a ridge readout fitted in one pass over the same 13.1M transitions. The planner uses it unchanged. In isolation its one-decision predictions are reasonable: validation $R^2$ is 0.80 for Mario's move, and 0.88–0.90 for whether a sprite is present and for its type, status and facing.

Planning, however, compounds errors. Mario's move error is 7.9 px against the transformer's 1.6 px. Imagined Mario has drifted 219 px after 30 decisions, against 83 px for the transformer. The death predictor's AUC at 8 decisions is 0.745 against 0.885. Play drops to 0.112, with 98 % of episodes ending in death. Paired by level, the reservoir model scores −0.266 (se 0.083) below the transformer and is better on 1 level and worse on 11. A linear readout of a random reservoir does not capture Super Mario World's physics well enough to plan with.

### What limits the transformer player

The gap to the oracle is mostly the model's judgement of death, not its physics. A hybrid test let the real game judge parts of the same candidate plans. Real death verdicts combined with the model's ground estimate close 75 % of the gap. Real ground combined with the model's death verdicts closes only 47 %.

This is the optimiser's curse (Smith & Winkler, 2006). If the plan values $\hat V_i = V_i + \varepsilon_i$ carry error, then $\mathbb{E}[\max_i \hat V_i] \ge \max_i \mathbb{E}[\hat V_i]$, and the argmax preferentially selects the plans whose errors are most optimistic. Concretely, the plans the player picks have a predicted death risk of 0.10 but die 45 % of the time.

Two further findings sharpen this.

- **Random errors are survivable.** The oracle planner with verdicts flipped at random still reaches 0.540.
- **The world model's errors are systematic.** They are correlated across every candidate in a situation and persist over the whole approach to a hazard, which defeats re-planning. In 72 % of deaths, the chosen plan's $P_{\text{dead}}$ was below 0.3 four decisions (about 0.5 s) before the death.

Two changes help. The first treats rare object types and tiles as dangerous. The second fine-tunes the model on the player's own recordings after each attempt: no teacher, only its own play, like a human retrying a level. At attempt 4 the learning arm leads a control by +0.145 (se 0.049) on seed 0 and +0.104 (se 0.048) on seed 1. The control receives the same fine-tunes without the own-play data. Most of the gain comes within 2–3 attempts. The levels it masters are those where it first died at something new: YoshiIsland1 goes from 0.01 to 0.95, VanillaDome5 from 0.06 to 0.95. On six levels it stalls at the same obstacle in every attempt without dying, so it never sees what lies behind.

## Where it stands

- **No established reservoir advantage.** The single positive result is the gaps stage of the toy game: 55 % against a 40 % floor, from single runs on 20 levels. With enemies, at full difficulty, under PPO, and as a Super Mario World world model, the reservoir does not beat simple baselines. The repository's own caveat applies: evaluation is still being tightened.
- **Bunny-hopping inflates toy-game scores.** The next planned step is levels where constant jumping fails (jump costs, low ceilings, enemies that punish it), so that success measures perception.
- **Small samples.** Most toy-game cells are single runs. The Mario results come from one fold with 32 episodes, where up to 0.05 is run-to-run noise.
- **Dependence on the planner.** The Mario player inherits its planner's limits. Even the oracle stalls on levels that need manoeuvres outside its 4-second candidate set.
- **A fixed-feature trade-off.** The reservoir is cheap because nothing inside it adapts. For a control policy, that means more units rather than better features. For a world model, it means compounding drift.

Untested reservoir ideas the repository lists:
- **Grow the readout's input, not the reservoir:** quadratic features of a small set of states, or two reservoirs (one fast and local, one slow and global).
- **Fine-tune PPO from the imitation readout properly:** first fit the value head on Monte-Carlo returns, then use a small learning rate or a KL penalty to the initial policy.

## Reproduce it

```bash
git clone https://github.com/fekoester/EchoMario
cd EchoMario
python -m venv .venv && . .venv/bin/activate
pip install -e ".[smw,viz,dev]"
pytest -q                                   # toy platformer, reservoir, PPO, imitation

# toy game: record the teacher, compare feature maps offline, then closed-loop DAgger
python scripts/record_teacher.py --config configs/imitation/full.yaml --levels 40 --workers 3 --out runs/teacher/full.npz
python scripts/offline_readouts.py --config configs/imitation/full.yaml --data runs/teacher/full.npz --out runs/teacher/full_offline.json
python scripts/train_imitation.py --config configs/imitation/gaps.yaml --mode reservoir --target q --q-clip 5 \
    --critical-weight 4 --iters 4 --levels 20 --workers 2 \
    --set reservoir.input_structure=local --set reservoir.leak_rate_min=0.05 --set reservoir.leak_rate_max=1.0 \
    --out runs/imitation/gaps_res_local_multi
python scripts/constant_baselines.py        # the bunny-hop floor
```

The toy environment registers as `EchoMario/ToyPlatformer-v0` after `import echomario`. The Super Mario World part needs a dump of a cartridge you own (no ROM, save state or footage is in the repository) and a GPU. The [v0.4.0 release](https://github.com/fekoester/EchoMario/releases/tag/v0.4.0) has the trained world models. `docs/world_model.md` gives the command behind every number above, including `scripts/dev/wm/res_train.py` for the reservoir world model and `scripts/dev/wm/attempts.sh` for learning from attempts.

Code and lab notes: [github.com/fekoester/EchoMario](https://github.com/fekoester/EchoMario).
