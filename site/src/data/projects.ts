import { showcase, type Showcase } from './showcase';

export type Category = 'Research' | 'Software' | 'Experiment' | 'Simulation';

export type Equation = { tex: string; caption?: string };

export type Project = {
  slug: string;
  title: string;
  eyebrow: string;
  category: Category;
  year: string;
  summary: string;
  description: string[];
  equations?: Equation[];
  tags: string[];
  status: 'Live' | 'Active' | 'Published' | 'Research in progress' | 'Done';
  featured?: boolean;
  links?: { label: string; href: string }[];
  highlights?: string[];
  caveats?: string[];
};

export type ShowcasedProject = Project & Showcase & { cover: string; coverSmall: string };

const gh =(repo: string) => ({ label: 'GitHub', href: `https://github.com/fekoester/${repo}` });

const base: Project[] = [
  {
    slug: 'llm-training-dynamics',
    title: 'The Physics of LLM Training',
    eyebrow: 'LLM training dynamics',
    category: 'Research',
    year: '2026',
    summary:
      'Transformer computation and training written as one action principle, then tested: what actually speeds up language-model training at fixed compute, and what provably cannot.',
    description: [
      'Forward pass, backpropagation and gradient descent all follow as Euler–Lagrange equations of one action. The state x and the adjoint λ live in depth s; the weights move in a second, slow time t, and SGD with momentum is the exact discretisation of a damped particle. The picture makes concrete predictions about what can and cannot speed up training. They are tested here on a 0.66M-parameter GPT trained on a synthetic language whose next-token probabilities are known exactly, so every loss is the exact excess over the best possible model, per token type.',
      'The exposure law holds. The loss on a token type falls with the number of times that type itself has been seen, ℓ ≃ ℓ₀ − β ln c with β = 0.108 ± 0.003 nats per e-fold (three seeds). With that law, Gibbs’ inequality says no reweighting of the data can beat the natural distribution. Measured, after recalibrating every model’s output prior: weightings w ∝ p^(−α) cost +0.003, +0.016 and +0.195 nats for α = 0.25, 0.5 and 1. Gibbs holds, but not as the naive law says: 90–95 % of ln w goes into a shifted output prior, rare types gain about ten times less than predicted, and starving frequent types costs in full. Heavy-ball SGD gives the same numbers as AdamW, so this is not an Adam artefact.',
      'One path, travelled at different speeds. Plotted against the global loss, every frequency bucket follows the same path whatever the learning rate, Adam β₂, width or depth: all within the seed noise floor of 0.045 nats. The prediction that only the optimizer’s metric bends that path fails at this scale: Muon stays on it too, but travels it faster, reaching AdamW’s final loss with about 1.5× fewer tokens (0.1467 ± 0.0013 against 0.1557 ± 0.0009 nats, three seeds each).',
      'Momentum is inertia. At a fixed effective learning rate η/(1−β), an inertia of 5–10 steps tracks small-step gradient flow best; shorter means unstable raw steps, longer means lag. Switching a loss weighting off has no optimal time: the earlier the better. The output prior relaxes within tens of steps, the representation’s cost over thousands.',
      'Current work: the same questions on natural text and larger models. Results will appear here once they can be checked in public code.',
    ],
    equations: [
      {
        tex: String.raw`\mathcal{S}[x,\lambda,\theta] = \Big\langle \sum_i \ell_i\big(Ux_i(1)\big) + \sum_i \int_0^1 \lambda_i(s)\cdot\big(\partial_s x_i - f_i(x,\theta(s))\big)\,ds \Big\rangle_{\text{data}}`,
        caption: 'Action over depth s. δS/δλ = 0 is the forward pass, δS/δx = 0 is backpropagation, δS/δθ = 0 is a trained network. Checked numerically: the hand-integrated costate gives autograd’s gradients to 10⁻¹⁵.',
      },
      {
        tex: String.raw`\mathcal{A} = \int dt\; e^{\gamma t}\Big(\tfrac{m}{2}\lVert\partial_t\theta\rVert^2 - \mathcal{S}\Big) \;\Longrightarrow\; m\,\ddot\theta + m\gamma\,\dot\theta = -\frac{\delta\mathcal{S}}{\delta\theta}`,
        caption: 'Training as motion in a second time: discretised with step Δt this is heavy-ball SGD with β = 1/(1+γΔt) and η/(1−β) = Δt/(mγ). The limit m → 0 at fixed mγ is gradient flow. x and λ have no kinetic term, which encodes the infinite separation between computing and learning.',
      },
      {
        tex: String.raw`\ell(c) \simeq \ell_0 - \beta \ln c \;\;\Rightarrow\;\; L(q) = L(p) + \beta\,\mathrm{KL}(p\,\Vert\,q) \;\ge\; L(p)`,
        caption: 'Exposure law and why reweighting the data cannot help: Gibbs’ inequality puts the minimum at q = p. Measured β = 0.108 nats per e-fold.',
      },
      {
        tex: String.raw`\arg\min_q\; \Big\langle \sum_y p(y\mid x)\,w_y\big(-\log q(y\mid x)\big)\Big\rangle \;=\; \frac{w_y\,p(y\mid x)}{\sum_{y'} w_{y'}\,p(y'\mid x)}`,
        caption: 'A weighted cross-entropy is minimised by a shifted output prior, not by p (logit adjustment). Measured: the network puts 90–95 % of ln w there, and changes its representation far less.',
      },
    ],
    caveats: [
      'The action framework (forward pass, adjoint, gradient flow, heavy ball) assembles standard results: LeCun 1988, the adjoint method, Polyak 1964. Writing it as one object is ours, but we do not claim it is new.',
      'All measurements are on one small model (0.66M parameters, width and depth variants up to 1.3M) and one synthetic language, 16M tokens, a constant learning rate and no weight decay; most variants have one seed, the key comparisons three. Natural text and larger models may behave differently.',
    ],
    links: [gh('llm-training-physics')],
    tags: ['LLM training', 'Optimizers', 'Statistical physics', 'Muon', 'PyTorch'],
    status: 'Research in progress',
    featured: true,
  },
  {
    slug: 'reservoir-language-model',
    title: 'Reservoir Computing as a Language Model',
    eyebrow: 'Efficient language models',
    category: 'Research',
    year: '2025–2026',
    summary:
      'Can a fixed, untrained dynamical system do autoregressive language modelling? A reservoir with a trainable readout, and an attention-enhanced variant, compared against transformer baselines.',
    description: [
      'A reservoir computer is a fixed high-dimensional dynamical system driven by the input; only a readout is trained. That makes training cheap and inference a single recurrent step per token, and it is the natural thing to build in physical (photonic, electronic) hardware.',
      'The paper compares a classic reservoir with a static linear readout against an attention-enhanced reservoir, where the readout weights become a function of the current state. No gradients are propagated through the reservoir; learning happens only in the surrounding trainable components. Both are benchmarked against transformer baselines on character-level language modelling, looking at quality versus trainable parameters and inference cost.',
      'Shakespeare_Res is the reproducible code base (exact reservoir scaling, multi-timescale reservoirs, ridge readouts, bits-per-character benchmarks). LAERC scales the idea to a layered model on OpenWebText with GPT-2 tokenisation.',
    ],
    equations: [
      {
        tex: String.raw`\mathbf{r}_{t+1} = (1-\alpha)\,\mathbf{r}_t + \alpha \tanh\!\big(W\mathbf{r}_t + W_{\text{in}}\,\mathbf{e}(x_t) + \mathbf{b}\big)`,
        caption: 'Leaky echo-state reservoir driven by token embeddings; W, W_in fixed and random.',
      },
      {
        tex: String.raw`p(x_{t+1}\mid x_{\le t}) = \operatorname{softmax}\!\big(W_{\text{out}}\,\mathbf{r}_{t+1}\big)`,
        caption: 'Classic reservoir LM: only W_out is trained.',
      },
      {
        tex: String.raw`p(x_{t+1}\mid x_{\le t}) = \operatorname{softmax}\!\big(W_{\text{out}}(\mathbf{r}_{t+1})\,\mathbf{r}_{t+1}\big)`,
        caption: 'Attention-enhanced reservoir: the readout itself is a learned function of the state.',
      },
    ],
    tags: ['Reservoir computing', 'Language models', 'PyTorch', 'Dynamical systems'],
    status: 'Published',
    featured: true,
    links: [
      { label: 'Paper (PR Applied)', href: 'https://doi.org/10.1103/sd11-x3ny' },
      { label: 'arXiv', href: 'https://arxiv.org/abs/2507.15779' },
      gh('Shakespeare_Res'),
      { label: 'LAERC', href: 'https://github.com/fekoester/LAERC' },
    ],
  },
  {
    slug: 'attention-enhanced-reservoir',
    title: 'Attention-Enhanced Reservoir Computing',
    eyebrow: 'Reservoir computing',
    category: 'Research',
    year: '2023–2025',
    summary:
      'Replace the static linear readout of a reservoir computer with a small attention mechanism. Smaller reservoirs predict chaotic systems better, and one trained model can represent several attractors at once.',
    description: [
      'In standard reservoir computing the output is a fixed linear map of the reservoir state. The attention-enhanced reservoir computer (AERC) makes that map state-dependent: a small network looks at the current reservoir state and produces the readout weights. The reservoir stays fixed.',
      'In Physical Review Applied (2024) this improved closed-loop prediction of chaotic systems, especially for small photonic (delay-based laser) reservoirs. The follow-up preprint shows that a single AERC with one set of trained weights can reproduce several different chaotic systems (Lorenz, Rössler, Hénon, Duffing, Mackey–Glass) and switch between their attractors without retraining.',
      'AERes is the PyTorch library: ESN reservoir, ridge / attention / node-trajectory-attention readouts, closed-loop forecasting and six chaotic benchmark systems.',
    ],
    equations: [
      {
        tex: String.raw`\hat{\mathbf{y}}_t = W_{\text{out}}\,\mathbf{r}_t \quad\longrightarrow\quad \hat{\mathbf{y}}_t = W_{\text{att}}(\mathbf{r}_t)\,\mathbf{r}_t`,
        caption: 'From a static to a state-dependent readout.',
      },
    ],
    tags: ['Reservoir computing', 'Attention', 'Chaotic systems', 'Photonics'],
    status: 'Published',
    featured: true,
    links: [
      { label: 'Paper (PR Applied)', href: 'https://doi.org/10.1103/PhysRevApplied.22.014039' },
      { label: 'Multi-system preprint', href: 'https://arxiv.org/abs/2505.05852' },
      { label: 'AERes library', href: 'https://github.com/fekoester/AERes' },
    ],
  },
  {
    slug: 'master-memory-function',
    title: 'Master Memory Function',
    eyebrow: 'Theory of delay reservoirs',
    category: 'Research',
    year: '2021–2024',
    summary:
      'A single universal function that gives the linear memory capacity of a whole class of delay-based reservoir computers from their linearisation, with no simulation needed.',
    description: [
      'Delay-based reservoirs use one nonlinear node with delayed feedback; the N virtual nodes are time-multiplexed along the delay line. Their memory capacity depends on many parameters, which normally means sweeping a simulation.',
      'For reservoirs with single-variable dynamics and small inputs, the linearised system is characterised by a few numbers. The master memory function computes the linear memory capacity directly from them, so the expensive part can be done once and reused. It also applies to systems whose dynamical model is unknown.',
      'The MMF repository has a C++ core and a Python package. MC_calc computes the full nonlinear information processing capacity (Dambre et al. 2012) from recorded reservoir states, with a χ² significance threshold.',
    ],
    equations: [
      {
        tex: String.raw`\mathrm{MC} = \sum_{k=1}^{\infty} \mathrm{MC}_k,\qquad \mathrm{MC}_k = \frac{\operatorname{cov}^2\!\big(u_{t-k},\, \hat{u}_{t-k}\big)}{\operatorname{var}(u)\,\operatorname{var}(\hat{u}_{t-k})}`,
        caption: 'Linear memory capacity: how well a linear readout recalls the input k steps back.',
      },
      {
        tex: String.raw`\dot{x}(t) = -a\,x(t) + b\,x(t-\tau) + \gamma\, J(t)`,
        caption: 'Linearised single-variable delay reservoir.',
      },
    ],
    tags: ['Delay systems', 'Memory capacity', 'C++', 'Python'],
    status: 'Published',
    featured: true,
    links: [
      { label: 'Paper (IEEE TNNLS)', href: 'https://doi.org/10.1109/TNNLS.2022.3220532' },
      { label: 'arXiv', href: 'https://arxiv.org/abs/2108.12643' },
      gh('MMF'),
      { label: 'MC_calc', href: 'https://github.com/fekoester/MC_calc' },
    ],
  },
  {
    slug: 'adaptive-sensing',
    title: 'Adaptive-Sensing Reservoir Computing',
    eyebrow: 'Learning where to look',
    category: 'Research',
    year: '2025–2026',
    summary:
      'Use a continuous field (a 2-D diffusion or wave PDE) as the reservoir and learn where to measure it: moving query points instead of a fixed sensor grid.',
    description: [
      'A physical reservoir does not have discrete nodes; it is a field. Which points you read out matters as much as the readout weights. ASAERC drives a 2-D diffusion/wave PDE with a time series and compares three readouts: linear on a fixed grid, static attention, and adaptive sensing where the measurement locations themselves move as a function of the state.',
      'Evaluated on eight chaotic systems and maps, with direct N-step forecasting and closed-loop valid prediction time.',
    ],
    tags: ['PDE reservoirs', 'Sensing', 'Attention', 'Chaotic systems'],
    status: 'Research in progress',
    links: [gh('ASAERC')],
  },
  {
    slug: 'echomario',
    title: 'EchoMario',
    eyebrow: 'World models for control',
    category: 'Research',
    year: '2026',
    summary:
      'A Super Mario World player that imagines the future with a learned transformer world model, plans 4 s ahead every 0.13 s, and improves on levels it has never seen by learning from its own attempts.',
    description: [
      'Imitation students reach 0.13–0.19 mean progress on held-out Super Mario World levels; the same students with an emulator lookahead reach 0.59. EchoMario asks for that lookahead without the emulator: model-predictive control inside a learned, object-centric world model (a 6-layer transformer with 5.3M weights) that reads the game’s objects and terrain from RAM.',
      'Every decision it imagines 128 button plans 30 decisions ahead in one GPU batch, plays the first button of the best plan and plans again. Things it has (almost) never seen count as dangerous, and after each attempt at a level the world model is fine-tuned on its own play, never on a teacher’s play of those levels. The project started with frozen echo-state reservoirs as policy memory on an original toy platformer.',
    ],
    equations: [
      { tex: String.raw`V = \tilde g\, s - 20\,P_{\text{dead}} + 5\,P_{\text{goal}}`, caption: 'Value of an imagined plan: ground gained (capped at 27 tiles) times predicted survival, minus a death penalty, plus a goal bonus.' },
    ],
    caveats: [
      'Research in progress, on one fold: 16 held-out levels × 2 start points, one play per attempt, and one play of the same player varies by up to about 0.05. The best player (0.444) is still well below the same planner with the real game as its model (0.590), and on six levels it stalls at the same obstacle in every attempt.',
      'The reservoir parts have no established advantage: as a world model a fixed reservoir with a linear readout reaches 0.112, and on the toy game it beats simple baselines on one stage only.',
    ],
    tags: ['World models', 'Transformers', 'Model-predictive control', 'Super Mario World', 'Reservoir computing'],
    status: 'Research in progress',
    featured: true,
    links: [gh('EchoMario'), { label: 'v0.4.0 release + video', href: 'https://github.com/fekoester/EchoMario/releases/tag/v0.4.0' }],
  },
  {
    slug: 'causal-convolution-transformer',
    title: 'Causal Convolution Transformer',
    eyebrow: 'Architecture experiment',
    category: 'Experiment',
    year: '2026',
    summary:
      'A compact GPT with a causal-convolution residual branch in every block, giving each layer a cheap local-context path next to attention. Includes an ablation against the plain transformer.',
    description: [
      'Attention is good at long-range lookups but spends capacity on local patterns that a short causal convolution gets almost for free. CCT adds a causal convolution branch to the residual stream of every block.',
      'Full train / resume / validate / sample pipeline for Tiny Shakespeare, any text file, or OpenWebText.',
    ],
    tags: ['Transformers', 'Language models', 'PyTorch'],
    status: 'Done',
    links: [gh('Causal-Convolution-Transformer-CCT')],
  },
  {
    slug: 'ctm-cifar',
    title: 'Continuous Thought Machines on CIFAR',
    eyebrow: 'Reimplementation',
    category: 'Experiment',
    year: '2026',
    summary:
      'A reimplementation of Sakana AI’s Continuous Thought Machine for CIFAR-10/100 with a z-residual, normalised synchronisation, four tick losses, adaptive halting and a CNN baseline.',
    description: [
      'Continuous Thought Machines use neuron-level temporal dynamics and the synchronisation between neurons as the representation. This repo rebuilds the model for CIFAR and tests several design choices: tick-wise losses, evaluation rules, and adaptive halting.',
    ],
    tags: ['Neural dynamics', 'Vision', 'PyTorch'],
    status: 'Done',
    links: [gh('ctm-cifar-bench')],
  },
  {
    slug: 'fhn-mnist',
    title: 'FitzHugh–Nagumo Networks',
    eyebrow: 'Neuron models that learn',
    category: 'Experiment',
    year: '2025',
    summary:
      'A dense recurrent network of FitzHugh–Nagumo neurons classifying MNIST and Fashion-MNIST, trained by backpropagation through time and by local three-factor plasticity.',
    description: [
      'A test of how far an excitable, biophysically motivated neuron model can be pushed as a learning substrate, and how gradient training compares with local learning rules.',
    ],
    equations: [
      {
        tex: String.raw`\dot v = v - \tfrac{v^3}{3} - w + I_{\text{ext}} + \textstyle\sum_j W_{ij}\, s(v_j),\qquad \tau\dot w = v + a - b w`,
      },
    ],
    tags: ['Excitable systems', 'Plasticity', 'BPTT'],
    status: 'Done',
    links: [gh('FHN_MNIST')],
  },
  {
    slug: 'gfx1010-rocblas',
    title: 'Tuned rocBLAS for the RX 5700',
    eyebrow: 'GPU tooling',
    category: 'Software',
    year: '2026',
    summary:
      'RDNA1 cards (gfx1010) fall back to slow generic GEMM kernels in current ROCm PyTorch builds. This rebuilds tuned kernels so fp32 training gets roughly 50–70% faster.',
    description: [
      'AMD’s TheRock PyTorch builds run on the RX 5700 / 5700 XT, but rocBLAS has no tuned GEMM solutions for gfx1010, so matrix multiplies use fallback kernels. This project rebuilds rocBLAS with the navi21 tuned kernels retargeted to gfx1010.',
      'Measured on an RX 5700: about 7.2–7.9 TFLOPS fp32 and 15+ TFLOPS fp16 for large GEMMs. Released as a drop-in build with instructions.',
    ],
    tags: ['ROCm', 'rocBLAS', 'PyTorch', 'GPU'],
    status: 'Live',
    featured: true,
    links: [gh('gfx1010-tuned-rocblas'), { label: 'Releases', href: 'https://github.com/fekoester/gfx1010-tuned-rocblas/releases' }],
  },
  {
    slug: 'power-forecast-mlops',
    title: 'PowerForecastMLOps',
    eyebrow: 'Live forecasting',
    category: 'Software',
    year: '2026',
    summary:
      'An end-to-end forecasting system for California (CAISO) electricity demand: data validation, walk-forward backtests of LightGBM, MLP and an echo-state network, conformal intervals, and a daily-updated public dashboard.',
    description: [
      'Hourly demand from the EIA and weather from Open-Meteo are validated, turned into forecast-safe features and fed to several models, which are compared in walk-forward backtests.',
      'A daily GitHub Actions job produces next-24-hour forecasts with conformal prediction intervals, monitors errors, and redeploys the dashboard.',
    ],
    tags: ['MLOps', 'Time series', 'Conformal prediction', 'GitHub Actions'],
    status: 'Live',
    links: [
      { label: 'Live dashboard', href: 'https://fekoester.github.io/PowerForecastMLOps/' },
      gh('PowerForecastMLOps'),
    ],
  },
  {
    slug: 'paperforge',
    title: 'PaperForge',
    eyebrow: 'LLM tooling',
    category: 'Software',
    year: '2026',
    summary:
      'An early pipeline that turns technical PDFs into structured, evidence-checked knowledge cards: every extracted claim must be backed by a verbatim quote from the page.',
    description: [
      'Implemented so far: page-level PDF text extraction, LLM card extraction, verification of evidence quotes against the source, and a CLI.',
    ],
    tags: ['LLMs', 'RAG', 'Document processing'],
    status: 'Active',
    links: [gh('PaperForge')],
  },
  {
    slug: 'primordial-particle-system',
    title: 'Primordial Particle System',
    eyebrow: 'Emergence',
    category: 'Simulation',
    year: '2026',
    summary:
      'A fast C++ implementation of the Primordial Particle System (Schmickl et al., 2016): cell-like structures that grow and divide emerge from a one-line motion law.',
    description: [
      'Each particle turns by a fixed angle plus a term proportional to how many neighbours it has, signed by which side they are on. That is all, and it produces spores, cells and division.',
      'Header-only core, SFML viewer, headless runs at roughly 2.3 million particle-steps per second.',
    ],
    equations: [
      {
        tex: String.raw`\Delta\phi_i = \alpha + \beta\, N_i\, \operatorname{sign}\!\big(R_i - L_i\big)`,
        caption: 'N = neighbours within radius, R/L = neighbours to the right/left.',
      },
    ],
    tags: ['C++17', 'Artificial life', 'SFML'],
    status: 'Done',
    links: [gh('PPS')],
  },
  {
    slug: 'oscillator-networks',
    title: 'Coupled Oscillator Networks',
    eyebrow: 'Synchronisation',
    category: 'Simulation',
    year: '2017 / 2026',
    summary:
      'Networks of SNIPER (active rotator) oscillators with Pyragas delayed feedback, integrated with RK4, with topology sweeps and the Kuramoto order parameter.',
    description: [
      'A header-only C++17 integrator for coupled phase oscillators near a saddle-node-on-invariant-circle bifurcation, with delayed feedback control. Original code from 2017, rewritten in 2026.',
    ],
    equations: [
      {
        tex: String.raw`\dot x_i = x_i(1-r_i^2) + y_i(x_i-b_i) + \varepsilon\sum_j A_{ij}(x_j-x_i) + \kappa\big(x_i(t-\tau)-x_i(t)\big)`,
        caption: 'Active rotator in Cartesian coordinates (ẏ is analogous), diffusive coupling and Pyragas delayed feedback.',
      },
      {
        tex: String.raw`\dot\varphi = b - \cos\varphi \;\;(r=1):\qquad |b|<1 \text{ excitable},\quad |b|>1:\; T = \frac{2\pi}{\sqrt{b^2-1}}`,
        caption: 'On the limit cycle: excitable below the SNIPER bifurcation at |b| = 1, oscillating above it with a diverging period.',
      },
      {
        tex: String.raw`R = \Big|\frac{1}{N}\sum_{j=1}^{N} e^{i\varphi_j}\Big|,\qquad \varphi_j = \operatorname{atan2}(y_j, x_j)`,
        caption: 'Kuramoto order parameter. SNIPER oscillators linger near φ = 0, so even incoherent networks give R ≈ 0.3.',
      },
    ],
    tags: ['C++17', 'Nonlinear dynamics', 'Delay systems'],
    status: 'Done',
    links: [gh('Oscillator-Network-Simulation')],
  },
  {
    slug: 'neat',
    title: 'NEAT in Modern C++',
    eyebrow: 'Neuroevolution',
    category: 'Simulation',
    year: '2017 / 2026',
    summary:
      'From-scratch NeuroEvolution of Augmenting Topologies (Stanley & Miikkulainen, 2002): XOR, cart-pole, double-pole balancing and a dodge game, with deterministic multithreaded training.',
    description: ['Started in 2017, rewritten as NEAT 2.0 in 2026 with an SFML viewer.'],
    tags: ['C++17', 'Evolutionary algorithms'],
    status: 'Done',
    links: [gh('NEAT-Implementation')],
  },
  {
    slug: 'multiplexed-networks',
    title: 'Multiplexed Neural Networks',
    eyebrow: 'Hypernetworks',
    category: 'Experiment',
    year: '2026',
    summary:
      'Header-only C++17: a control network’s activations set the main network’s weights per sample. Exact backprop with finite-difference checks, benchmarked against same-size MLPs.',
    description: [
      'Multiplicative interactions let a network change its function depending on context. Tested on a context-gated task and UCI letter recognition.',
    ],
    tags: ['C++17', 'Hypernetworks', 'Backprop'],
    status: 'Done',
    links: [gh('Multiplexed-Neural-Networks')],
  },
  {
    slug: 'world-generation',
    title: 'PWG: Procedural World Generation',
    eyebrow: 'Simulation sandbox',
    category: 'Simulation',
    year: '2017 / 2026',
    summary:
      'A Dwarf-Fortress-style world generator in C++17: seeded continents from layered noise, rivers, climate and biomes, then civilisations that found towns and spread over decades of history.',
    description: [
      'PWG builds a continent from layered noise, carves oceans, mountains and rivers, derives temperature and moisture, assigns biomes, and then lets a handful of civilisations settle and expand. Every world is reproducible from its seed and can be exported.',
    ],
    tags: ['C++17', 'Procedural generation', 'Worldbuilding', 'SFML'],
    status: 'Done',
    links: [gh('PWG')],
  },
  {
    slug: 'world-simulation',
    title: 'World-Simulation: Evolving Artificial Life',
    eyebrow: 'Artificial life',
    category: 'Simulation',
    year: '2017 / 2026',
    summary:
      'Organisms with their own neural-network brains find food, keep their body temperature in range, fight and breed on a Perlin-noise island; brains and bodies evolve by inheritance with mutation.',
    description: [
      'Every organism carries a small neural network and a body (size, colour, heat production, heat loss). Offspring inherit both with mutations, so behaviour and physiology evolve together under the pressure of food, temperature and competition.',
    ],
    tags: ['C++17', 'Artificial life', 'Neuroevolution', 'SFML'],
    status: 'Done',
    links: [gh('World-Simulation')],
  },
  {
    slug: 'ant-simulation',
    title: 'Ant-Simulation: Pheromone Foraging',
    eyebrow: 'Swarm intelligence',
    category: 'Simulation',
    year: '2017 / 2026',
    summary:
      'An ant colony that forages with pheromone trails: searching ants random-walk, successful ants lay trails home and outward, and the colony recruits along them. Trails deliver 30–44 % more food than a random walk on every seed, 38 % on average.',
    description: [
      'Ants leave the nest and search; when they find food they carry it home, laying pheromone on both legs of the trip, and other ants follow the trail. A control run with pheromones switched off measures what the trails are actually worth.',
    ],
    tags: ['C++17', 'Agent-based simulation', 'Swarm intelligence', 'SFML'],
    status: 'Done',
    links: [gh('Ant-Simulation')],
  },
  {
    slug: 'laerc',
    title: 'LAERC: A Reservoir Language Model',
    eyebrow: 'Efficient language models',
    category: 'Research',
    year: '2025–2026',
    summary:
      'A language model built from frozen random reservoirs and learned, content-dependent readouts instead of self-attention, trained with GPT-2 tokens and compared against a GPT of the same width and depth.',
    description: [
      'Each LAERC layer pairs a fixed random recurrent network, which carries the context as a fading memory, with a learned MLP and gate that decide token by token what to take from that state. No gradients flow through the reservoirs. It scales the idea of the reservoir-language-model paper to layered models on Tiny Shakespeare and OpenWebText.',
    ],
    tags: ['Reservoir computing', 'Language models', 'PyTorch', 'GPT-2 tokens'],
    status: 'Research in progress',
    links: [gh('LAERC'), { label: 'Related paper', href: 'https://doi.org/10.1103/sd11-x3ny' }],
  },
  {
    slug: 'mc-calc',
    title: 'MC_calc: Information Processing Capacity',
    eyebrow: 'Reservoir computing',
    category: 'Software',
    year: '2020 / 2026',
    summary:
      'Compute the nonlinear memory capacity (information processing capacity, Dambre et al. 2012) of any reservoir computer from its recorded states: a C++ program and an equivalent NumPy package.',
    description: [
      'Drive a reservoir with i.i.d. inputs, record its states, and MC_calc measures how much of every Legendre-polynomial target of past inputs a linear readout can reconstruct. The capacities add up to at most the number of nodes, which turns "how good is this reservoir" into an itemised budget by degree and delay.',
    ],
    tags: ['Reservoir computing', 'Memory capacity', 'C++', 'NumPy'],
    status: 'Published',
    links: [gh('MC_calc'), { label: 'Paper (Nanophotonics)', href: 'https://doi.org/10.1515/nanoph-2022-0415' }],
  },
  {
    slug: 'mario-reservoir',
    title: 'mario-reservoir',
    eyebrow: 'Reservoirs for control',
    category: 'Research',
    year: '2026',
    summary:
      'Reservoir-computing agents for Super Mario World (SNES, stable-retro): a frozen 3000-neuron echo state network with a ridge-regression readout, trained only on a look-ahead teacher’s labels, finishes Yoshi’s Island 2.',
    description: [
      'The reservoir turns the RAM tile grid around Mario into a rich dynamical state; only a linear readout is fitted, in closed form, to the actions of a planning teacher. There is no reward and no backpropagation, yet the agent completes a real SNES level on its own.',
      'The preprint (arXiv:2612.21265) reports the full picture with its floor: on seven training levels the best variant reaches 38 ± 6 % of a level over five random reservoirs (best 48 %), on par with a bunny-hopping baseline (35 %). The reservoir’s benefit appears to come from its fading memory rather than its recurrent connections, and the agent does not transfer to held-out levels.',
    ],
    tags: ['Reservoir computing', 'Imitation learning', 'Super Mario World', 'stable-retro'],
    status: 'Published',
    links: [gh('mario-reservoir'), { label: 'arXiv', href: 'https://arxiv.org/abs/2612.21265' }],
  },
  {
    slug: 'latent-class-priors',
    title: 'Word-Class Priors for LM Embeddings',
    eyebrow: 'A complete negative result',
    category: 'Experiment',
    year: '2026',
    summary:
      'Does giving each token a vector shared with its distributional word class help a language model? Clean gains with controls on toy worlds and TinyStories, a constant 1.24× parameter multiplier, and a negative first result on FineWeb.',
    description: [
      'The project followed one question through four settings: synthetic fact worlds, TinyStories at the word level, TinyStories with BPE and full controls, and FineWeb with GPT-2 tokens. Random classes of the same size give nothing, so the gain is semantic; shrinking word tables toward class vectors works as empirical Bayes predicts; but on FineWeb a class-bigram table hurt exactly where it was meant to help. The project is stopped and fully documented.',
    ],
    tags: ['Language models', 'Embeddings', 'Empirical Bayes', 'Negative results'],
    status: 'Done',
    links: [gh('latent-class-priors-lm')],
  },
  {
    slug: 'quant-crypto',
    title: 'Walk-Forward Crypto Forecasting',
    eyebrow: 'Kaggle: G-Research',
    category: 'Experiment',
    year: '2026',
    summary:
      'Short-horizon return forecasting for 14 cryptocurrencies on Kaggle’s G-Research data with honest chronological validation: a naive baseline, rolling ridge regressions and a global PyTorch MLP with asset embeddings.',
    description: [
      'Markets punish leakage. Every model here is evaluated walk-forward on chronological folds with the competition’s weighted Pearson correlation, and the best model, a global MLP, is compared against a naive baseline on exactly the same folds.',
    ],
    tags: ['Time series', 'Kaggle', 'Ridge regression', 'PyTorch'],
    status: 'Done',
    links: [gh('QuantCryptoKaggle')],
  },
];

// Media, key facts, figures and the live demo of every project live in showcase.ts (by slug).
export const projects: ShowcasedProject[] = base.map((p) => ({
  ...p,
  ...showcase[p.slug],
  cover: `/media/${p.slug}/cover.webp`,
  coverSmall: `/media/${p.slug}/cover-640.webp`,
}));

export const categories: Category[] = ['Research', 'Software', 'Experiment', 'Simulation'];
export const featuredProjects = projects.filter((p) => p.featured);
