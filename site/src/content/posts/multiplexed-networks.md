---
updated: '2026-12-14'
description: 'Networks whose weights are mixed per sample by a control network: the architecture, why its first layer is a quadratic classifier, and an honest benchmark.'
---

## Weights that depend on the input

In an ordinary multilayer perceptron, the weights are fixed once training ends, and every input passes through the same linear maps. A multiplexed network lets a second, smaller *control network* choose the weights for each sample. Each main layer stores a bank of weight matrices, and the control network outputs mixing coefficients. The layer that a given input sees is therefore a mixture of matrices chosen by that input.

The idea belongs to a family that includes hypernetworks (Ha, Dai and Le, 2016), where one network generates the weights of another, and the wider class of multiplicative interactions surveyed by Jayakumar et al. (2020). I sketched the architecture in 2019, but the code never trained. In 2026 I rewrote it in C++17 with an analytic backward pass, checked every gradient against finite differences, and benchmarked it against parameter-matched MLPs. This post explains the architecture, shows that its simplest form is exactly a quadratic classifier, and asks what the benchmark does and does not show.

## The architecture

<figure><img src="/media/multiplexed-networks/post-architecture.webp" alt="Diagram: the input feeds a main network and a control network; each control layer outputs coefficients that mix a bank of weight matrices in the corresponding main layer" width="1600" height="644" loading="lazy" decoding="async" /><figcaption>The control network (bottom) turns the input into coefficients <i>b<sub>i</sub></i>(<i>x</i>) that mix the weight bank <i>M<sub>i</sub></i> of main layer <i>i</i> (top). Rendered from <code>docs/architecture.svg</code>. <a href="https://github.com/fekoester/Multiplexed-Neural-Networks">Source ↗</a></figcaption></figure>

The main network has layer sizes $n_0, \dots, n_L$ with activations $a_i$ and $\tilde a_i = [a_i; 1]$. The control network has sizes $m_0 = n_0, \dots, m_{K-1}$ for $K \le L$ modulated layers. It starts from the same input, $b_0 = x$, and computes $b_{i+1} = \tanh(V_i^\top[b_i; 1])$. Main layer $i < K$ then uses the effective weights

$$
W_i^{\text{eff}}(x) = W_i + \sum_{l=1}^{m_i} b_{i,l}(x)\, M_{i,l}, \qquad M_i \in \mathbb R^{m_i \times (n_i + 1) \times n_{i+1}},
$$

followed by $\tanh$ in hidden layers and a softmax at the output.

Two views of this are useful. Since the layer is linear in its weights,

$$
z_{i+1} = W_i^{\text{eff}\top}\tilde a_i = W_i^\top \tilde a_i + \sum_l b_{i,l}(x)\, M_{i,l}^\top \tilde a_i ,
$$

a single multiplexed layer is the same as a sum of $m_i + 1$ linear "experts" with unnormalised gates $b_{i,l}(x) \in (-1, 1)$, chosen by the control network. Compared with a mixture of experts, the difference is that the gates are not a softmax and the experts are not separate subnetworks; they are slices of one tensor, trained jointly. Compared with FiLM-style conditioning (Perez et al., 2018), which only scales and shifts each unit, the modulation here can change every entry of the weight matrix. The price is the size of the bank: $M_i$ has $m_i(n_i+1)n_{i+1}$ entries, so parameters grow with the product of the control and main widths.

## The first layer is a quadratic form

Because $b_0 = x$, the first layer's gates are the raw input:

$$
z_{1,k} = \sum_j W_{0,jk}\,\tilde x_j + \sum_{l,j} x_l\,M_{0,l,j,k}\,\tilde x_j = w_k^\top \tilde x + \tilde x^\top Q_k\, \tilde x ,
$$

with $Q_k$ built from the slices $M_{0,\cdot,\cdot,k}$. Each pre-activation is a general second-degree polynomial in the input. The smallest model in the benchmark, main network 16-4 with control 16, has no hidden layer. Its output is a softmax of four quadratic forms of $x$, so it is multinomial logistic regression on all monomials of degree at most 2. Its parameter count is $17\cdot4 = 68$ for $W_0$ plus $16\cdot17\cdot4 = 1{,}088$ for $M_0$, 1,156 in total. The model is redundant, since $x_l x_j$ and $x_j x_l$ get separate weights and the linear terms appear twice. The number of distinct monomials up to degree 2 in 16 variables, plus a bias, is $1 + 16 + 136 = 153$, so the model has $4 \cdot 153 = 612$ effective parameters.

This explains the benchmark's showcase task. In the context-gated task the input is $x = [e_c; v]$, a one-hot code for one of 8 contexts followed by $v \sim \mathcal N(0, I_8)$, and the label is $\arg\max_k (A_c v)_k$ with a random $4\times 8$ matrix $A_c$ for each context. The logits $\sum_{c,j} (A_c)_{kj}\, e_c v_j$ are a sum of 64 products of a context bit and a feature, exactly the bilinear terms the first layer provides. As a check, I fitted plain softmax regression on the 153 quadratic features with L-BFGS, using my own regeneration of the task (same sizes: 8,000 training and 4,000 test samples, three random draws). It reached 96.3 ± 0.4 % test accuracy, against 95.75 ± 0.13 % for the multiplexed net. The same regression on the 16 raw features reached 42.6 %. The multiplexed net's result on this task is what one expects from a quadratic classifier, and the multiplexing machinery is one way to obtain it. The remaining few percent are a sample-size limit: 1,000 training samples per context for an 8-dimensional, 4-class boundary. They are not a limit of what the model can represent, because $M_{0,c}$ can hold $A_c$ exactly.

Deeper modulated layers are different. Their gates $b_i(x)$ are learned features, not raw inputs, and the input–output map is no longer a polynomial of fixed degree.

## Training it

The backward pass follows from the expanded form of $z_{i+1}$. With $\delta_{i+1} = \partial\mathcal L/\partial z_{i+1}$,

$$
\frac{\partial\mathcal L}{\partial M_{i,l}} = b_{i,l}\,\tilde a_i\,\delta_{i+1}^\top, \qquad
\frac{\partial\mathcal L}{\partial \tilde a_i} = W_i^{\text{eff}}\,\delta_{i+1}, \qquad
\frac{\partial\mathcal L}{\partial b_{i,l}} = \tilde a_i^\top M_{i,l}\,\delta_{i+1}.
$$

The first is an outer product scaled by the gate. The second backpropagates through the *effective* weights, not the base weights. The third is a scalar per gate, which then flows back through the control network as through an ordinary tanh MLP. The test suite compares every gradient entry with central finite differences, to a relative error below $10^{-5}$.

The 2019 code got three of these wrong. Its main-network deltas ignored the modulation, so it used $W_i$ instead of $W_i^{\text{eff}}$; the control gradient lacked the $\tilde a_i$ factor; and the batch gradient used only the last sample. Even the labels were wrong: an integer division made them all zero. Initialisation also matters more than for an MLP. With all-positive weights, as in 2019, $W^{\text{eff}}$ is a sum of $m_i + 1$ positive matrices and saturates tanh immediately. The rewrite uses Xavier initialisation and scales $M$ so that the initial modulation has the variance of a single Xavier matrix.

## Results

All runs use Adam (learning rate $10^{-3}$), batch 32, 30 epochs and three seeds. The full table, with best-epoch accuracy and run time, is in `results/benchmark.md`.

<figure><img src="/media/multiplexed-networks/post-params.webp" alt="Test accuracy against parameter count on a log axis for the context-gated task and UCI letter recognition; multiplexed models in green, MLPs in grey" width="1600" height="558" loading="lazy" decoding="async" /><figcaption>Test accuracy against parameters, mean ± standard deviation over three seeds, from <code>results/benchmark.md</code>. <a href="https://github.com/fekoester/Multiplexed-Neural-Networks">Source ↗</a></figcaption></figure>

**Context-gated task.** The 1,156-parameter multiplexed model reaches 95.75 %. The best MLP, 16-92-92-4 with 10,492 parameters, reaches 90.82 %, and the single-hidden-layer MLPs stay below 84 % whether they have 64 hidden units or 503. Adding a hidden layer to the multiplexed model (16-32-4, control 16-8, 10,572 parameters) lowers the accuracy to 93.80 %. This fits the analysis above: the task wants one quadratic layer, and extra depth only makes it harder to optimise.

**UCI letter recognition** (16 features, 26 classes, 16,000 training and 4,000 test samples). At about 17,000 parameters the multiplexed net (16-32-26, control 16-8) reaches 95.95 ± 0.24 %, against 95.69 ± 0.14 % for the deep MLP and 95.21 ± 0.18 % for the wide one. The gap to the deep MLP is about one standard deviation over three seeds, so the result is a tie, not a win. The clearer difference is speed of learning. After 4 epochs the multiplexed net is at 93.5 %, the deep MLP at 87.3 % and the wide MLP at 79.6 %. Modulating only the first layer (10,106 parameters) gives 94.38 %, between the small MLP's 86.10 % and the large ones.

## Limitations

- **The strong result is a constructed task.** The gated task is designed for multiplicative interactions, and a quadratic logistic regression does as well. It shows that the model has the intended inductive bias, not that it is generally better.
- **On real data it is a tie.** On letter recognition the gap to a parameter-matched deep MLP is within noise over three seeds. More seeds and more datasets would be needed for any claim.
- **Parameter growth.** The bank $M_i$ scales as $m_i(n_i+1)n_{i+1}$. Low-rank or shared slices, as in the hypernetwork literature, would be the natural next step and are not implemented.
- **Cost.** Compute per sample is about one multiply-add per parameter for both model types, but the effective weights have to be formed for every sample. Batching is therefore less efficient than one shared matrix multiply, and the CPU implementation does not try to hide this.

## Build and run

```bash
sudo apt install doctest-dev        # only for the tests
make                                # mnn_train, mnn_bench
make test                           # gradient checks and training tests
./scripts/get_letter_data.sh        # UCI letter recognition -> letter-recognition.data

./mnn_train --task gated --main 16,4 --control 16         # the 1156-parameter multiplexed net
./mnn_train --task gated --main 16,92,92,4                # a deep MLP for comparison (no --control)
./mnn_train --task letter --main 16,32,26 --control 16,8 --epochs 30
./mnn_bench --epochs 30 --seeds 3 --out results           # the full table (about 4 min on one core)
```

`--control` lists the control network's sizes; its first entry is the input size, and it has one layer per modulated main layer. `model.effectiveWeights(x, i)` returns the weights that sample $x$ sees in layer $i$, which is the easiest way to inspect what the control network has learned.

References: D. Ha, A. Dai, Q. V. Le, *HyperNetworks*, arXiv:1609.09106 (2016); S. M. Jayakumar et al., *Multiplicative Interactions and Where to Find Them*, ICLR (2020); E. Perez et al., *FiLM: Visual Reasoning with a General Conditioning Layer*, AAAI (2018).

Code: [github.com/fekoester/Multiplexed-Neural-Networks](https://github.com/fekoester/Multiplexed-Neural-Networks)
