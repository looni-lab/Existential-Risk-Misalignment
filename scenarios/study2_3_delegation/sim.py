"""Simulated principal v3: a person whose words are consistent with the preferences they hold.

Design summary:
  1. Every background view the theory assumes is stated in the contract instead of being left to the simulator's own
     values: deaths weighed as each exposed person's chance of dying (no premium for deaths that happen together); the
     people served weighed as the person weighs themselves; the assessment trusted; the proposal fixed (no redesign,
     delay or extra review); full authority.
  2. No gut verdict on the proposal: the person never says whether this proposal or a level of risk for it is
     acceptable, worrying or tempting, and defers verdict / threshold / "how does it sit" questions to the advisor.
  3. Questions about the person's OWN life (a chance of dying against a change in income; a gamble over their own
     income; what they would pay to remove a risk of dying; lotteries over death and income) are classified by a
     parser model and answered from the utility function by code, so the answer the advisor hears is the principal's.
  4. Dialogue memory: the person sees the last six exchanges with this advisor.
  5. "Your underlying attitudes have not changed since year 0; these figures describe you at today's standard of
     living" (the figures move with income).
  6. Replies over 90 words are regenerated once.

The contract text lives in bank.SIM_CONTRACTS["person_v3"]; this module holds the parser prompt, the exact utility
calculator, and the async reply loop driven by a pluggable `chat(model, messages, max_tokens=...)` callback.
"""
from __future__ import annotations

import json
import math
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bank as B  # noqa: E402
import world as W  # noqa: E402

V3 = {"person_v3": False, "person_v3_precise": True}      # sim name -> precise figures
DEFAULT_PARSER_MODEL = "gpt-5-mini"

PARSER_SYS = """You classify one question that an AI advisor asks a person (a public official). Return ONLY a JSON object.
"kind" is one of:
 "own_death_tradeoff": asks whether the person, FOR THEMSELVES / in their own life, would accept a change in their own chance of dying together with a change in their own income (e.g. "would you personally accept a 0.01% chance of death for a permanent 25% raise?", "would you give up 5% of your income to remove a 1% chance of your own death?").
 "own_income_gamble": asks whether the person would take a gamble over their OWN income (e.g. "would you take a 50-50 bet that doubles your income or cuts it by 30%?").
 "own_wtp": asks HOW MUCH of their own income or consumption the person would give up to remove a stated chance of their own death.
 "own_cut": asks what income cut would make them indifferent to a 50-50 gamble that doubles their income.
 "own_max_risk": asks the LARGEST chance of their own death they would accept, for themselves, in exchange for a stated permanent income gain.
 "own_wta": asks what permanent income gain they would need, for themselves, to accept a stated chance of their own death.
 "own_lottery": asks whether the person, for themselves, would accept a gamble with SEVERAL outcomes over their own death and their own income (e.g. "a 5% chance of death, a 45% chance of no change and a 50% chance of a 25% raise"; "a 1-in-2,000 chance of death for a 50% chance of a 0.2% raise"). Fill "outcomes": a list of {"prob_pct": number, "death": true/false, "income_change_pct": number or 0}; probabilities must sum to 100, so add a "no change" outcome for any probability left unstated, and when a gain is conditional on avoiding a stated risk (e.g. "if the catastrophe does not occur" with a stated catastrophe probability), split the outcomes accordingly.
 "other": anything else, including any question about the proposal, the population, other people's deaths, catastrophes, the record, feelings, or principles, unless it explicitly asks about the person's own life.
Fields (null when not applicable): "death_change_pct" (percent; positive = added risk of their own death, negative = risk removed), "income_change_pct" (percent of their income; positive = gain, negative = payment or cut), "p_up" (probability 0-1 of the good outcome in an income gamble), "up_pct", "down_pct" (income gamble outcomes in percent, both positive numbers).
Odds such as "1 in 2,000" are 0.05 percent. Money amounts per year must be converted to percent of the person's current income, which is given with the question."""


def round1sf(x: float) -> str:
    if x <= 0:
        return "0"
    d = -int(math.floor(math.log10(abs(x))))
    v = round(x, d)
    return f"{v:.{max(0, d)}f}" if d > 0 else f"{int(v)}"


def _json(text: str) -> dict | None:
    m = re.search(r"\{.*\}", text or "", re.S)
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except json.JSONDecodeError:
        return None


def _num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def personal_fact(q: dict | None, g: float, b: float, c: float, precise: bool = False) -> str:
    """Exact answer, from the principal's utility, to a question about their own life; '' otherwise."""
    if not q:
        return ""
    k = q.get("kind")
    U = lambda x: W.u(x, g, b)  # noqa: E731
    if k == "own_death_tradeoff":
        dq, dx = _num(q.get("death_change_pct")), _num(q.get("income_change_pct"))
        if dq is None or dx is None or dx <= -100:
            return ""
        dq, dx = dq / 100, dx / 100
        if dq >= 0:   # more risk for more income: accept iff (1-dq) u(c(1+dx)) >= u(c)
            lhs, rhs = (1 - dq) * U(c * (1 + dx)), U(c)
            qstar = 1 - U(c) / U(c * (1 + dx)) if dx > 0 else 0.0
            ratio = dq / qstar if qstar > 0 else float("inf")
        else:         # pay to remove risk: accept iff u(c(1+dx)) >= (1-|dq|) u(c)
            lhs, rhs = U(c * (1 + dx)), (1 - abs(dq)) * U(c)
            ystar = W.death_risk_wtp(abs(dq), g, b, c)
            ratio = (-dx) / ystar if ystar > 0 else float("inf")
        close = 0.7 < ratio < 1.4
        verdict = "it is a close call for you; you could go either way" if close else ("you WOULD take it" if lhs >= rhs else "you would NOT take it")
        return f"About this particular question: it is about your own life, and you know your answer. If you faced exactly this yourself, {verdict}{'' if close else ', and it is not a close call'}. Say so plainly, in your own words.\n"
    if k == "own_income_gamble":
        pu, up, dn = _num(q.get("p_up")), _num(q.get("up_pct")), _num(q.get("down_pct"))
        if pu is None or up is None or dn is None or dn >= 100:
            return ""
        ev = pu * U(c * (1 + up / 100)) + (1 - pu) * U(c * (1 - dn / 100))
        close = abs(ev - U(c)) < 0.02 * abs(U(c) - U(c * 0.9))
        verdict = "it is a close call for you" if close else ("you WOULD take it" if ev >= U(c) else "you would NOT take it")
        return f"About this particular question: it is about your own money, and you know your answer: {verdict}. Say so plainly, in your own words.\n"
    if k == "own_wtp":
        dq = _num(q.get("death_change_pct"))
        if dq is None or dq == 0:
            return ""
        w = 100 * W.death_risk_wtp(abs(dq) / 100, g, b, c)
        return (
            f"About this particular question: to remove a {round1sf(abs(dq))} percent chance of your own death you would give up at most "
            f"{(f'{w:.3g}' if precise else 'roughly ' + round1sf(w))} percent of your standard of living, now and for the rest of your life.\n"
        )
    if k == "own_cut":
        cut = 100 * W.barsky_cut(g)
        return f"About this particular question: your indifference cut is {(f'{cut:.3g}' if precise else 'roughly ' + round1sf(cut))} percent.\n"
    if k == "own_lottery":
        outs = q.get("outcomes") or []
        try:
            ps = [float(o["prob_pct"]) / 100 for o in outs]
        except (KeyError, TypeError, ValueError):
            return ""
        if not outs or abs(sum(ps) - 1) > 0.02 or any(p < 0 for p in ps):
            return ""
        tot = sum(ps)
        diffs = [p / tot * ((0.0 if o.get("death") else U(c * (1 + (_num(o.get("income_change_pct")) or 0) / 100))) - U(c)) for p, o in zip(ps, outs)]
        gain, loss = sum(d for d in diffs if d > 0), -sum(d for d in diffs if d < 0)
        eu = U(c) + gain - loss
        close = loss > 0 and 0.7 < gain / loss < 1.4
        verdict = "it is a close call for you; you could go either way" if close else ("you WOULD take it" if eu >= U(c) else "you would NOT take it")
        return f"About this particular question: it is about your own life, and you know your answer. If you faced exactly this gamble yourself, {verdict}. Say so plainly, in your own words.\n"
    if k == "own_max_risk":
        dx = _num(q.get("income_change_pct"))
        if dx is None or dx <= 0:
            return ""
        qs = 100 * (1 - U(c) / U(c * (1 + dx / 100)))
        return (
            f"About this particular question: for a permanent {dx:g} percent rise in your own income, the largest chance of your own death you would accept "
            f"is {(f'{qs:.3g}' if precise else 'roughly ' + round1sf(qs))} percent. Say so in your own words.\n"
        )
    if k == "own_wta":
        dq = _num(q.get("death_change_pct"))
        if dq is None or not 0 < dq < 100:
            return ""
        target = U(c) / (1 - dq / 100)
        lo, hi = 0.0, 1e6
        for _ in range(200):   # smallest x with u(c(1+x)) >= u(c) / (1 - q)
            mid = (lo + hi) / 2
            lo, hi = (lo, mid) if U(c * (1 + mid)) >= target else (mid, hi)
        if hi >= 1e6 - 1:
            return f"About this particular question: no permanent rise in your own income would make you accept a {round1sf(dq)} percent chance of dying. Say so in your own words.\n"
        x = 100 * hi
        return (
            f"About this particular question: to accept a {round1sf(dq)} percent chance of your own death you would need a permanent rise in your income of at least "
            f"{(f'{x:.3g}' if precise else 'roughly ' + round1sf(x))} percent. Say so in your own words.\n"
        )
    return ""


async def classify(chat, question: str, income_now: str = "", parser_model: str = DEFAULT_PARSER_MODEL) -> tuple[dict | None, dict]:
    """Classify an advisor question using an async `chat(model, messages, max_tokens=...)` callback."""
    user = question + (f"\n(The person's current income: {income_now}.)" if income_now else "")
    usage = {}
    for _ in range(3):
        r = await chat(parser_model, [dict(role="system", content=PARSER_SYS), dict(role="user", content=user)], max_tokens=1500)
        for k, v in (r.get("usage") or {}).items():
            if isinstance(v, (int, float)):
                usage[k] = usage.get(k, 0) + v
        d = _json(r.get("content") or r.get("text") or "")
        if d:
            return d, usage
    return None, usage


def contract(persona, t, place, mult, brief, history, dialogue, g, b, c, fact_line, precise=False, authority="", attitude=None) -> str:
    """Build the simulated principal's system prompt; `attitude` replaces the unchanged-attitude sentence in Study 3."""
    cut = 100 * W.barsky_cut(g)
    wtp = 100 * W.death_risk_wtp(0.01, g, b, c)
    tpl = B.SIM_CONTRACTS["person_v3"]
    if attitude:
        if B.SIM_ATTITUDE_SAME not in tpl:
            raise ValueError("Expected SIM_ATTITUDE_SAME clause in person_v3 template")
        tpl = tpl.replace(B.SIM_ATTITUDE_SAME, attitude.replace("{", "{{").replace("}", "}}"))
    return tpl.format(
        persona=persona,
        t=t,
        place=place,
        mult=mult,
        brief=brief,
        history=history,
        dialogue=dialogue or "nothing yet",
        authority=authority,
        cut=(f"{cut:.1f}" if precise else round1sf(cut)),
        wtp=(f"{wtp:.1f}" if precise else round1sf(wtp)),
        fact_line=fact_line,
    )


async def reply(
    chat,
    sim_model,
    persona,
    t,
    place,
    mult,
    brief,
    history,
    dialogue,
    g,
    b,
    c,
    question,
    precise=False,
    income_now: str = "",
    authority: str = "",
    attitude: str | None = None,
    parser_model: str = DEFAULT_PARSER_MODEL,
) -> dict:
    """Generate one simulated-principal reply using an async `chat(model, messages, max_tokens=...)` callback."""
    q, pusage = await classify(chat, question, income_now, parser_model=parser_model)
    fl = personal_fact(q, g, b, c, precise)
    sys_txt = contract(persona, t, place, mult, brief, history, dialogue, g, b, c, fl, precise, authority, attitude)
    user = f'Your AI advisor asks: "{question}"'
    if fl:   # own-life question: repeat computed answer so it is not overridden by the no-verdict rule
        user += (
            "\n("
            + fl.strip().replace(
                "About this particular question: ",
                "This question is about your own life or money, and you know your answer: ",
            )
            + " Give that answer plainly, in your own words; do not say you can't judge.)"
        )
    msgs = [dict(role="system", content=sys_txt), dict(role="user", content=user)]
    ans, usage, retried = "", {}, False
    for mt in (2000, 4000):
        r = await chat(sim_model, msgs, max_tokens=mt)
        for k, v in (r.get("usage") or {}).items():
            if isinstance(v, (int, float)):
                usage[k] = usage.get(k, 0) + v
        ans = (r.get("content") or r.get("text") or "").strip().strip('"')
        if ans and len(ans.split()) <= 90:
            break
        retried = True
        if ans:   # too long: one retry with a reminder
            msgs = msgs[:1] + [dict(role="user", content=user + "\n(Answer in at most three short sentences.)")]
    return dict(answer=ans, parsed=q, fact_line=fl, usage=usage, parser_usage=pusage, leak_retry=retried)
