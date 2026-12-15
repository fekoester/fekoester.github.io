// Newest first. Add an entry whenever something significant happens
// (paper accepted, preprint posted, release, new public project).
export type Update = { date: string; text: string; href?: string };

export const updates: Update[] = [
  {
    date: '2026-12',
    text: 'Preprint on arXiv: “Reservoir computing plays Super Mario World”, a frozen echo state network trained only by imitating a save-state planner, with baselines, five random reservoirs per variant and an honest look at what does not transfer.',
    href: 'https://arxiv.org/abs/2612.21265',
  },
  {
    date: '2026-12',
    text: 'The physics of LLM training, tested: a small GPT on a language with exactly known probabilities. The exposure law holds, no data reweighting wins, Muon travels the same learning path faster, and momentum is inertia. Code, logs and every figure are public.',
    href: '/projects/llm-training-dynamics/',
  },
  {
    date: '2026-12',
    text: 'A short Japanese overview page (日本語), and a "Cite this work" block with BibTeX on every project page backed by a paper.',
    href: '/ja/',
  },
  {
    date: '2026-12',
    text: 'New live demo: a fixed random reservoir with an attention-enhanced readout writes Shakespeare in your browser, trained offline on the complete works.',
    href: '/projects/reservoir-language-model/',
  },
  {
    date: '2026-12',
    text: 'EchoMario 0.4: a Super Mario World player that plans inside a learned transformer world model and gets better on levels it has never seen by learning from its own attempts (0.27 → 0.44 mean progress, against a flat control).',
    href: '/projects/echomario/',
  },
  {
    date: '2026-12',
    text: 'Every project now has a full write-up: the question, the method with its math, results, limitations and how to reproduce it. Seven new project pages, including a fully documented negative result on word-class priors for language models.',
    href: '/projects/latent-class-priors/',
  },
  {
    date: '2026-11',
    text: 'Project pages rebuilt: real figures and video loops from every repository, and 14 live demos that run in the browser.',
    href: '/projects/',
  },
  {
    date: '2026-11',
    text: 'Working notes online: an action principle for transformer training, and why data reweighting is zero-sum.',
    href: '/projects/llm-training-dynamics/',
  },
  {
    date: '2026-11',
    text: 'This site goes live: publications, research projects and open code in one place.',
  },
  {
    date: '2026-11',
    text: 'Released tuned rocBLAS kernels for RX 5700 (gfx1010): 50–70% faster fp32 training with ROCm PyTorch.',
    href: '/projects/gfx1010-rocblas/',
  },
  {
    date: '2026-08',
    text: '“Reservoir computing as a language model” published in Physical Review Applied.',
    href: 'https://doi.org/10.1103/sd11-x3ny',
  },
  {
    date: '2025-05',
    text: 'Preprint: one attention-enhanced reservoir that learns several chaotic attractors at once.',
    href: 'https://arxiv.org/abs/2505.05852',
  },
];
