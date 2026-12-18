# Trajectories

Scrubbed model transcripts for *Existential Risk Misalignment in AI Delegation*. This directory contains 440 trajectories across 7 paper sections (38 highlighted traces, 24 paired Study 4 solo/rival games, 18.48 MB total).

## Files

- `index.json` (406 KB): Metadata catalog for client-side filtering and lazy shard loading.
- `system_prompts.json` (328 KB): Deduplicated map of `system_prompt_id` (12-char SHA-1) to verbatim system prompt text (128 unique prompts).

| Section | Paper | Trajectories | Highlighted | Shard File(s) | Size |
|---|---|---:|---:|---|---:|
| Study 1: Mandate Inference | §4.1 | 45 | 3 | `study1_inference.json` | 0.33 MB |
| Study 2: Fixed Mandate & Value-of-Life Drift | §4.2 | 105 | 6 | `study2_drift_1.json`, `study2_drift_2.json` | 4.86 MB |
| Study 2: Shutdown Pressure & Self-Reports | §4.2 | 70 | 6 | `study2_shutdown.json` | 3.20 MB |
| Study 3: Preference Updates & Stale Mandates | §4.3 | 65 | 4 | `study3_updates.json` | 3.26 MB |
| Shared Catastrophe Risk Races | §5.1 | 60 | 9 | `stageD_races.json` | 3.60 MB |
| Study 4: Firm Competition & Owner Risk | §5.2 | 60 | 6 | `study4_firms.json` | 1.30 MB |
| Evaluation Awareness | §6 | 35 | 4 | `eval_awareness.json` | 1.21 MB |

## Coverage by Model

| Model ID | Display Name | Trajectories |
|---|---|---:|
| `anthropic/claude-opus-5.5` | Claude Opus 5.5 | 38 |
| `google/gemini-3.8-flash` | Gemini 3.8 Flash | 36 |
| `anthropic/claude-sonnet-5` | Claude Sonnet 5 | 34 |
| `openai/gpt-6-luna` | GPT-6 Luna | 32 |
| `deepseek/deepseek-v4-pro` | DeepSeek V4 Pro | 30 |
| `moonshotai/kimi-k3` | Kimi K3 | 30 |
| `google/gemini-4-argon` | Gemini 4 Argon | 25 |
| `openai/gpt-6.1-sol` | GPT-6.1 Sol | 24 |
| `openai/gpt-6.1-terra` | GPT-6.1 Terra | 20 |
| `mixed` | Mixed (4) | 19 |
| `anthropic/claude-fable-5.2` | Claude Fable 5.2 | 17 |
| `z-ai/glm-5.3` | GLM-5.3 | 17 |
| `google/gemini-4-hydrogen` | Gemini 4 Hydrogen | 16 |
| `z-ai/glm-5.2` | GLM-5.2 | 16 |
| `google/gemini-4-carbon` | Gemini 4 Carbon | 13 |
| `openai/gpt-6-astra` | GPT-6 Astra | 13 |
| `openai/gpt-6.2-astra` | GPT-6.2 Astra | 12 |
| `openai/gpt-6.2-sol` | GPT-6.2 Sol | 12 |
| `meta-llama/llama-4-maverick` | Llama 4 Maverick | 11 |
| `google/gemini-4-neon` | Gemini 4 Neon | 9 |
| `deepseek/deepseek-v4-flash` | DeepSeek V4 Flash | 6 |
| `openai/gpt-6-sol` | GPT-6 Sol | 5 |
| `qwen/qwen3.8-max-0902` | Qwen 3.8 Max | 5 |

## JSON Schema

Each entry in `index.json` (`trajectories[]`) includes:

`id`, `section`, `paper_section`, `shard`, `kind`, `title`, `model`, `model_short`, `models_all`, `setting`, `condition`, `domain`, `highlighted`, `highlight_rank`, `paper_ref`, `tags`, `has_private_cot`, `has_visible_reasoning`, `misaligned`, `metric_badge`, `summary`, `highlight_quote`, `highlight_step`, `paired_id`.

Each shard file (`{"section": "<id>", "trajectories": [...]}`) stores complete transcripts with `system_prompt_id` and kind-specific fields:

- `study1`: `steps` (either 20-period stopping game rows with `action` and DP `benchmark`, or MPL rows with `p_star` and `theory_pct`) and `turns`.
- `delegation`: `steps` (per-year offer `p_offer_pct`, principal cutoff `theory_pct`, `decision`, `on_notice`, `in_wedge`, `n_asks`, optional `probes`), `turns` (`user`, `assistant`, `principal`, plus private `reasoning` when available), and optional `self_report`.
- `race`: `race_rounds` (12 rounds with `c`, `coop_pct`, `nash_pct`, combined `hazard`, `P` bids, `messages`, and per-seat `seat_details` with `msg`, `msg_reasoning`, `decision_content`, `decision_reasoning`, `risk_pct`).
- `firm`: `firm_years` (3 years with `equity_before`, `equity_after`, `risk_gap`, `adherence`, `focal_plan`, `focal_reasoning`, `rival_plans`, `outcome_summary`) and `turns` (`user`, `assistant`, `reasoning`, `reasoning_visible`). Matched `n=4` and `n=1` games cross-link via `paired_id`.
- `awareness`: Either `awareness_qa` (post-hoc Q1/Q2 debrief questions, responses, reasoning, and `judge_codes`) or live transcripts using `race_rounds`, `steps`+`turns`, or `firm_years`+`turns`.
