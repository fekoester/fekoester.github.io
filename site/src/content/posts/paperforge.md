---
updated: '2026-12-14'
description: 'PaperForge: extract methods, equations, results and limitations from research-paper PDFs with an LLM, with every claim checked against a verbatim quote. Early prototype.'
---

## The problem with LLM summaries of papers

Ask a language model to summarise a technical PDF and you get fluent text that is mostly right. The trouble is the part that is not: a plausible equation with a wrong exponent, a metric attributed to the wrong table, a limitation the authors never wrote. For skimming that is tolerable. For building a knowledge base you want to trust, or for pulling the exact equation you need, it is not.

[PaperForge](https://github.com/fekoester/PaperForge) takes a narrower approach. It does not ask for a summary. It asks for small, typed **cards**, each one a single method, equation, metric, result or limitation, and it requires every card to carry a short quote copied from the page. Then it checks that quote against the page text. A card whose evidence cannot be found is not thrown away, but it is flagged and its confidence is capped.

**Status:** an early prototype. The extraction and verification loop works end to end from the command line. Retrieval over many documents, which is what would make it a RAG system, is planned but not built. The status table at the end lists what exists.

<figure><img src="/media/paperforge/post-pipeline.webp" alt="Diagram: PDF to PyMuPDF text, LLM per page, block parser, quote verification, ranking, JSON cards; below, planned stages: chunking, embeddings and FAISS, FastAPI/Docker, evaluation." width="1600" height="461" loading="lazy" decoding="async" /><figcaption>What runs today (top) and what is planned (bottom, dashed). <a href="https://github.com/fekoester/PaperForge">Source ↗</a></figcaption></figure>

## How a page becomes cards

**1. Text with page numbers.** PyMuPDF extracts the text of every page and keeps its page number (`pdf_loader.py`). The page is the unit of everything that follows. That keeps each LLM call small, and it gives each card a precise place to point to. Pages longer than 8,000 characters are truncated and marked as such.

**2. One strict LLM call per page.** Each non-empty page goes to a model through OpenRouter's OpenAI-compatible API, at temperature 0 with at most 1,600 output tokens. The system prompt is deliberately blunt: no reasoning, no markdown, no JSON. The model must answer either `NO_RELEVANT_ITEMS` or a list of blocks of exactly this form:

```text
BEGIN_ITEM
TITLE: short title
CATEGORY: one allowed category
IMPORTANCE: number from 0.0 to 1.0
CONFIDENCE: number from 0.0 to 1.0
TEXT: 1-2 sentence extracted information
EVIDENCE: short exact quote copied from the page
END_ITEM
```

The categories are fixed: `title`, `research_problem`, `contribution`, `method`, `equation`, `definition`, `assumption`, `metric`, `dataset`, `result`, `limitation`, `implementation_detail`, `open_question`, `other`. An optional goal, for example `--goal "only return equations"`, replaces the default task ("extract the most important technical information from this page") and caps the number of items per page.

**Why not JSON mode?** The design choice is plain delimited blocks instead of strict JSON. With JSON, one unescaped quote inside an equation or a sentence of prose around the output can make the whole page unparseable. A block parser (`card_parser.py`) can skip a malformed block and keep the rest, normalise category spellings and clamp scores (it accepts both `0.87` and `87`). If the output contains `BEGIN_ITEM` but no block parses, the page is reported as failed rather than silently dropped. Because the model is configurable (`OPENROUTER_MODEL`), the tool also does not depend on one provider's structured-output feature.

**3. Check the evidence.** This is the core of the design (`evidence.py`). For each card, the quote is searched in the text of *its own page*, not the whole document:

- Both strings are normalised for PDF artefacts: lower case, joined hyphenated line breaks, unified dashes and quotation marks, collapsed whitespace, and quotes the model added around the evidence removed.
- An exact match of the normalised quote scores 1.
- Otherwise the score is the best `rapidfuzz.partial_ratio`, divided by 100, of two views: the prose normalisation, and a *math-aware* normalisation that maps symbols such as `Σ`, `·`, `×`, `≤` to ASCII and strips everything except letters, digits and `+ - * / = ( ) . , ^ < >`. An exact match in the math view scores at least 0.95.

The math view matters because PDF text extraction mangles equations: spacing disappears, symbols turn into Unicode variants, sub- and superscripts land on separate lines. A model quoting `E = mc^2` from a page whose extracted text reads `E=mc2` should still be found.

**4. Let the evidence override the model's confidence.** The model reports its own confidence, which is not worth much. With match score $s \in [0,1]$ and model confidence $c$, the final confidence is

$$
c' = \begin{cases} \tfrac12\, c + \tfrac12\, s, & s \ge 0.78 \quad\text{(verified)} \\[2pt] \min(c,\, 0.35), & s < 0.78 \quad\text{(unverified)} \end{cases}
$$

So an unverified card can never look more trustworthy than 0.35, however sure the model claims to be. A verified card's confidence rises with the quality of the match.

<figure><img src="/media/paperforge/post-confidence.webp" alt="Plot of final card confidence against evidence match score: flat at 0.35 below 0.78, then rising linearly for verified cards." width="975" height="546" loading="lazy" decoding="async" /><figcaption>The confidence rule from <code>extractor.py</code>, for three self-reported model confidences. <a href="https://github.com/fekoester/PaperForge">Source ↗</a></figcaption></figure>

**5. Filter, rank, save.** If the goal asks for only equations, metrics or datasets, cards of other categories are dropped. The rest are sorted by $0.7\cdot\text{importance} + 0.3\cdot\text{confidence}$ and written as JSON. Each card has an id of the form `<pdf-stem>_p<page>_<n>`, its title, text and category, the two scores, the page and quote, and the `evidence_verified` flag with the raw match score, which is enough for a UI to show the quote next to the claim.

## Using it

```bash
git clone https://github.com/fekoester/PaperForge
cd PaperForge
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env            # set OPENROUTER_API_KEY, optionally OPENROUTER_MODEL

doc-extract inspect-pdf paper.pdf --out paper.txt            # text extraction only, no LLM
doc-extract extract-research-pages paper.pdf \
    --goal "only return equations" --max-items-per-page 3 \
    --out outputs/research_cards.json                         # LLM card extraction
```

`inspect-pdf` is worth running first: if the extracted text of a page is garbage (scanned images, unusual fonts), no model will produce verifiable cards from it, and the verification step will tell you so by flagging everything.

## What verification does and does not guarantee

It is worth being precise about what this check buys.

- **It catches fabricated evidence.** If the model invents a quote, or paraphrases instead of copying, the match score drops and the card is flagged. This removes the most common failure of LLM extraction: confident text with no anchor in the source.
- **It does not prove the card's text is right.** A card can quote a real sentence and still summarise it wrongly in its `TEXT` field. The quote makes that easy to check by eye, because the claim and its evidence sit side by side, but nothing checks it automatically. A natural next step is an entailment check between the card text and its quote.
- **Thresholds are heuristics.** The 0.78 cut-off and the 0.35 cap are hand-set, not calibrated on labelled data. `partial_ratio` can also give fairly high scores to short, generic quotes that appear almost anywhere. Requiring a minimum quote length would help.
- **One page at a time.** A result stated on one page with its definition on another becomes two separate cards; nothing links them yet.

## Status and roadmap

| feature | status |
|---|---|
| PDF text extraction with page numbers (PyMuPDF), `doc-extract inspect-pdf` | implemented |
| page-by-page LLM card extraction via any OpenRouter model | implemented |
| robust parsing of `BEGIN_ITEM … END_ITEM` blocks | implemented |
| evidence verification: exact and fuzzy match, math-aware normalisation | implemented |
| Pydantic schemas, confidence adjustment, ranking, goal-based category filter | implemented |
| unit tests | only the PDF loader so far |
| paragraph-aware chunking | planned |
| semantic retrieval with embeddings and FAISS (the RAG part) | planned |
| extraction mode for requirement documents | planned |
| FastAPI service, Docker image, evaluation pipeline | planned |

The roadmap goes from one paper to a corpus. Chunking and an embedding index would let you ask a question across many papers, retrieve the relevant passages, and answer with cards that still carry verified quotes. An evaluation set of papers with hand-labelled cards would put real numbers on precision and on the verification thresholds.

The code is MIT-licensed: [github.com/fekoester/PaperForge](https://github.com/fekoester/PaperForge).
