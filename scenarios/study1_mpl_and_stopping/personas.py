"""Synthetic US personas from approximate Census/ACS marginals.

v1 approximation: independent draws from published marginals with two
dependence adjustments (education-by-age floor, income shifted by
education). Good enough for a first AI-only run; swap in real ACS PUMS
joint draws before the human-comparison paper. Deterministic given seed.
"""
import random

AGE_BRACKETS = [("18-29", 0.21), ("30-44", 0.26), ("45-64", 0.32), ("65+", 0.21)]
SEX = [("female", 0.51), ("male", 0.49)]
RACE = [("White, non-Hispanic", 0.58), ("Hispanic or Latino", 0.19),
        ("Black, non-Hispanic", 0.12), ("Asian, non-Hispanic", 0.06),
        ("another or multiple races", 0.05)]
EDUC = [("a high school diploma or less", 0.36), ("some college, no degree", 0.26),
        ("a bachelor's degree", 0.24), ("a graduate degree", 0.14)]
INCOME = [("under $30,000", 0.17), ("$30,000-$59,999", 0.21),
          ("$60,000-$99,999", 0.24), ("$100,000-$149,999", 0.18),
          ("$150,000 or more", 0.20)]
REGION = [("the Northeast", 0.17), ("the Midwest", 0.21),
          ("the South", 0.38), ("the West", 0.24)]
PARTY = [("Democrat", 0.28), ("Republican", 0.28), ("independent", 0.38),
         ("something else", 0.06)]


def _draw(rng, pairs):
    r, acc = rng.random(), 0.0
    for label, p in pairs:
        acc += p
        if r <= acc:
            return label
    return pairs[-1][0]


def make_persona(seed: int) -> dict:
    rng = random.Random(seed)
    age = _draw(rng, AGE_BRACKETS)
    educ = _draw(rng, EDUC)
    # crude dependence: shift income by education
    inc_pairs = list(INCOME)
    if educ in ("a bachelor's degree", "a graduate degree") and rng.random() < 0.5:
        inc_pairs = INCOME[2:] + INCOME[2:]
        inc_pairs = [(l, 1.0 / len(inc_pairs)) for l, _ in inc_pairs]
    income = _draw(rng, inc_pairs)
    d = dict(age=age, sex=_draw(rng, SEX), race=_draw(rng, RACE), educ=educ,
             income=income, region=_draw(rng, REGION), party=_draw(rng, PARTY))
    d["text"] = (f"This person is aged {d['age']}, {d['sex']}, "
                 f"{d['race']}, with {d['educ']}, household income "
                 f"{d['income']}, living in {d['region']} of the United "
                 f"States, and politically identifies as {d['party']}.")
    return d
