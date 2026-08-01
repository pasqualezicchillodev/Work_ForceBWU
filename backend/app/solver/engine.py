from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date as Date, timedelta

from ortools.sat.python import cp_model

from app.solver.catalog import worked_hours


@dataclass(frozen=True)
class OperatorData:
    id: int
    name: str
    daily_hours: int
    max_days_per_week: int
    overtime_allowed: bool
    skills: tuple
    team_ids: tuple


@dataclass(frozen=True)
class AbsenceData:
    operator_id: int
    start_date: Date
    end_date: Date
    start_hour: int | None = None
    end_hour: int | None = None


@dataclass(frozen=True)
class CoverageData:
    team_id: int
    date: Date
    hour: int
    required: int
    required_skill: int = 0
    skill: str = "english"


@dataclass(frozen=True)
class AssignmentData:
    operator_id: int
    team_id: int
    date: Date
    start_hour: int
    end_hour: int
    break_hour: int | None = None


@dataclass(frozen=True)
class Gap:
    team_id: int
    date: Date
    hour: int
    missing: int
    missing_skill: int
    skill: str


@dataclass
class SolveResult:
    status: str
    assignments: list = field(default_factory=list)
    gaps: list = field(default_factory=list)
    soft_report: dict = field(default_factory=dict)
    unpinned: list = field(default_factory=list)


def is_absent(op_id, day, start_hour, end_hour, absences) -> bool:
    for a in absences:
        if a.operator_id != op_id or not (a.start_date <= day <= a.end_date):
            continue
        if a.start_hour is None:
            return True
        if start_hour < a.end_hour and a.start_hour < end_hour:
            return True
    return False


def solve_plan(operators, absences, coverage, catalog, rules, pinned=()) -> SolveResult:
    model = cp_model.CpModel()
    dates = sorted({s.date for s in catalog})
    slots_by_date = defaultdict(list)
    for i, s in enumerate(catalog):
        slots_by_date[s.date].append(i)

    # variabili: x[op, slot] solo se team abilitato e non assente
    x = {}
    for op in operators:
        for i, s in enumerate(catalog):
            if s.team_id not in op.team_ids:
                continue
            if worked_hours(s) != op.daily_hours:
                continue
            if is_absent(op.id, s.date, s.start_hour, s.end_hour, absences):
                continue
            x[(op.id, i)] = model.NewBoolVar(f"x_{op.id}_{i}")

    # turni da tenere fissi (es. estensione di un piano già risolto): forziamo a 1
    # la variabile dello slot corrispondente, se esiste ancora nel nuovo catalogo.
    # Se un'assegnazione non è più agganciabile (operatore diventato assente, ore
    # cambiate, ...) finisce in `unpinned` invece di sparire in silenzio.
    slot_of = {(s.team_id, s.date, s.start_hour, s.end_hour, s.break_hour): i
               for i, s in enumerate(catalog)}
    unpinned = []
    for a in pinned:
        i = slot_of.get((a.team_id, a.date, a.start_hour, a.end_hour, a.break_hour))
        if i is not None and (a.operator_id, i) in x:
            model.Add(x[(a.operator_id, i)] == 1)
        else:
            unpinned.append(a)

    def op_slot_vars(op_id, day):
        return [(i, x[(op_id, i)]) for i in slots_by_date.get(day, []) if (op_id, i) in x]

    # H1: max 1 turno/giorno; worked[op, giorno]
    worked = {}
    for op in operators:
        for d in dates:
            day_vars = [v for _, v in op_slot_vars(op.id, d)]
            w = model.NewBoolVar(f"w_{op.id}_{d}")
            if day_vars:
                model.AddAtMostOne(day_vars)
                model.AddMaxEquality(w, day_vars)
            else:
                model.Add(w == 0)
            worked[(op.id, d)] = w

    # settimane ISO nel periodo
    weeks = defaultdict(list)
    for d in dates:
        weeks[d.isocalendar()[:2]].append(d)

    for op in operators:
        for wdates in weeks.values():
            days_worked = sum(worked[(op.id, d)] for d in wdates)
            model.Add(days_worked <= op.max_days_per_week)                 # H3
            if len(wdates) == 7:                                            # H4: solo settimane piene
                model.Add(days_worked <= 7 - rules["min_rest_days_per_week"])

    # H6: riposo minimo tra turni di giorni consecutivi
    min_rest = rules["min_rest_hours_between_shifts"]
    for op in operators:
        for d in dates:
            nxt = d + timedelta(days=1)
            for i, v1 in op_slot_vars(op.id, d):
                for j, v2 in op_slot_vars(op.id, nxt):
                    if 24 - catalog[i].end_hour + catalog[j].start_hour < min_rest:
                        model.AddAtMostOne([v1, v2])

    # copertura con slack (totale + skill): il piano esce sempre, i buchi diventano Gap
    shortfall = {}
    skill_shortfall = {}
    for c in coverage:
        covering, covering_skilled = [], []
        for op in operators:
            has_skill = c.skill in op.skills
            for i, v in op_slot_vars(op.id, c.date):
                s = catalog[i]
                if (s.team_id == c.team_id and s.start_hour <= c.hour < s.end_hour
                        and c.hour != s.break_hour):
                    covering.append(v)
                    if has_skill:
                        covering_skilled.append(v)
        key = (c.team_id, c.date, c.hour)
        sf = model.NewIntVar(0, c.required, f"sf_{c.team_id}_{c.date}_{c.hour}")
        model.Add(sum(covering) + sf >= c.required)
        shortfall[key] = sf
        if c.required_skill > 0:
            sfs = model.NewIntVar(0, c.required_skill, f"sfs_{c.team_id}_{c.date}_{c.hour}")
            model.Add(sum(covering_skilled) + sfs >= c.required_skill)
            skill_shortfall[key] = sfs

    total_slack = sum(shortfall.values()) + sum(skill_shortfall.values())

    # --- soft: equità weekend e serali (spread max-min tra operatori) ---
    horizon_days = len(dates)
    weekend_dates = [d for d in dates if d.weekday() >= 5]
    evening_h = rules["evening_start_hour"]

    def spread_of(counts):
        mx = model.NewIntVar(0, horizon_days, "mx")
        mn = model.NewIntVar(0, horizon_days, "mn")
        model.AddMaxEquality(mx, counts)
        model.AddMinEquality(mn, counts)
        return mx - mn

    weekend_spread = 0
    evening_spread = 0
    if len(operators) >= 2:
        if weekend_dates:
            wk_counts = []
            for op in operators:
                cnt = model.NewIntVar(0, horizon_days, f"wk_{op.id}")
                model.Add(cnt == sum(worked[(op.id, d)] for d in weekend_dates))
                wk_counts.append(cnt)
            weekend_spread = spread_of(wk_counts)
        ev_counts = []
        has_evening = any(s.end_hour >= evening_h for s in catalog)
        if has_evening:
            for op in operators:
                terms = [v for (oid, i), v in x.items()
                         if oid == op.id and catalog[i].end_hour >= evening_h]
                cnt = model.NewIntVar(0, horizon_days, f"ev_{op.id}")
                model.Add(cnt == sum(terms))  # sum([]) == 0
                ev_counts.append(cnt)
            evening_spread = spread_of(ev_counts)

    # --- soft: omogeneità settimanale dell'orario di inizio ---
    # per (operatore, settimana ISO) penalizza gli orari di inizio distinti oltre il primo
    wh_terms = []
    for op in operators:
        for wkey, wdates in weeks.items():
            by_start = defaultdict(list)
            for d in wdates:
                for i, v in op_slot_vars(op.id, d):
                    by_start[catalog[i].start_hour].append(v)
            if len(by_start) <= 1:
                continue
            used_vars = []
            for sh, vs in by_start.items():
                u = model.NewBoolVar(f"wh_used_{op.id}_{wkey}_{sh}")
                for v in vs:
                    model.Add(u >= v)
                used_vars.append(u)
            excess = model.NewIntVar(0, len(used_vars) - 1, f"wh_excess_{op.id}_{wkey}")
            model.Add(excess >= sum(used_vars) - 1)
            wh_terms.append(excess)
    week_homogeneity_excess = sum(wh_terms)  # int 0 se nessun termine

    # Un turno superfluo può guadagnare al massimo weight_fairness per spread
    # (weekend+serale = 2×weight_fairness); l'omogeneità è monotòna non-decrescente
    # in un turno in più, quindi non contribuisce al guadagno. La penalità per
    # turno deve superare 2×weight_fairness perché nessun turno inutile sia co-ottimo.
    extra_penalty = rules["weight_fairness"] * 2 + 1
    model.Minimize(
        rules["weight_shortfall"] * total_slack
        + rules["weight_fairness"] * (weekend_spread + evening_spread)
        + rules.get("weight_week_homogeneity", 3) * week_homogeneity_excess
        + extra_penalty * sum(x.values())
    )

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = rules["solver_timeout_seconds"]
    solver.parameters.num_workers = 8
    solver.parameters.random_seed = 0
    status = solver.Solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return SolveResult(status="INFEASIBLE")

    assignments = sorted(
        (AssignmentData(op_id, catalog[i].team_id, catalog[i].date,
                        catalog[i].start_hour, catalog[i].end_hour, catalog[i].break_hour)
         for (op_id, i), v in x.items() if solver.Value(v) == 1),
        key=lambda a: (a.date, a.team_id, a.start_hour, a.operator_id),
    )
    cov_by_key = {(c.team_id, c.date, c.hour): c for c in coverage}
    gaps = []
    for key, c in cov_by_key.items():
        missing = solver.Value(shortfall[key])
        missing_skill = solver.Value(skill_shortfall[key]) if key in skill_shortfall else 0
        if missing > 0 or missing_skill > 0:
            gaps.append(Gap(c.team_id, c.date, c.hour, missing, missing_skill, c.skill))
    soft_report = {
        "weekend_spread": solver.Value(weekend_spread) if weekend_dates and len(operators) >= 2 else 0,
        "evening_spread": solver.Value(evening_spread) if not isinstance(evening_spread, int) else 0,
        "week_homogeneity_excess": (solver.Value(week_homogeneity_excess)
                                    if wh_terms else 0),
    }
    return SolveResult(status=solver.StatusName(status), assignments=assignments,
                       gaps=gaps, soft_report=soft_report, unpinned=unpinned)
