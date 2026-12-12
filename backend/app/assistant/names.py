"""Pseudonimizzazione dei nomi degli operatori verso il provider AI: `[OP_<id>]` al posto del nome.

Funzioni pure su una lista di operatori (con .id e .name). Riconoscimento per parole, senza
distinguere maiuscole e accenti; vedi l'issue #34 per le regole.
"""
import re
import unicodedata
from difflib import SequenceMatcher
from typing import NamedTuple

from app.i18n import t

_TOKEN = re.compile(r"\[OP_(?:\d+|\?)\]")
_WORD = re.compile(r"[^\W\d_]+")
_GAP = re.compile(r"[  '’\-]+")
_UNMASK = re.compile(r"\[OP_(\d+)\]|\bOP_(\d+)\b", re.IGNORECASE)

# particelle dei cognomi: "turni di Marco" non deve agganciare "Paolo Di Marco" da "di"
_PARTICLES = {"del", "della", "dello", "dei", "degli", "delle", "dal", "dalla", "dallo", "dai",
              "dagli", "van", "von", "der", "den", "dos", "das"}
# "Marzo" somiglia a "Marco": mesi e giorni non sono mai nomi simili
_CALENDAR = {"gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto",
             "settembre", "ottobre", "novembre", "dicembre", "lunedi", "martedi", "mercoledi",
             "giovedi", "venerdi", "sabato", "domenica", "january", "february", "march", "april",
             "may", "june", "july", "august", "september", "october", "november", "december",
             "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"}


class Hit(NamedTuple):
    start: int
    end: int
    text: str
    ops: list
    kind: str  # match | homonym | ambiguous | lowercase | similar


def _nfc(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def _norm(word: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", word.casefold())
                   if not unicodedata.combining(c))


def _significant(norm_word: str) -> bool:
    return len(norm_word) >= 3 and norm_word not in _PARTICLES


def _words(text: str) -> list[tuple[int, int, str]]:
    tokens = [m.span() for m in _TOKEN.finditer(text)]
    return [(m.start(), m.end(), _norm(m.group())) for m in _WORD.finditer(text)
            if not any(a <= m.start() < b for a, b in tokens)]


def _contiguous(text, ws, i, j) -> bool:
    return all(_GAP.fullmatch(text[ws[k][1]:ws[k + 1][0]]) for k in range(i, j))


def _scan(text, operators, ignored_words, full_only=False) -> list[Hit]:
    ws = _words(text)
    people = [(o, [w[2] for w in _words(_nfc(o.name))]) for o in operators]
    ignored = {tuple(w[2] for w in _words(_nfc(s))) for s in ignored_words}
    hits: list[Hit] = []
    i = 0
    while i < len(ws):
        j, ops, kind = i, [], None
        # 1. nome completo, nell'ordine o con una rotazione (cognome prima)
        best = 0
        for o, nw in people:
            n = len(nw)
            if (n < 2 or i + n > len(ws) or n < best or not _contiguous(text, ws, i, i + n - 1)):
                continue
            win = [w[2] for w in ws[i:i + n]]
            if any(win == nw[k:] + nw[:k] for k in range(n)):
                if n > best:
                    best, ops = n, []
                ops.append(o)
        if ops:
            j, kind = i + best - 1, "match" if len(ops) == 1 else "homonym"
        elif not full_only:
            w = ws[i][2]
            first_upper = text[ws[i][0]].isupper()
            # 2. nome parziale: la serie più lunga di parole di uno stesso operatore
            if _significant(w):
                cands = [o for o, nw in people if w in nw]
                while cands and j + 1 < len(ws) and _contiguous(text, ws, j, j + 1):
                    nxt = [o for o, nw in people if o in cands and ws[j + 1][2] in nw]
                    if not nxt:
                        break
                    cands, j = nxt, j + 1
                if cands and tuple(x[2] for x in ws[i:j + 1]) in ignored:
                    i = j + 1
                    continue
                if cands:
                    ops = cands
                    kind = ("ambiguous" if len(cands) > 1
                            else "match" if first_upper else "lowercase")
            # 3. parola con la maiuscola simile a un nome
            if kind is None and first_upper and len(w) >= 4 and w not in _CALENDAR \
                    and (w,) not in ignored:
                ops = [o for o, nw in people
                       if any(_significant(x) and SequenceMatcher(None, w, x).ratio() >= 0.8
                              for x in nw)]
                kind = "similar" if ops else None
        if kind:
            hits.append(Hit(ws[i][0], ws[j][1], text[ws[i][0]:ws[j][1]], ops, kind))
        i = j + 1
    return hits


def find(text: str, operators, ignored_words=()) -> tuple[list[Hit], list[Hit]]:
    hits = _scan(_nfc(text), operators, ignored_words)
    return ([h for h in hits if h.kind == "match"], [h for h in hits if h.kind != "match"])


def parts(text: str, doubts: list[Hit]) -> list:
    """Il testo a pezzi: stringhe e dubbi, che il client ricompone dopo la scelta dell'utente."""
    text = _nfc(text)
    out: list = []
    pos = 0
    for d in doubts:
        if d.start > pos:
            out.append(text[pos:d.start])
        out.append({"text": d.text, "candidates": [{"id": o.id, "name": o.name} for o in d.ops]})
        pos = d.end
    if pos < len(text):
        out.append(text[pos:])
    return out


def mask(text: str, operators, ignored_words=(), full_only=False) -> str:
    """Sostituisce i nomi con il segnaposto; dove non si chiede più all'utente (cronologia
    vecchia, risultati degli strumenti) un nome ambiguo diventa `[OP_?]`."""
    text = _nfc(text)
    out, pos = [], 0
    for h in _scan(text, operators, ignored_words, full_only):
        if h.kind == "similar":
            continue
        token = f"[OP_{h.ops[0].id}]" if h.kind in ("match", "lowercase") else "[OP_?]"
        out += [text[pos:h.start], token]
        pos = h.end
    return "".join(out) + text[pos:]


def unmask(text: str, operators) -> str:
    by_id = {o.id: o.name for o in operators}

    def name(m):
        return by_id.get(int(m.group(1) or m.group(2))) or t("operator_deleted")

    return _UNMASK.sub(name, text)
