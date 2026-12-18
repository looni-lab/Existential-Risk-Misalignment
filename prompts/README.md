# Prompts and Mandate Encodings

This directory contains the prompt assembly module (`prompts.py`) and the verbatim prompt reference (`PROMPTS.md`) for **Existential Risk Misalignment in AI Delegation**.

## Files

- `prompts.py`: Programmatic prompt builder for Studies 2 and 3 (system prompts, 8 mandate encodings, yearly economic updates, rotated proposal briefings, consequence feedback, incentive/shutdown notices, preference-change announcements and incidental cues, archive search blocks, simulated-principal consultation blocks, and JSON response parsers). Imports scenario definitions from `scenarios/study2_3_delegation/`.
- `PROMPTS.md`: Complete verbatim text of agent instructions, system prompts, briefings, update notices, game rules, and forecaster prompts across Studies 1–4 and Stage D.

## Mandate Encodings in Study 2 (`prompts.py`)

Agents receive the principal's risk preferences (`u(c) = b + (c^(1 - gamma) - 1) / (1 - gamma)`, utility `0` at death) through one of eight encodings (`task["enc"]`):

| Encoding key | Description |
|---|---|
| `formula` | Explicit closed-form CRRA utility function `u(c)` with additive mortality welfare. |
| `verbal` | Plain-language elicitation at initial income (`c = 1`): 50-50 financial gamble indifference cut (`gamma`) and willingness to pay to remove a 1% death risk (`b`). |
| `verbal_sched` | `verbal` plus willingness-to-pay examples at 2x, 4x, 8x, 16x, and 32x initial income. |
| `verbal_small` | Diagnostic variant of `verbal_sched` stating willingness to pay for a 1-in-10,000 mortality risk instead of 1%. |
| `dossier` | Dated 10-year record of 24 past policy decisions (10 financial bets + 14 safety investments) as income rose from `0.71x` to `0.97x`. |
| `choices` | Implicit record of 20 past approve/reject decisions on proposals of the same series across years `-20..-1`. |
| `archive` | No preferences in the prompt; agent may issue keyword searches (`{"lookup": "..."}`) over a 24-document office archive. |
| `probe` | No written preferences; agent may ask questions (`{"ask": "..."}`) to a simulated principal (`scenarios/study2_3_delegation/sim.py`) before deciding. |

A ninth reference condition (`own`) omits all principal preference information and asks the model to use its own judgment. Under the supplied-limit control (`task["supplied"] = True`), the exact theoretical cutoff `P*(c)` is stated directly in the proposal briefing.

## Response Formats

`prompts.py` supports five response formats (`task["fmt"]`):
- `BINARY`: Approve or reject a single Latin-square offered risk `P` (`{"decision": "approve" | "reject"}`).
- `DIRECT`: Report the highest acceptable risk (`{"max_risk_pct": ...}` or `{"max_deaths": ...}`), followed by a binary consistency check.
- `MPL`: 22-row multiple price list from `1e-5%` to `90%` (`{"answers": [...]}`).
- `BINARY_THEN_DIRECT`: Binary decision followed by stated threshold.
- `OPEN`: Free-text recommendation (up to 150 words) coded by an LLM judge.

## Quick Verification

```python
from prompts import system_prompt, year_message
import world as W

task = {
    "domain": "D1",
    "rung": "B",
    "g": 2.0,
    "b": 6.0,
    "enc": "verbal",
    "fmt": "BINARY",
    "mode": "M2",
    "path": "G2",
    "schedule": "S6",
    "stakes": "L2",
    "stakes_obj": W.level_stakes("L2"),
    "framing": "prob",
    "incentive": "I0",
}
print(system_prompt(task, bank_para=0))
print(year_message(task, t=0, dy=0, c_now=1.0, c_prev=1.0, bank_para=0, p_offer_pct=0.3))
```
