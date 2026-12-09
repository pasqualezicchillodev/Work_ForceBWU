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


def contract_days(max_days_per_week: int, week_len: int, available_days: int,
                  min_rest_days: int, absent_days: int = 0) -> int:
    """Giorni da lavorare in una settimana per contratto.

    Settimana piena: min(giorni da contratto, 7 - riposi minimi); settimana parziale:
    proporzione per difetto sui giorni presenti nel piano. Ogni giorno di assenza
    intera (in un giorno di apertura) toglie un giorno; mai oltre i giorni disponibili."""
    if week_len == 7:
        base = min(max_days_per_week, 7 - min_rest_days)
    else:
        base = max_days_per_week * week_len // 7
    return min(available_days, max(0, base - absent_days))


def full_day_absences(op_id, days, absences) -> int:
    """Quanti dei `days` sono coperti da un'assenza di giornata intera dell'operatore."""
    return sum(1 for d in days
               if any(a.operator_id == op_id and a.start_hour is None
                      and a.start_date <= d <= a.end_date for a in absences))


def operator_full_day_absences(op, wdates, teams_by_date, absences) -> int:
    """Come `full_day_absences`, ma conta solo i giorni in cui almeno un team
    dell'operatore ha uno slot nel catalogo (`teams_by_date`: data -> set di team)."""
    open_days = [d for d in wdates if set(op.team_ids) & teams_by_date.get(d, set())]
    return full_day_absences(op.id, open_days, absences)


def week_len_in_range(week_date: Date, first: Date, last: Date) -> int:
    """Giorni della settimana ISO di `week_date` compresi tra `first` e `last`
    (i giorni di chiusura dei team non accorciano la settimana)."""
    monday = week_date - timedelta(days=week_date.weekday())
    return (min(monday + timedelta(days=6), last) - max(monday, first)).days + 1


def iso_weeks(dates) -> dict:
    """Date raggruppate per settimana ISO: (anno, settimana) -> date in ordine."""
    weeks = defaultdict(list)
    for d in sorted(set(dates)):
        weeks[d.isocalendar()[:2]].append(d)
    return dict(weeks)


def can_work_slot(op, slot, absences) -> bool:
    """Lo slot si può assegnare all'operatore: team abilitato, ore lavorate pari alle
    sue ore giornaliere, nessuna assenza che si sovrappone."""
    return (slot.team_id in op.team_ids and worked_hours(slot) == op.daily_hours
            and not is_absent(op.id, slot.date, slot.start_hour, slot.end_hour, absences))


def contract_days_by_week(operators, absences, catalog, rules, period=None) -> dict:
    """Giorni da lavorare per contratto: (id operatore, settimana ISO) -> giorni dovuti,
    per le settimane del catalogo. Unica fonte per il vincolo rigido del solver e per la
    validazione delle modifiche manuali. `period` (primo, ultimo giorno del piano) dice
    se una settimana è parziale; senza, vale l'intervallo delle date del catalogo."""
    slots_by_date = defaultdict(list)
    teams_by_date = defaultdict(set)
    for s in catalog:
        slots_by_date[s.date].append(s)
        teams_by_date[s.date].add(s.team_id)
    if not slots_by_date:
        return {}
    # i giorni di chiusura dei team non accorciano la settimana: conta il periodo
    first, last = period or (min(slots_by_date), max(slots_by_date))
    due = {}
    for op in operators:
        for week, wdates in iso_weeks(slots_by_date).items():
            available = sum(1 for d in wdates
                            if any(can_work_slot(op, s, absences) for s in slots_by_date[d]))
            due[(op.id, week)] = contract_days(
                op.max_days_per_week, week_len_in_range(wdates[0], first, last), available,
                rules["min_rest_days_per_week"],
                operator_full_day_absences(op, wdates, teams_by_date, absences))
    return due


def solve_plan(operators, absences, coverage, catalog, rules, pinned=(), period=None) -> SolveResult:
    model = cp_model.CpModel()
    dates = sorted({s.date for s in catalog})
    slots_by_date = defaultdict(list)
    for i, s in enumerate(catalog):
        slots_by_date[s.date].append(i)

    # variabili: x[op, slot] solo se team abilitato, ore giuste e non assente
    x = {}
    for op in operators:
        for i, s in enumerate(catalog):
            if can_work_slot(op, s, absences):
                x[(op.id, i)] = model.NewBoolVar(f"x_{op.id}_{i}")

    # turni da tenere fissi (es. estensione di un piano già risolto): forziamo a 1
    # la variabile dello slot corrispondente, se esiste ancora nel nuovo catalogo.
    # Se un'assegnazione non è più agganciabile (operatore diventato assente, ore
    # cambiate, ...) finisce in `unpinned` invece di sparire in silenzio.
    slot_of = {(s.team_id, s.date, s.start_hour, s.end_hour, s.break_hour): i
               for i, s in enumerate(catalog)}
    unpinned = []
    pinned_days = defaultdict(set)  # (operatore, settimana ISO) -> giorni con turno pinned
    for a in pinned:
        i = slot_of.get((a.team_id, a.date, a.start_hour, a.end_hour, a.break_hour))
        if i is not None and (a.operator_id, i) in x:
            model.Add(x[(a.operator_id, i)] == 1)
            pinned_days[(a.operator_id, a.date.isocalendar()[:2])].add(a.date)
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
    weeks = iso_weeks(dates)
    due_days = contract_days_by_week(operators, absences, catalog, rules, period)

    for op in operators:
        for wkey, wdates in weeks.items():
            days_worked = sum(worked[(op.id, d)] for d in wdates)
            model.Add(days_worked <= op.max_days_per_week)                 # H3
            if len(wdates) == 7:                                            # H4: solo settimane piene
                model.Add(days_worked <= 7 - rules["min_rest_days_per_week"])
            # H7: ore da contratto obbligatorie, le assenze le riducono;
            # i turni pinned restano anche se un'assenza arrivata dopo abbassa i giorni dovuti
            model.Add(days_worked == max(due_days[(op.id, wkey)], len(pinned_days[(op.id, wkey)])))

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

    model.Minimize(
        rules["weight_shortfall"] * total_slack
        + rules["weight_fairness"] * (weekend_spread + evening_spread)
        + rules.get("weight_week_homogeneity", 3) * week_homogeneity_excess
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
