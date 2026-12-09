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
    r = solve_plan([op(max_days=7)], [], [cov(MON)], [slot(MON)], DEFAULT_RULES)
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
    r = solve_plan([op(daily_hours=4, max_days=7)], [], [cov(MON, hour=9)], catalog, DEFAULT_RULES)
    assert len(r.assignments) == 1
    a = r.assignments[0]
    assert a.end_hour - a.start_hour == 4


def test_two_operators_each_own_duration():
    catalog = [ShiftSlot(1, MON, 9, 13), ShiftSlot(1, MON, 9, 17)]
    ops = [op(1, daily_hours=4, max_days=7), op(2, name="Bo", daily_hours=8, max_days=7)]
    r = solve_plan(ops, [], [cov(MON, hour=9, required=2)], catalog, DEFAULT_RULES)
    durations = sorted(a.end_hour - a.start_hour for a in r.assignments)
    assert durations == [4, 8]


def test_derived_weekly_cap_from_days():
    # piano di 3 giorni (settimana parziale), max 5 giorni: 5*3//7 = 2 giorni dovuti
    # -> 2 assegnati, 1 buco (il contratto è rigido, non si lavora il terzo giorno)
    days = [MON + timedelta(days=i) for i in range(3)]
    catalog = [ShiftSlot(1, d, 9, 17) for d in days]
    coverage = [cov(d, hour=9) for d in days]
    r = solve_plan([op(daily_hours=8, max_days=5)], [], coverage, catalog, DEFAULT_RULES)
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


def _week():
    return [MON + timedelta(days=i) for i in range(7)]


def test_overcoverage_allowed_each_operator_works_contract_days():
    # due operatori, serve 1 solo turno: la sovracopertura è ammessa e
    # ciascuno lavora comunque i suoi giorni da contratto (qui 1 giorno su 1)
    ops = [op(1, max_days=7), op(2, name="Luca", max_days=7)]
    r = solve_plan(ops, [], [cov(MON)], [slot(MON)], DEFAULT_RULES)
    assert sorted(a.operator_id for a in r.assignments) == [1, 2]
    assert r.gaps == []


def test_weekend_shifts_are_shared_when_everyone_works_contract_days():
    # fabbisogno solo il sabato per 1; 2 operatori da 5 giorni su una settimana piena
    # a catalogo ogni giorno: lavorano esattamente 5 giorni e i weekend restano bilanciati
    days = _week()
    catalog = [slot(d) for d in days]
    ops = [op(1), op(2, name="Luca")]
    r = solve_plan(ops, [], [cov(days[5])], catalog, DEFAULT_RULES)
    for oid in (1, 2):
        assert len([a for a in r.assignments if a.operator_id == oid]) == 5
    assert r.soft_report["weekend_spread"] == 0


def test_evening_shifts_are_shared_when_everyone_works_contract_days():
    # stessa idea con soli turni serali: 5 giorni a testa, serali bilanciati
    days = _week()
    catalog = [slot(d, start=14, end=22) for d in days]
    ops = [op(1), op(2, name="Luca")]
    r = solve_plan(ops, [], [cov(MON, hour=20)], catalog, DEFAULT_RULES)
    for oid in (1, 2):
        assert len([a for a in r.assignments if a.operator_id == oid]) == 5
    assert r.soft_report["evening_spread"] == 0


def test_contract_days_unit():
    from app.solver.engine import contract_days
    assert contract_days(5, 7, 7, 2) == 5
    assert contract_days(7, 7, 7, 2) == 5      # riposo minimo
    assert contract_days(5, 7, 3, 2) == 3      # pochi giorni disponibili
    assert contract_days(5, 7, 7, 0) == 5
    assert contract_days(5, 7, 7, 2, absent_days=2) == 3   # ferie
    assert contract_days(5, 7, 7, 2, absent_days=7) == 0   # assente tutta la settimana
    assert contract_days(6, 7, 7, 0) == 6
    assert contract_days(5, 3, 3, 2) == 2      # parziale: 5*3//7
    assert contract_days(5, 1, 1, 2) == 0
    assert contract_days(7, 1, 1, 2) == 1
    assert contract_days(5, 3, 1, 2) == 1      # parziale con assenze


def test_contract_days_by_week_is_what_solver_and_validation_use():
    # una sola funzione dà i giorni dovuti per (operatore, settimana); il solver li
    # lavora esattamente e la validazione segnala lo stesso numero se ne manca uno.
    # Periodo gio 6 - dom 16 agosto: settimana 32 parziale (4 giorni), 33 piena
    # con il mercoledì 12 chiuso (non accorcia la settimana).
    from collections import Counter

    from app.solver.engine import contract_days_by_week
    from app.solver.validate import validate_assignments

    first, last = MON + timedelta(days=3), MON + timedelta(days=13)
    closed = MON + timedelta(days=9)
    catalog = [slot(first + timedelta(days=i)) for i in range(11)
               if first + timedelta(days=i) != closed]
    ops = [op(1), op(2, name="Luca", max_days=6), op(3, name="Sara", daily_hours=4)]
    absences = [AbsenceData(1, MON + timedelta(days=7), MON + timedelta(days=7)),  # lun intero
                AbsenceData(1, MON + timedelta(days=8), MON + timedelta(days=8), 10, 12),  # mar 10-12
                AbsenceData(2, closed, closed)]  # assenza nel giorno chiuso: non toglie nulla
    w32, w33 = (2026, 32), (2026, 33)

    due = contract_days_by_week(ops, absences, catalog, DEFAULT_RULES, period=(first, last))
    assert due == {(1, w32): 2, (1, w33): 4,   # 5*4//7; 5 - 1 assenza, 4 giorni liberi
                   (2, w32): 3, (2, w33): 5,   # 6*4//7; min(6, 7 - 2 riposi)
                   (3, w32): 0, (3, w33): 0}   # nessuno slot da 4h

    r = solve_plan(ops, absences, [], catalog, DEFAULT_RULES, period=(first, last))
    worked = Counter((a.operator_id, a.date.isocalendar()[:2]) for a in r.assignments)
    assert {k: worked[k] for k in due} == due

    def contract_violations(assignments):
        out = validate_assignments(assignments, ops, absences, [], DEFAULT_RULES,
                                   catalog=catalog, period=(first, last))
        return [v["detail"] for v in out["violations"] if v["code"] == "contract_days"]

    assert contract_violations(r.assignments) == []
    dropped = next(a for a in r.assignments
                   if a.operator_id == 1 and a.date.isocalendar()[:2] == w33)
    assert contract_violations([a for a in r.assignments if a is not dropped]) == [
        "3 giorni < 4 da contratto"]


def test_contract_exact_five_days_open_seven():
    days = _week()
    r = solve_plan([op()], [], [cov(MON)], [slot(d) for d in days], DEFAULT_RULES)
    assert len(r.assignments) == 5
    assert r.gaps == []


def test_contract_reduced_by_vacation():
    days = _week()
    # team aperto lun-ven, 2 giorni di ferie -> 3 giorni dovuti
    absences = [AbsenceData(1, days[0], days[1])]
    r = solve_plan([op()], absences, [], [slot(d) for d in days[:5]], DEFAULT_RULES,
                   period=(days[0], days[6]))
    assert len(r.assignments) == 3
    assert all(a.date not in (days[0], days[1]) for a in r.assignments)


def test_contract_reduced_by_vacation_even_when_open_seven_days():
    days = _week()
    # team aperto 7 giorni: le ferie tolgono giorni dovuti, non si spostano sul weekend
    absences = [AbsenceData(1, days[0], days[1])]
    r = solve_plan([op()], absences, [], [slot(d) for d in days], DEFAULT_RULES)
    assert len(r.assignments) == 3


def test_contract_absence_on_closed_day_does_not_reduce():
    days = _week()
    # ferie di domenica con team chiuso nel weekend: i 5 giorni restano dovuti
    absences = [AbsenceData(1, days[6], days[6])]
    r = solve_plan([op()], absences, [], [slot(d) for d in days[:5]], DEFAULT_RULES,
                   period=(days[0], days[6]))
    assert len(r.assignments) == 5


def test_contract_partial_week():
    days = [MON + timedelta(days=i) for i in range(3)]
    r = solve_plan([op()], [], [], [slot(d) for d in days], DEFAULT_RULES)
    assert len(r.assignments) == 2   # 5*3//7


def test_contract_closed_day_does_not_shorten_week():
    # team chiuso la domenica (nessuno slot): la settimana resta di 7 giorni
    days = _week()
    r = solve_plan([op()], [], [], [slot(d) for d in days[:6]], DEFAULT_RULES,
                   period=(days[0], days[6]))
    assert len(r.assignments) == 5


def test_contract_infeasible_when_rest_makes_days_incompatible():
    # 2 giorni consecutivi a catalogo, 7 giorni/sett. -> 2 giorni dovuti,
    # ma il riposo tra turni (24-23+7 = 8h < 11h) impedisce di lavorarli entrambi
    tue = MON + timedelta(days=1)
    catalog = [slot(MON, 15, 23), slot(tue, 7, 15)]
    r = solve_plan([op(max_days=7)], [], [], catalog, DEFAULT_RULES)
    assert r.status == "INFEASIBLE"


def _team8():
    return SimpleNamespace(id=1, service_hours={"mon": [8, 20]})


def test_eight_hour_operator_covers_eight_of_nine_hours():
    catalog = generate_catalog([_team8()], MON, MON, [8])
    # copertura richiesta ore 8..16 (9 fasce), 1 operatore da 8h
    coverage = [cov(MON, hour=h) for h in range(8, 17)]
    r = solve_plan([op(daily_hours=8, max_days=7)], [], coverage, catalog, DEFAULT_RULES)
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
    ops = [op(1, daily_hours=8, max_days=7), op(2, name="Bo", daily_hours=8, max_days=7)]
    r = solve_plan(ops, [], coverage, catalog, DEFAULT_RULES)
    assert len(r.assignments) == 2
    breaks = {a.break_hour for a in r.assignments}
    assert len(breaks) == 2          # pause a ore diverse
    assert r.gaps == []              # nessun buco: le pause si coprono a vicenda


def test_pinned_assignment_is_kept_even_without_coverage_need():
    # Piano di 2 giorni (1 giorno dovuto). La copertura chiede il lunedì: senza pin
    # il solver sceglierebbe lunedì. Il pin sul martedì forza la variabile, quindi
    # il turno scelto è il martedì e il lunedì resta scoperto.
    tue = MON + timedelta(days=1)
    a = AssignmentData(operator_id=1, team_id=1, date=tue, start_hour=9, end_hour=17)
    r = solve_plan([op()], [], [cov(MON)], [slot(MON), slot(tue)], DEFAULT_RULES, pinned=[a])
    assert r.assignments == [a]
    assert len(r.gaps) == 1
    assert r.unpinned == []


def test_unmatched_pinned_assignment_reported_not_dropped_silently():
    # Il turno pinnato punta a un team che non esiste più nel catalogo (es. il
    # piano è stato riconfigurato): non deve sparire senza traccia, deve finire
    # in `unpinned`.
    a = AssignmentData(operator_id=1, team_id=99, date=MON, start_hour=9, end_hour=17)
    r = solve_plan([op()], [], [], [slot(MON)], DEFAULT_RULES, pinned=[a])
    assert r.assignments == []
    assert r.unpinned == [a]


def test_pinned_days_above_contract_after_absence_keep_plan_feasible():
    # settimana 1 già pianificata lun-ven; dopo la risoluzione arriva una ferie il
    # sabato (dovuti 4 < 5 pinned): l'estensione non deve diventare impossibile.
    days = [MON + timedelta(days=i) for i in range(14)]
    catalog = [slot(d) for d in days]
    pinned = [AssignmentData(1, 1, MON + timedelta(days=i), 9, 17) for i in range(5)]
    absences = [AbsenceData(1, MON + timedelta(days=5), MON + timedelta(days=5))]
    r = solve_plan([op()], absences, [], catalog, DEFAULT_RULES, pinned=pinned,
                   period=(days[0], days[-1]))
    assert r.status != "INFEASIBLE"
    week1 = [a for a in r.assignments if a.date < MON + timedelta(days=7)]
    week2 = [a for a in r.assignments if a.date >= MON + timedelta(days=7)]
    assert {a.date for a in week1} >= {p.date for p in pinned}
    assert len(week1) == 5
    assert len(week2) == 5


def test_absence_on_day_closed_for_operator_teams_does_not_reduce_contract():
    # team 1 aperto lun-ven, team 2 aperto 7 giorni; l'operatore è solo del team 1:
    # la ferie del sabato cade in un giorno di chiusura per lui e non toglie giorni.
    days = [MON + timedelta(days=i) for i in range(7)]
    catalog = [slot(d, team=1) for d in days[:5]] + [slot(d, team=2) for d in days]
    absences = [AbsenceData(1, days[5], days[5])]
    r = solve_plan([op(teams=(1,))], absences, [], catalog, DEFAULT_RULES,
                   period=(days[0], days[-1]))
    assert r.status != "INFEASIBLE"
    assert len(r.assignments) == 5
