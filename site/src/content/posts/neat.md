---
updated: '2026-12-14'
description: 'NEAT 2.0 in C++17: innovation numbers, speciation and complexification, benchmarked against the 2002 paper over 100 seeds, with the 2017 bugs that broke it.'
---

## Evolving the network along with its weights

Gradient descent trains the weights of a network whose architecture someone chose. NeuroEvolution of Augmenting Topologies (NEAT; Stanley and Miikkulainen, 2002) evolves both at once. A population of genomes starts from the smallest possible networks, inputs wired directly to outputs, and grows hidden nodes and connections by mutation only when that pays off in fitness. It needs no gradients, so it applies to tasks where the reward is a game score or the number of steps a pole stays up, and it tends to find small networks because it starts small.

I wrote a NEAT implementation in 2017 to train an agent for a little dodging game. It never really worked, and when I came back to it in 2026 the reason was clear: the core NEAT mechanisms were broken. NEAT 2.0 is a rewrite in C++17 that follows the paper closely, runs headless and multithreaded, and is benchmarked over 100 seeds on the paper's own tasks. This post explains the three ideas that make NEAT work, how the reproduction step is put together, and how the results compare with the paper as distributions rather than just means.

## Three ideas that make it work

**Historical markings.** Crossover between two networks of different shape needs to know which genes correspond to each other. NEAT gives every structural innovation a global *innovation number*: the first time any genome in a generation adds a connection from node $i$ to node $j$, it gets a new number, and every later genome that adds the same connection gets the same one. Here an `InnovationTracker` also gives node splits a consistent node id within a generation. Two genomes can then be lined up by innovation number like DNA sequences. Matching genes are inherited at random from either parent. Disjoint and excess genes (those inside or beyond the other genome's range) come from the fitter parent. A gene disabled in either parent stays disabled with probability 0.75.

**Speciation.** A new structure usually lowers fitness at first, since its weights are not yet tuned, and it would be eliminated before it could improve. NEAT protects new structures by grouping genomes into species with the compatibility distance

$$
\delta = \frac{c_1 E}{N} + \frac{c_2 D}{N} + c_3 \overline W ,
$$

where $E$ and $D$ count excess and disjoint genes, $\overline W$ is the mean weight difference of matching genes, and $N$ is the size of the larger genome. Following the paper, $N = 1$ for genomes with fewer than 20 genes. With the defaults $c_1 = c_2 = 1$, $c_3 = 0.4$ and threshold $\delta_t = 3$, two small genomes therefore fall into different species once they differ by three structural genes, or by an average weight difference of 7.5. A genome joins the first species whose representative from the previous generation is within $\delta_t$. Optionally the threshold adapts towards a target number of species, which is what the dodge run uses, with a target of 8.

**Complexification.** Every genome starts with no hidden nodes. *Add node* (probability 0.03) splits a connection: the old one is disabled, the incoming new weight is 1, and the outgoing new weight equals the old one, so the network computes almost the same function as before. *Add connection* (0.05) adds a new link without creating duplicates or, in feed-forward mode, cycles. Weights mutate with probability 0.8 per genome. Each connection is then perturbed with $\mathcal N(0, 1)$ noise with probability 0.9 or replaced with a uniform value in $[-2, 2]$, and all weights are clipped to $\pm 8$. The activation is the paper's steep sigmoid $1/(1 + e^{-4.9x})$.

## The reproduction step

Most of the engineering is in turning fitness into the next generation while keeping the population size exact:

- **Explicit fitness sharing.** Each genome's fitness is divided by the size of its species, $f_i' = f_i/|S_{s(i)}|$, so a species' share of offspring is proportional to its *mean* fitness, not its size. Without this, one large species would take over.
- **Largest-remainder allocation.** Each species gets $n_s = P\sum_{i\in s} f_i' / \sum_i f_i'$ offspring for population $P = 150$. The integer parts are assigned first, then the remaining slots go to the largest fractional parts. The 2017 code rounded each species separately, so the population size drifted.
- **Selection.** Only the top 20 % of each species reproduce. The champion of each species with at least 5 members is copied unchanged. 25 % of offspring come from mutation alone, and 0.1 % from mating between species. Species that have not improved for 15 generations are removed, except the best 2.
- **Validation re-scoring.** In a noisy task like dodge, the best training score is often just luck. Each generation's champion is therefore re-scored on a separate set of games, and the saved champion is the most robust one.

Fitness evaluation runs on several threads. Every call gets its own seeded `Rng`, so a seed gives the same result whatever the thread count.

## Benchmarks against the paper

The two classic NEAT benchmarks are XOR, the smallest problem that needs a hidden node, and double-pole balancing with velocities, using Wieland's equations integrated with RK4 for up to 100,000 steps. I ran each 100 times with seeds 1 to 100 and default settings. All 200 runs solved their task.

<figure><img src="/media/neat/post-evaluations.webp" alt="Empirical cumulative distribution of evaluations needed to solve XOR and double-pole balancing over 100 runs each, with the paper's mean values marked" width="1543" height="521" loading="lazy" decoding="async" /><figcaption>Fraction of the 100 runs solved within a given number of evaluations (150 per generation), from <code>results/*/runs.csv</code>. Dashed lines: the means reported in the NEAT paper. <a href="https://github.com/fekoester/NEAT-Implementation">Source ↗</a></figcaption></figure>

| | XOR | double-pole |
|---|---:|---:|
| evaluations, mean ± sd | 8,009 ± 5,303 | 4,046 ± 2,046 |
| evaluations, median (10th–90th percentile) | 6,975 (2,235–15,645) | 3,675 (1,650–7,200) |
| slowest run | 24,750 | 10,350 |
| NEAT paper, mean | 4,755 ± 2,553 | 3,600 |
| hidden nodes, mean | 3.3 | 1.5 |

On double-pole balancing, the control task the paper uses to compare against other neuroevolution methods, the implementation matches the paper: a median of 3,675 evaluations against a reported mean of 3,600. On XOR it needs about 1.7 times the paper's evaluations. The paper's implementation used slightly different mutation details; `configs/xor_paper.cfg` lists its settings for comparison.

The shape of the distributions is informative. If solving were a memoryless event, with the same chance in every generation, the number of generations would be geometric, with a coefficient of variation close to 1. The measured values are 0.66 for XOR and 0.50 for double-pole, and the fastest runs need 4 and 6 generations respectively. A gamma fit gives shape parameters of 1.8 and 2.6. One reading is that a solution needs a short sequence of rare steps, such as adding the right hidden node and then tuning its weights, rather than a single lucky mutation. The XOR tail is long: 14 of the 100 runs needed 100 generations or more.

Structure stays small, as the method intends. 12 of the 100 XOR champions use a single hidden node, the minimum for XOR, and the most common count is 3. A third of the double-pole controllers (33 of 100) have no hidden node at all. Solving the task in training is not the same as solving it robustly, though. Tested from 100 unseen random starting states, the double-pole champions balance from 87 % of them on average, with a median of 98.5 %. Only 65 of the 100 manage 90 % or more, and the worst manages just 8 %. The benchmark's success criterion is a single start, so it rewards some controllers that only work there.

## What the 2017 version got wrong

The 2017 code is kept in `legacy/`. Each of these bugs removes one of NEAT's three ideas:

- **Crossover compared each gene only with the other parent's first gene.** In practice, children were copies of the fitter parent, so there was no recombination at all.
- **The toggle mutation was `connection.enabled != connection.enabled;`**, a comparison whose result was thrown away.
- **The network ignored the `enabled` flag.** A split connection kept carrying signal next to the new path through the hidden node, so *add node* changed the function more than it should and lost the paper's "almost neutral" property.
- **Innovation numbers were keyed on per-genome node indices.** The same structure got different numbers in different genomes, so alignment and the distance $\delta$ were meaningless. The distance also divided by zero when no genes matched, and mixed up excess and disjoint genes.
- **The game ran on wall-clock time with rendering always on.** Fitness depended on the machine, and training was slow.

None of these crash; they only make evolution worse. That is the general difficulty with evolutionary code: a broken operator just makes the search slower and less effective, which looks the same as bad hyperparameters. The rewrite has a unit test for each of these behaviours, run under AddressSanitizer and UBSan.

## Limitations

- **XOR is 1.7× slower than the paper.** I have not tracked down which mutation detail causes the gap.
- **Robustness is not part of the fitness.** The double-pole success criterion uses one starting state, and the generalisation spread above (8 % to 100 %) shows the result. Scoring on several starts, as dodge does with 5 games, would select for robust controllers at a higher cost per evaluation.
- **Dodge is not solved.** The champion survives 20.8 s on average over 50 unseen games, about the same as a hand-written "flee the most threatened row" policy at 20.6 s. The game gets harder over time, and no policy reaches the 60 s cap. The evolved network matches a sensible heuristic but does not beat it clearly.
- **No HyperNEAT or novelty search.** This is the 2002 algorithm, with recurrent networks supported but not benchmarked.

## Build and run

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel
ctest --test-dir build                 # unit tests

./build/neat_train --env xor --generations 200 --seed 1 --out runs/xor
./build/neat_train --env double_pole --runs 100 --out runs/dp_benchmark --quiet
./build/neat_train --env dodge --generations 300 --out runs/dodge
./build/neat_play  --env dodge --genome runs/dodge/champion.genome --seed 7 --trace trace.csv
./build/neat_viewer --genome runs/dodge/champion.genome      # needs SFML
```

A training run writes `stats.csv`, `champion.genome`, a Graphviz `champion.dot` and `config.txt`. With `--runs K` it also writes `runs.csv` with the columns behind the table above. Settings can be changed with `--set key=value` or a config file. The library is usable on its own: the README shows XOR in about 15 lines.

Reference: K. O. Stanley and R. Miikkulainen, *Evolving Neural Networks through Augmenting Topologies*, Evolutionary Computation **10**(2), 99–127 (2002).

Code: [github.com/fekoester/NEAT-Implementation](https://github.com/fekoester/NEAT-Implementation)
