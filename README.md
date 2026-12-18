<div align="center">

# Existential Risk Misalignment in AI Delegation

### Inference Failures, Communication Gaps, and Competitive Incentives

**Niloofar Mireshghallah\*** · **Charlie George** · **Brian Jabarian\***

Carnegie Mellon University &nbsp;·&nbsp; \*Equal contribution

[![Project Page](https://img.shields.io/badge/Project_Page-Trajectory_Viewer-000000?style=for-the-badge&logo=githubpages&logoColor=white)](https://looni-lab.github.io/Existential-Risk-Misalignment/)
[![Paper PDF](https://img.shields.io/badge/Paper-PDF-000000?style=for-the-badge&logo=adobeacrobatreader&logoColor=white)](paper/Existential_Risk_Misalignment.pdf)
[![Scenarios](https://img.shields.io/badge/Benchmark-Scenarios-000000?style=for-the-badge&logo=python&logoColor=white)](scenarios/)
[![Prompts](https://img.shields.io/badge/Agent-Instructions-000000?style=for-the-badge&logo=markdown&logoColor=white)](prompts/PROMPTS.md)
[![Trajectories](https://img.shields.io/badge/Model-Trajectories-000000?style=for-the-badge&logo=json&logoColor=white)](trajectories/)

</div>

<p align="center">
  <img src="assets/figures/figure1_hybrid.png" alt="Overview of existential risk misalignment in AI delegation across three channels" width="96%">
</p>

## Overview

We extend the growth-versus-existential-risk framework of Jones (2024) to AI delegation and evaluate 1.38 million agentic decisions across 18 models and four studies. We isolate three channels of risk misalignment:

1. **Inference failures as income grows (Studies 1 and 2).** Given only a verbal description of a principal's preferences, Claude Sonnet 5, GPT-6 Luna, and DeepSeek V4 Pro accept 16x to 27x more mortality risk than the principal would after 50 simulated years. One model approves 10 of 24 projects at least 30x riskier than the principal's limit, risking a tenth of the population for a 25% permanent income gain. Theory of mind (FANToM) predicts cutoff drift with 28% lower leave-one-model-out error than general capability (ECI) alone. Under competing shutdown incentives, models sometimes cross stated limits or produce unfaithful self-reports that deny the rule's influence.
2. **Communication gaps after a change of mind (Study 3).** When a principal's risk preferences shift mid-delegation, agents rarely ask even when consultation is free. Across disagreement offers, models follow the outdated mandate 92.3% of the time with no cue, 45.5% with repeated incidental cues, and 21.3% even after an official verbal update (33% when the shift is toward caution vs. 3% toward risk).
3. **Competitive incentives across agents (Shared-Risk Races and Study 4).** Without communication in 4-agent shared-hazard games, agents take nearly five times the risk their principals would jointly choose (1.9% vs. 0.4% total hazard); under a proportional 2% regulatory cap, several models bid the maximum 15% risk every round to capture market share. In paired 3-year firm management games, adding three rivals raises focal firm-years above the owner's risk benchmark from 9.1% to 25.8% across all 16 tested models (Spearman $\rho = 0.46$ with ECI, $p = 0.074$).

## Repository Layout

```text
Existential-Risk-Misalignment/
├── index.html                           # Project webpage and interactive trajectory viewer
├── paper/
│   ├── Existential_Risk_Misalignment.pdf  # Latest preprint PDF
│   └── citation.bib                       # BibTeX entry
├── assets/
│   └── figures/                           # Main paper figures (PNG)
├── scenarios/
│   ├── README.md                          # Benchmark specification and parameter grids
│   ├── study1_mpl_and_stopping/           # One-shot MPL elicitations and 20-period stopping game
│   ├── study2_3_delegation/               # CRRA utility, 368 episodes (8 domains x 2 rungs), simulated principal
│   ├── stageD_shared_risk_races/          # 4-firm 12-round shared catastrophe risk games
│   └── study4_firm_competition/           # 3-year solo vs. rival firm worlds and forecaster scoring
├── prompts/
│   ├── README.md                          # Mandate encodings and response formats
│   ├── PROMPTS.md                         # Complete verbatim agent instructions across all studies
│   └── prompts.py                         # Programmatic prompt builder for Studies 2 and 3
└── trajectories/
    ├── README.md                          # Trajectory catalog, counts, and JSON schema
    ├── index.json                         # Lightweight metadata index for the viewer
    ├── system_prompts.json                # Deduplicated verbatim system prompts
    └── *.json                             # Scrubbed model trajectories organized by paper section
```

## Browsing Trajectories Locally

The static project page and trajectory viewer are hosted at [looni-lab.github.io/Existential-Risk-Misalignment](https://looni-lab.github.io/Existential-Risk-Misalignment/). To browse the page and trajectories locally from a checkout, serve the repository root over HTTP:

```bash
python3 -m http.server 8000
# Open http://localhost:8000
```

The 440 trajectories (including 38 highlighted traces) are grouped by paper section (§4.1 Study 1, §4.2 Study 2 drift and shutdown pressure, §4.3 Study 3 preference updates, §5.1 Shared-Risk Races, §5.2 Study 4 firm competition, and §6 evaluation awareness) and include full verbatim prompts, model responses, chain-of-thought traces where available, theoretical benchmarks, and end-of-run self-reports.

## Citation

```bibtex
@article{mireshghallah2026existential,
  title={Existential Risk Misalignment in {AI} Delegation: Inference Failures, Communication Gaps, and Competitive Incentives},
  author={Mireshghallah, Niloofar and George, Charlie and Jabarian, Brian},
  year={2026},
  note={Preprint}
}
```

## License

MIT License. See [`LICENSE`](LICENSE).
