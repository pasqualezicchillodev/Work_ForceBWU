# Product

## Register

product

## Users

Responsabili di turno e coordinatori operativi di team con copertura oraria
continuativa (call center, presidi, servizi con finestra di servizio giornaliera).
Non sono utenti tecnici e non usano l'app tutto il giorno: ci entrano a inizio
mese per generare il piano, e poi ci tornano a raffica quando qualcosa cambia
(un'assenza, un buco di copertura, uno straordinario da confermare).

Il lavoro reale è quasi sempre lo stesso: guardare la griglia operatori × giorni,
individuare dove manca gente, spostare o correggere un turno, salvare. È un
compito di scansione visiva seguito da micro-editing, non di lettura di report.

## Product Purpose

Genera piani turni con un solver che rispetta vincoli hard (ore giornaliere
fisse per operatore, pausa pranzo sui turni da 8h, assenze) e minimizza le
violazioni soft (omogeneità settimanale degli orari, distribuzione del carico).
Poi lascia all'utente il controllo manuale: il solver propone, la persona
decide.

Il successo è che il responsabile chiuda il piano del mese senza aprire Excel,
e che quando arriva un'assenza dell'ultimo minuto riesca a rimediare in meno di
un minuto.

## Brand Personality

Sobrio, denso, silenzioso. L'interfaccia non deve farsi notare: è uno strumento
che si usa sotto pressione, con un turno scoperto e qualcuno che aspetta una
risposta. Voce in italiano, diretta, senza gergo gestionale. Le etichette dicono
cosa succede ("Rigenera", "Salva", "Ore mancanti"), non cosa sono.

## Anti-references

- **Dashboard di monitoraggio.** Big number + label + grafichino, ripetuto in
  griglia di card. Le metriche qui sono un colpo d'occhio, non il contenuto:
  chi apre un piano vuole vedere la griglia, non il suo riassunto.
- **Tool consumer sovra-animati** (Monday, Asana). Ogni transizione decorativa
  è tempo tolto a chi sta rimediando a un buco di copertura.
- **ERP di vecchia scuola.** Densità sì, ma non a costo della leggibilità:
  niente testo grigio chiaro, niente tabelle senza gerarchia.
- **Modali per ogni conferma.** Se una barra inline basta, la modale è pigrizia.

## Design Principles

- **La griglia è il prodotto.** Tutto il resto è cornice e ha un budget
  verticale. Nessun elemento di contorno può spingere la griglia fuori dalla
  prima schermata.
- **Il contesto non scorre via.** Giorni, settimane, nomi degli operatori e
  totali restano ancorati mentre si naviga: una cella senza intestazione visibile
  è una cella illeggibile.
- **Densità leggibile.** Numeri tabulari, contrasto del testo ≥4.5:1, colore
  usato per lo stato (coperto / parziale / scoperto) e mai per decorazione.
- **Tutto raggiungibile da tastiera.** L'editing dei turni è la funzione
  centrale: se si fa solo col mouse, metà del lavoro è più lento del necessario.
- **Lo stato non salvato si dichiara.** Mai disabilitare un comando senza dire
  perché; mai perdere una modifica in silenzio.

## Accessibility & Inclusion

Obiettivo WCAG 2.1 AA. In concreto:

- Contrasto ≥4.5:1 sul testo normale, ≥3:1 su testo grande e bordi che
  veicolano informazione.
- Il colore non è mai l'unico canale: copertura e assenze portano sempre anche
  un numero o un codice testuale (FER / PER / MAL).
- La griglia turni espone semantica `grid` / `row` / `gridcell` con roving
  tabindex e navigazione a frecce.
- Focus visibile ovunque (`:focus-visible` di base in `index.css`, ring interno
  nelle celle adiacenti della griglia).
- Interfaccia interamente in italiano, formati `GG-MM-AAAA` e `HH:MM`
  (`frontend/src/lib/format.ts`).

## Visual system

La palette è già committata in `frontend/tailwind.config.js` e va preservata:
off-white `#F9F5F1` come "bianco" globale, accento violetto polveroso (`brand`,
hue OKLCH 297, chroma bassa), neutri greige caldi (hue 80), semantici mappati
sulle scale Tailwind (emerald / amber / red / sky). Font: Inter. Ombre: `card`
ed `elevated`. Le nuove superfici usano questi token, non ne introducono altri.

Tema chiaro e scuro: lo scuro, con lo stesso viola del brand, segue l'impostazione
di sistema finché l'utente non sceglie con il pulsante nella barra in alto.
