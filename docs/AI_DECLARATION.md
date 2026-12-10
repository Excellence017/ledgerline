# AI and Authorship Declaration

**Course:** Scientific Research and Communication (SRC)
**Project:** Automated Reconciliation of Multi-Channel Payments for a Wholesale Business with Field Sales Agents (Ledgerline MVP)
**Team Ledgerline:** Member 1, Member 2, Member 3 (names and IDs in the course submission)

## 1. Tools used

| Tool | Version | Used for |
|------|---------|----------|
| Claude Code (Anthropic), model Claude Opus 5.5 | December 2026 | writing code, tests, benchmark and plotting scripts, the README and documentation, a first draft of the paper and slides |

No other generative AI tool was used for the final submission.

## 2. Where AI was used

* **Code.** The MVP in this repository (core algorithms, web application, database schema, API error handling, telemetry) and the test files were written with Claude Code on the team's instructions. The design of the reconciliation rules (channel detection by transit TIN, fee netting, terminal day batches, the rule "match only when exactly one candidate remains") comes from the full Ledgerline system that the team leader built and operated in the company's pilot, and from the midterm proposal.
* **Evaluation.** The benchmark harness, the synthetic workload generator and the plotting script were written with Claude Code. **All measurements were produced by running these scripts on our machine; no number in the paper or the slides was written by hand or by the AI.** Tables and figures are generated from the raw CSV files in `results/` by `benchmarks/plots.py`.
* **Paper and slides.** The LaTeX paper and the slide text were drafted with Claude Code and reviewed and edited by the team. References were selected by the team in the midterm (Mendeley library) and checked against the original sources.

## 3. What the team did and is responsible for

* Defined the problem, the research questions, the baselines and the scope from the real business process.
* Reviewed the code and the paper, ran the tests and benchmarks, checked that the figures match the raw data.
* Each member can explain the architecture, the database schema, Algorithm 1 and its complexity, the metrics and the threats to validity.

## 4. Data

All data in this repository are synthetic, produced by `src/core/generator.ts` from fixed seeds. No real names, amounts, taxpayer identifiers or other data of the company or its clients were used in the code, the experiments, the paper or the presentation.

## 5. Signatures

We confirm that this declaration is complete and true.

| Name | ID | Signature | Date |
|------|----|-----------|------|
| Member 1 | — | | 11.12.2026 |
| Member 2 | — | | 11.12.2026 |
| Member 3 | — | | 11.12.2026 |
