import unicodedata
from types import SimpleNamespace as Op

from app.assistant.names import find, mask, parts, unmask

OPS = [Op(id=1, name="Mario Rossi"), Op(id=2, name="Nicolò Verdi"), Op(id=3, name="Luca D'Angelo"),
       Op(id=4, name="Anna Bianchi"), Op(id=5, name="Anna Neri"), Op(id=6, name="Paolo Di Marco"),
       Op(id=7, name="Rosa"), Op(id=8, name="Giulia Ferrari"), Op(id=9, name="Giulia Ferrari")]


def hit_ids(text, ignored=()):
    matches, doubts = find(text, OPS, ignored)
    return [o.id for h in matches for o in h.ops], [(d.text, d.kind, [o.id for o in d.ops]) for d in doubts]


def test_full_name_and_surname_first():
    assert mask("turni di Mario Rossi", OPS) == "turni di [OP_1]"
    assert mask("rossi mario domani", OPS) == "[OP_1] domani"


def test_accents_and_nfd():
    assert mask("Nicolo Verdi", OPS) == "[OP_2]"
    assert mask(unicodedata.normalize("NFD", "Nicolò"), OPS) == "[OP_2]"


def test_apostrophe():
    assert mask("Luca D'Angelo e Luca D’Angelo", OPS) == "[OP_3] e [OP_3]"


def test_unique_first_name_capitalised():
    assert hit_ids("Mario è in ferie") == ([1], [])


def test_ambiguous_first_name():
    assert hit_ids("Anna è in ferie") == ([], [("Anna", "ambiguous", [4, 5])])
    assert mask("Anna è in ferie", OPS) == "[OP_?] è in ferie"


def test_homonyms():
    assert hit_ids("Giulia Ferrari") == ([], [("Giulia Ferrari", "homonym", [8, 9])])


def test_lowercase_partial_is_doubt():
    assert hit_ids("la rosa è bella") == ([], [("rosa", "lowercase", [7])])
    assert hit_ids("Rosa è qui") == ([7], [])
    assert mask("la rosa", OPS) == "la [OP_7]"


def test_similar_word_is_doubt_but_not_months():
    assert hit_ids("Marioo è in ferie")[1] == [("Marioo", "similar", [1])]
    assert mask("Marioo", OPS) == "Marioo"
    assert hit_ids("a Marzo", ) == ([], [])
    assert hit_ids("a March") == ([], [])


def test_particle_does_not_start_a_match():
    matches, doubts = find("turni di Marco", OPS)
    assert [h.text for h in matches] == ["Marco"] and not doubts
    assert mask("turni di Marco", OPS) == "turni di [OP_6]"


def test_ignored_word():
    assert hit_ids("Rosa è qui", ["rosa"]) == ([], [])
    # solo la parola dichiarata, non altre: Rosa resta un operatore
    assert hit_ids("Anna e Rosa", ["Anna"]) == ([7], [])
    assert hit_ids("Marioo", ["marioo"]) == ([], [])
    assert hit_ids("Mario Rossi", ["Mario Rossi"]) == ([1], [])  # il nome completo si maschera sempre


def test_existing_token_untouched():
    assert mask("[OP_1] e Mario", OPS) == "[OP_1] e [OP_1]"
    assert hit_ids("[OP_12]") == ([], [])


def test_parts():
    _, doubts = find("ciao Anna, ok", OPS)
    assert parts("ciao Anna, ok", doubts) == [
        "ciao ", {"text": "Anna", "candidates": [{"id": 4, "name": "Anna Bianchi"},
                                                  {"id": 5, "name": "Anna Neri"}]}, ", ok"]


def test_unmask():
    assert unmask("[OP_1] e OP_2, op_3.", OPS) == "Mario Rossi e Nicolò Verdi, Luca D'Angelo."
    assert unmask("[OP_99] e OP_99", OPS) == "operatore eliminato e operatore eliminato"
    assert unmask("OP_12x", OPS) == "OP_12x"


def ids(text, ops, ignored=()):
    matches, doubts = find(text, ops, ignored)
    return [o.id for h in matches for o in h.ops], [(d.text, [o.id for o in d.ops]) for d in doubts]


MARIO = [Op(id=1, name="Mario Rossi")]


def test_partial_name_followed_by_other_capitalised_word_is_doubt():
    # "Mario Verdi" non è Mario Rossi: niente segnaposto di Mario senza chiedere
    assert ids("Ferie a Mario Verdi", MARIO) == ([], [("Mario Verdi", [1])])
    assert mask("Ferie a Mario Verdi", MARIO) == "Ferie a [OP_?]"
    # i candidati vengono da entrambe le parole
    assert hit_ids("Ferie a Mario Verdi") == ([], [("Mario Verdi", "extended", [1, 2])])


def test_capitalised_word_before_partial_name_is_doubt_but_not_at_sentence_start():
    assert ids("ferie a Luigi Rossi", MARIO) == ([], [("Luigi Rossi", [1])])
    assert ids("Metti Mario di turno", MARIO) == ([1], [])
    assert ids("Ok. Metti Mario di turno", MARIO) == ([1], [])


def test_extension_skips_particles_and_takes_one_word():
    assert ids("ferie a Mario De Luca Bianchi", MARIO) == ([], [("Mario De Luca", [1])])


def test_no_extension_on_months_days_or_all_caps():
    assert ids("ferie a Mario Lunedì", MARIO) == ([1], [])
    assert ids("FERIE A MARIO VERDI", MARIO) == ([1], [])


def test_typo_and_surname_give_one_doubt():
    assert ids("ferie a Maro Rossi", MARIO) == ([], [("Maro Rossi", [1])])
    assert mask("ferie a Maro Rossi", MARIO) == "ferie a [OP_?]"


def test_ignored_extended_doubt():
    assert ids("Ferie a Mario Verdi", MARIO, ["Mario Verdi"]) == ([], [])


def test_homonyms_declared_not_operator_stop_asking_but_stay_masked():
    assert hit_ids("Giulia Ferrari", ["Giulia Ferrari"]) == ([], [])
    assert mask("Giulia Ferrari", OPS, ["Giulia Ferrari"]) == "[OP_?]"


SHORT = [Op(id=1, name="Jo Smith"), Op(id=2, name="Li Wu"), Op(id=3, name="Paolo Di Marco")]


def test_two_letter_names_capitalised_are_doubts():
    assert ids("Jo lavora domani?", SHORT) == ([], [("Jo", [1])])
    assert ids("turni di Wu", SHORT) == ([], [("Wu", [2])])
    assert mask("turni di Wu", SHORT) == "turni di [OP_2]"
    assert ids("jo e wu", SHORT) == ([], [])  # minuscole: troppe parole comuni
    assert ids("Di chi è il turno?", SHORT) == ([], [])  # particella, non nome


def test_capitalised_weekday_that_is_a_name_is_doubt():
    ops = [Op(id=1, name="Domenica Russo")]
    assert ids("Domenica chi lavora?", ops) == ([], [("Domenica", [1])])
    assert ids("Domenica Russo lavora?", ops) == ([1], [])


TWO = [Op(id=1, name="Mario Rossi"), Op(id=2, name="Luca Bianchi")]


def test_conjunctions_and_prepositions_are_not_particles():
    # "e", "a" non sono particelle di un cognome: due persone restano due
    assert ids("Ferie a Mario e Luca", TWO) == ([1, 2], [])
    assert mask("Ferie a Mario e Luca", TWO) == "Ferie a [OP_1] e [OP_2]"
    assert ids("Sposta Mario a Milano", TWO) == ([1], [])


def test_capitalised_acronym_does_not_extend_a_name():
    assert ids("Chiedi a Mario CEO", TWO) == ([1], [])


def test_ignored_word_is_not_swallowed_by_the_next_name():
    assert ids("Ferie per Luca Mario", TWO, ["Luca"]) == ([1], [])


def test_uppercase_surname_is_doubt_but_not_acronyms():
    # "Mario COLOMBO" non è Mario Rossi: il cognome in maiuscolo non è una sigla
    assert hit_ids("Mario COLOMBO è malato")[1] == [("Mario COLOMBO", "extended", [1])]
    assert hit_ids("ferie a COLOMBO Mario")[1] == [("COLOMBO Mario", "extended", [1])]
    assert hit_ids("Mario ROSSI") == ([1], [])
    assert hit_ids("Mario CEO") == ([1], [])
