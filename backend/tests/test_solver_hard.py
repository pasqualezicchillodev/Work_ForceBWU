from datetime import date, timedelta
from types import SimpleNamespace

from app.rules import DEFAULT_RULES
from app.solver.catalog import ShiftSlot, generate_catalog
from app.solver.engine import AbsenceData, AssignmentData, CoverageData, OperatorData, solve_plan

MON = date(2026, 8, 3)  # lunedì


def op(id=1, name="Anna", daily_hours=8, max_days=5, skills=(), teams=(1,),
       overtime=False):
    return OperatorData(id, name, daily_hours, max_days, overtime,
                        tuple(skills), tuple(teams))


def slot(d, start=9, end=17, team=1):
    return ShiftSlot(team, d, start, end)


def cov(d, hour=9, required=1, team=1, req_skill=0):
    return CoverageData(team, d, hour, required, req_skill)


def test_assigns_operator_to_cover():
    r = solve_plan([op()], [], [cov(MON)], [slot(MON)], DEFAULT_RULES)
    assert len(r.assignments) == 1
    assert r.assignments[0].operator_id == 1 and r.assignments[0].start_hour == 9
    assert r.gaps == []


def test_absence_blocks_assignment():
    absences = [AbsenceData(1, MON, MON)]
    r = solve_plan([op()], absences, [cov(MON)], [slot(MON)], DEFAULT_RULES)
    assert r.assignments == []
    assert len(r.gaps) == 1 and r.gaps[0].missing == 1


def test_max_days_per_week():
    days = [MON + timedelta(days=i) for i in range(7)]
    catalog = [slot(d) for d in days]
    coverage = [cov(d) for d in days]
    r = solve_plan([op()], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 5   # max 5 giorni
    assert len(r.gaps) == 2


def test_min_rest_days_binds_on_full_week():
    days = [MON + timedelta(days=i) for i in range(7)]
    catalog = [slot(d) for d in days]
    coverage = [cov(d) for d in days]
    r = solve_plan([op(max_days=7)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 5   # 7 - min_rest_days(2)
    assert len(r.gaps) == 2


def test_fixed_daily_duration_per_operator():
    # op da 4h non prende un turno da 8h anche se disponibile a catalogo
    catalog = [ShiftSlot(1, MON, 9, 13), ShiftSlot(1, MON, 9, 17)]  # 4h e 8h
    r = solve_plan([op(daily_hours=4)], [], [cov(MON, hour=9)], catalog, DEFAULT_RULES)
    assert len(r.assignments) == 1
    a = r.assignments[0]
    assert a.end_hour - a.start_hour == 4


def test_two_operators_each_own_duration():
    catalog = [ShiftSlot(1, MON, 9, 13), ShiftSlot(1, MON, 9, 17)]
    ops = [op(1, daily_hours=4), op(2, name="Bo", daily_hours=8)]
    r = solve_plan(ops, [], [cov(MON, hour=9, required=2)], catalog, DEFAULT_RULES)
    durations = sorted(a.end_hour - a.start_hour for a in r.assignments)
    assert durations == [4, 8]


def test_derived_weekly_cap_from_days():
    # daily 8, max 2 giorni: copertura su 3 giorni -> 2 assegnati, 1 buco
    days = [MON + timedelta(days=i) for i in range(3)]
    catalog = [ShiftSlot(1, d, 9, 17) for d in days]
    coverage = [cov(d, hour=9) for d in days]
    r = solve_plan([op(daily_hours=8, max_days=2)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 2
    assert len(r.gaps) == 1


def test_min_rest_between_shifts():
    tue = MON + timedelta(days=1)
    catalog = [slot(MON, 15, 23), slot(tue, 7, 11)]  # riposo 8h < 11
    coverage = [cov(MON, hour=15), cov(tue, hour=7)]
    r = solve_plan([op()], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 1
    assert len(r.gaps) == 1


def test_team_eligibility():
    r = solve_plan([op(teams=(2,))], [], [cov(MON)], [slot(MON)], DEFAULT_RULES)
    assert r.assignments == []
    assert len(r.gaps) == 1


def test_no_spurious_assignments():
    # due operatori disponibili, serve 1 solo turno: il solver non deve assegnare turni inutili
    ops = [op(1), op(2, name="Luca")]
    r = solve_plan(ops, [], [cov(MON)], [slot(MON)], DEFAULT_RULES)
    assert len(r.assignments) == 1


def test_no_spurious_weekend_assignments():
    # copertura sabato per 1: il solver non deve aggiungere il secondo operatore per pareggiare lo spread weekend
    sat = date(2026, 8, 8)
    ops = [op(1), op(2, name="Luca")]
    r = solve_plan(ops, [], [cov(sat)], [slot(sat)], DEFAULT_RULES)
    assert len(r.assignments) == 1


def test_no_spurious_evening_assignments():
    # copertura serale per 1: il solver non deve aggiungere il secondo operatore per pareggiare lo spread serale
    ops = [op(1), op(2, name="Luca")]
    r = solve_plan(ops, [], [cov(MON, hour=20)], [slot(MON, start=14, end=22)], DEFAULT_RULES)
    assert len(r.assignments) == 1


def _team8():
    return SimpleNamespace(id=1, service_hours={"mon": [8, 20]})


def test_eight_hour_operator_covers_eight_of_nine_hours():
    catalog = generate_catalog([_team8()], MON, MON, [8])
    # copertura richiesta ore 8..16 (9 fasce), 1 operatore da 8h
    coverage = [cov(MON, hour=h) for h in range(8, 17)]
    r = solve_plan([op(daily_hours=8)], [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 1
    a = r.assignments[0]
    assert a.end_hour - a.start_hour == 9
    assert a.break_hour is not None
    # copre 8 fasce su 9: esattamente 1 buco (l'ora di pausa)
    assert len(r.gaps) == 1
    assert r.gaps[0].hour == a.break_hour


def test_two_eight_hour_operators_stagger_breaks_to_cover_lunch():
    # richiesta 1 operatore per fascia 8..16; con 2 operatori da 8h le pause
    # devono scaglionarsi per non lasciare buchi
    catalog = generate_catalog([_team8()], MON, MON, [8])
    coverage = [cov(MON, hour=h, required=1) for h in range(8, 17)]
    ops = [op(1, daily_hours=8), op(2, name="Bo", daily_hours=8)]
    r = solve_plan(ops, [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 2
    breaks = {a.break_hour for a in r.assignments}
    assert len(breaks) == 2          # pause a ore diverse
    assert r.gaps == []              # nessun buco: le pause si coprono a vicenda


def test_pinned_assignment_is_kept_even_without_coverage_need():
    # Nessuna copertura richiesta: senza pinning il solver non aggiungerebbe MAI
    # questo turno (extra_penalty penalizza ogni turno inutile). Il fatto che
    # compaia comunque prova che il pin forza la variabile, non che coincide
    # per caso con la scelta ottima.
    a = AssignmentData(operator_id=1, team_id=1, date=MON, start_hour=9, end_hour=17)
    r = solve_plan([op()], [], [], [slot(MON)], DEFAULT_RULES, pinned=[a])
    assert r.assignments == [a]
    assert r.unpinned == []


def test_unmatched_pinned_assignment_reported_not_dropped_silently():
    # Il turno pinnato punta a un team che non esiste più nel catalogo (es. il
    # piano è stato riconfigurato): non deve sparire senza traccia, deve finire
    # in `unpinned`.
    a = AssignmentData(operator_id=1, team_id=99, date=MON, start_hour=9, end_hour=17)
    r = solve_plan([op()], [], [], [slot(MON)], DEFAULT_RULES, pinned=[a])
    assert r.assignments == []
    assert r.unpinned == [a]
