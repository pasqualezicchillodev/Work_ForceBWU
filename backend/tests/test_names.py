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
    assert hit_ids("Anna Maria", ["Anna"])[1] != []  # solo la parola dichiarata, non altre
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
