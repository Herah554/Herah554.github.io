# Diplom-is MES — Produksjonssystem

Webbasert MES/OEE-system for Diplom-is iskremfabrikk. Bygget og vedlikeholdt av David (MasterDavid).
**All kommunikasjon på norsk.**

## Arkitektur

```
Siemens S7-1500 PLS → bridge.py (OPC-UA, fabrikk-PC) → Firebase RTDB → GitHub Pages (denne repoen)
```

- **Frontend:** Ren HTML/CSS/JS — ingen rammeverk, ingen build-steg. Hostes på GitHub Pages (herah554.github.io).
- **Backend:** Firebase Realtime Database + Firebase Auth (e-post/passord).
- **PLS-bro:** `bridge.py` (i repoet) kjøres manuelt på fabrikk-PC (`C:\Users\Teknisk-Felles\Documents\`, startes med `py bridge.py`). Leser OPC-UA hvert sekund. Linjene er en konfigtabell (`LINJER`); nullpunktet for dagstellingen lagres i Firebase så en omstart ikke nullstiller dagen (se Databasestruktur).

## Firebase

- Prosjekt: `messystem-f14dd`
- Database: `https://messystem-f14dd-default-rtdb.firebaseio.com`
- apiKey: `AIzaSyCL4x1KNwgeDxqTFeP32BndJgH4B5MworQ` (ligger i alle HTML-filer — normalt for Firebase)
- **Sikkerhet PÅ (publisert 02.09.2026):** `database.rules.json` er live. Alt krever innlogging, skriving er rollestyrt. Verifisert: uinnlogget `curl` mot basen gir HTTP 401. Broen skriver som `bridge@diplom-is.no` (uid 7SzoHTYmZrg8QCT5jOXTRUCa6Ax2, role=bridge) via `bridge_auth.py`. Endrer du reglene, test i Rules playground først — en for streng regel stopper natt-drift.
- bridge.py logger inn via `bridge_auth.py` (ID-token). API-nøkkel-fallbacken finnes fortsatt i koden, men gir nå HTTP 401 mot de publiserte reglene — så broen MÅ ha `bridge_pw.txt` for å skrive.

### Databasestruktur
- `events/` — nedetidshendelser `{line, machine, cause, duration(min), severity, comment, ts, wholeLine, source:"opc"|undefined, unhandled:bool, handledAt, handledBy, product, editedAt, editedBy, editedByName, editReason, edits[]}`. Redigering (✎ i Siste hendelser, alle roller, ikke på ubehandlede) krever begrunnelse; `edits[]` = `{at, by, byName, reason, changed[], before{}}` per endring, og «Redigert av X — grunn» vises i Siste hendelser og loggen. `product` (24.09.2026) = produktet som kjørte: settes fra `active_product` ved manuell registrering, av bridge.py på OPC-hendelser (`aktivt_produkt()`), og kan endres i behandlingsmodalen («Produkt som kjørte»). Eldre hendelser uten feltet får produkt fra `shiftReports/{dato}/{lk}.produkt` (`evtProduct()` i index + rapporter). «Nedetid per produkt» i rapporter.html summerer per produkt i valgt periode/linje.
- `settings/` — `{globalGoal, oeeGoal, defaultDayHours, resetTime:"HH:MM", lineGoals{}, oeeGoals{}, prodPlan{lk:{weekHours}}, machines{lk:[navn]}, causes{lk__mk:[årsak]}, generalCauses[], plannedStops[], products{lk:[{name,eskerPerDpack}]}, dashboards{id:{name,widgets{...}}} (se egen seksjon)}`
- `deleteRequests/{id}` — slettesøknader `{line, from, to, reason, requestedBy, requestedByName, requestedAt, affectedCount, status:"pending"|"approved"|"rejected", decidedBy, decidedByName, decidedAt, decisionNote, deletedCount, eventId?, eventLabel?}`. Med `eventId` gjelder søknaden ÉN hendelse («🗑 Be om sletting» i hendelsesloggen for operatører) og godkjenning sletter bare den; uten gjelder den et tidsrom på en linje. Operatører kan aldri slette direkte (regler + UI); master/leder (for egne linjer) godkjenner.
- `users/{uid}` — `{name, email, role:"master"|"leder"|"linjeoperator", lines[], dashboardId, shiftAccess:bool, boardAccess:bool, createdAt}`. `boardAccess` (07.10.2026) = «Tavle-tilgang» i brukere.html: operatører kan redigere tavlene og hake av tiltak; master/leder har det alltid. Håndheves i reglene for `board/` og i UI (`canEdit()` i tavle.html). `lines` brukes av BÅDE operatør (tilgang) og leder (ansvar) — se Roller. **Tilgang (05.11.2026):** `caseLevel` 0–3 = innsyn i saker (0 ingen, 1 åpne, 2 begrenset, 3 høyeste; uten feltet gjelder standard for rollen: master 2, leder og `boardAccess` 1, andre 0), `hide{modul:true}` = sider som er skjult for brukeren (nøklene er `MODS` i nav.js). Begge settes i brukere.html av master/eier. `techAccess` (18.11.2026) = «Teknisk skiftrapport» i brukere.html: kan føre og lese teknisk skiftrapport; master/leder har det alltid. **Brukertyper (24.11.2026):** `type` = `skifttekniker` | `vedlikeholdsleder` (uten feltet er typen lik `role`) og `prodView:true` = ser all produksjon (dashbord uten operatørlås, Rapporter, Produkter). Se Roller.
- `shiftReports/{YYYY-MM-DD}/{lk}` — `{line, date, skift, produkt, aoNr, hastighet, antallBestilt, antallProdusert, planlagteTimer, forsteFylling, sisteFylling, bemanning, grisematKg, reworkKg, ravaresvinn, svinn, kommentar, signatur, savedBy, savedAt}`
- `production/{YYYY-MM-DD}/{lk}/` — `{count, hourly{HH}, _base, _pls, _hbase{HH}}`. `count` = dagens esker. `_base` = PLS-tellerens verdi ved døgnstart, `_pls` = sist sette råverdi, `_hbase` = det samme per time. Skrives av bridge.py og gjør at broen finner nullpunktet igjen etter omstart; går `_pls` bakover er PLS-en nullstilt. Dashbordet leser bare `count` og `hourly`.
- `productHourly/{date}/{lineKey}/{HH}` — esker per time (logges fra åpent dashboard hvert 3. min)
- `active_product/{lk}` — `{product, setAt, setBy, setByName, prev, history{pushId:{from,to,ts,at,by,byName}}}`. Produktbytte på dashbordet (24.09.2026) går via en bekreftelsesmodal som viser «kjører nå (siden, satt av)» → «bytter til», med klokkeslett som kan settes bakover i dag; da stemples `productHourly` om fra det klokkeslettet, og `history` får posten (`at`≠`ts` = etterregistrert). `history` ligger under `active_product` fordi den noden allerede er skrivbar for alle innloggede — ingen regelendring.
- `opc_status/` — `{connected, last_seen, url}`
- `plan/production/{YYYY-MM-DD}/{lk}` — array av `{product, artNr, antall, timer, importedAt, importedBy}` (fra import.html). Er en **logg**: import fletter per dato (`update`), bare datoene i fila erstattes. «Plan mot faktisk» i index.html blar dag for dag (`PVA_OFF`), regner tempo/«ferdig ca.»/«målet nådd kl.» fra `production/{dag}/{lk}/hourly` i produksjonsdag-rekkefølge fra `resetTime` (`_dayHours`, `_reachedAt`, `_paceNow`). Antall antas å være samme enhet som tellingen (dpack).
- `plan/shift/{YYYY-MM-DD}/{lk}` — `{skift, bemanning, product, importedAt, importedBy}`
- `rca/` — saker og rotårsak (05.11.2026): `reports/{id}` = `{text, line, where, when, done, createdAt, createdBy, createdByName, caseId|null, archived, mesEventId?, machine?, cause?}`; `cases/{id}` = `{nr, title, priority:low|medium|high, stage:opprettet|undersoker|bekreftet, status:open|archived, owner, ownerName, participants{uid:navn}, line, where, machine, cause, problem, facts{}, comments{}, followers{uid:true}, causes{id:{cat,text,flag:mulig|ikke,klass:rot|medv|symptom|ikke,whys{id:{text,at}}}}, rcaDone{by,at}, actions{id:{type:korr|foreb,text,owner,ownerName,due,pdca:ikke|plan|do|check|act|lukket|na,effect,createdAt,closedAt,closedBy}}, meetings{}, std, conclusion, recurringId, log{}, archiveComment, archivedAt, archivedBy}`; `recurring/{id}` = `{name, description, createdAt, createdBy}`; `counter` = løpenummer (transaksjon). Regler: skriving krever master/leder/`boardAccess`, MEN alle innloggede kan OPPRETTE en rapport (`reports/$id` når den ikke finnes) og sette sin egen `cases/$cid/followers/$uid`. Eldre flate `rca/{pushId}`-analyser fra første versjon vises ikke lenger. **Tilgangsnivå = node:** sakene ligger i `rca/cases` (Åpen), `rca/cases2` (Begrenset) eller `rca/cases3` (Høyeste), og reglene gir lesetilgang per node — RTDB kan ikke filtrere en liste per barn, så nivået MÅ være nodevalget. Å endre nivå flytter saken (`moveCase`); `cp(id)` gir stien. `reports`, `recurring` og `counter` krever nivå 1, men alle innloggede kan fortsatt OPPRETTE en rapport. Saker kan ha `demo:true`.
- `system/owner` — uid til **eieren** (nivået over master, 05.11.2026). Kan bare settes av en master når den er tom («Gjør meg til eier» i brukere.html), deretter bare av eieren selv. Eieren har fortsatt `role:"master"` i `users/`, så all eksisterende master-kode virker — eierskapet er bare denne ene noden.
- `techReports/{YYYY-MM-DD}/{dag|kveld|natt}` — teknisk skiftrapport (18.11.2026): `e/{id}` = `{line, area, text, ao, status:"oppf"|"ok", initials, by, byName, at, editedBy?, editedAt?, done?:{by,byName,initials,at,note}}` og `none` = `{by,byName,initials,at}` («ingenting å melde» — skiftet regnes som ført). Nattskift over midnatt ligger på datoen det starter.
- `techOpen/{id}` — kopi `{date, skift, line, area, text, ao, initials, byName, at}` av hver post som trenger oppfølging og ikke er fulgt opp. Tavla og Oppfølging-fanen leser bare denne, så en gammel oppfølging aldri faller ut av et datovindu. **Skrives alltid sammen med posten i én `update`** (`saveEntry` i teknisk.html, `.tdone` i tavle.html) — skriv aldri til `techReports` uten å oppdatere `techOpen`.
- `settings/techLines` (linjene i teknisk rapport, standard `DEF_LINES`), `settings/techShifts` `{dag,kveld,natt,helg}` (hvilke skift loggen forventer rapport fra) og `settings/techStart` (dato loggen teller fra; tom = første dag noe er skrevet).
- `board/` — tavledata (07.10.2026), alle innloggede kan lese/skrive (egen regel): `day/{dato}/{lk}/{maal|faktisk|svinn|kommentar}` og `day/{dato}/hms/{maal|faktisk|kommentar}` (manuelle tall/overstyring, delt av alle tavler), `week/{YYYY-Www}/{lk|hms}/{maal|faktisk}`, `items/{scope}/{id}` = `{text, ansvar, frist, done, createdAt, createdBy, doneAt, doneBy}` der scope = lk(linje) (deles av Teknisk og linjetavla) eller menneske|kvalitet|effektivitet|annet, `notes/{tavle}/{nøkkel}` = tekst (prio1-3, fokus1-3, info1-3, risiko, omst_{lk}_fra/til). Hvert felt får en søsken-node `{felt}_by = {by, at}`. `log/{pushId}` = `{type:add|done|undone|delete|edit, at, by, board, scope?, id?, text?, path?, before?}` — vises som «Logg — siste endringer» nederst på hver tavle. Linjetavlene har eget HMS-kort som skriver `day/{dato}/{lk}/hms_maal|hms_fakt` og `week/…/{lk}/hms_maal|hms_fakt`; HMS-raden i måltall på hoved/teknisk gjelder hele fabrikken. Skriving krever master/leder eller `boardAccess`. `day/{dato}/{lk}/ao` (18.11.2026) = AO-nr skrevet inn på tavla; uten det vises `shiftReports/{dato}/{lk}.aoNr` som auto.
- `settings/calIgnoreBefore/{lk}` — tidsstempel; timer før dette foreslås ikke for kalibrering («Avvis alle over 100 % og start på nytt» i kalibreringsmodalen, 24.09.2026). Loggen får én post med `decision:"reset"`.
- `calibrationReviews/{lk}/{pushId}` — logg over kapasitetskalibrering: `{ts, by, byName, line, product, dateKey, hour, dpk, impliedRateDpk, impliedCap, currentCap, pct, decision:"accept"|"reject", newCap, comment}`
- `pwResets/` — **fjernet.** Lagret passord i klartekst; erstattet av Firebase sin e-postflyt og stengt i reglene.
- `settings/dashboards/{id}` — **delte** dashboard-maler (master): `{name, widgets{key:{on,order,w}}, createdAt, createdBy, updatedAt, updatedBy}`
- `userDashboards/{uid}/{id}` — brukerens **egne** maler, samme form
- `settings/shiftTemplates/{id}` — skiftmaler: `{name, start, end, bemanning, color}`
- `shiftPlan/{YYYY-MM-DD}/{lk}/{pushId}` — skiftbobler: `{tplId, name, start, end, bemanning, color, addedAt}`

### Widgets og dashboard-maler
Dashboardet er 21 widgets i et 12-kolonners rutenett (`#wgrid`). Widgetene lager **ikke** ny
markup — `buildWidgets()` adopterer elementer som allerede finnes og flytter dem inn i
rutenettet, så alle id-er, lyttere og Chart.js-instanser overlever. `els`-syntaksen er `#id`
eller `#id^.klasse` (nærmeste forelder). Fanebarene `#main-tabs` og `#nd-tabs` skjules fordi
hver fane er blitt egen widget, og `renderAll` tegner derfor både OEE og Produksjon i stedet
for én av gangen. Dra bruker pointer events (ikke HTML5 drag-and-drop) så det virker med mus
og finger på fabrikkens eldre Chrome.

Registeret (`WIDGETS`, `GRID_COLS`, `MIN_H`, `stdWidgets`, `normWidgets`) ligger i
**`dashboard-widgets.js`** fordi to sider bruker det — legges en widget til der, dukker den
opp begge steder. Layoutmodellen er `widgets:{key:{on,order,w,h}}` der `w` er kolonner 1–12
og `h` er høyde i piksler, eller 0 for innholdsstyrt. Med satt høyde strekkes kortet og
grafen; bare `.card`, `.cp` og `.prod-view` vokser — fanelinjer må beholde naturlig høyde,
ellers stables knappene loddrett.

Oppsett gjøres **bare** i dashbord.html, på et lerret av plassholdere — det er upraktisk å
dra på levende Chart.js-flater. index.html har ingen redigering igjen, bare en bytter
(⚙ Dashbord) og en lenke videre. Det var tre steder å redigere det samme; nå er det ett.

`users/{uid}.dashboardId` er "std" (innebygd standard, kan ikke slettes), "sh:<id>" (delt mal)
eller "me:<id>" (egen mal). **Linjeoperatører kan ikke bytte mal** — de følger den de er
tildelt. Det håndheves tre steder: bytteren skjules, dashbord.html avviser dem, og reglene
tillater bare ikke-operatører å skrive eget `dashboardId` eller egne `userDashboards`.
Ellers kunne en operatør skru av «Registrer hendelse» og miste evnen til å melde stopp.

Slettes en mal, settes alle som har den tildelt tilbake til Standard i samme operasjon.
Uten det ville `dashboardId` pekt på noe som ikke finnes.

`index.html?dash=<id>` viser en mal midlertidig uten å lagre valget — brukes av
«Forhåndsvis» i dashbord.html.

### Skiftkalender
Maler settes opp i innstillinger.html og legges inn per linje og dato som bobler.
**Skiftkalenderen er ENESTE kilde til planlagt tid (22.09.2026).** Ukesplanen («Produksjonstid»
per linje) er fjernet fra Innstillinger; `settings/schedule/{lk}` lever bare videre for `breaks`
(pauser), som fortsatt trekkes fra. Ingen bobler den dagen = ingen plan = OEE måles ikke.
Integrasjonen er ett punkt: `dayWindows(line,dateObj)` = `shiftWindowsFor()||[]`. Samme kode i
index.html OG rapporter.html (rapporter hadde tidligere sin egen ukesplan-kopi uten shiftPlan —
OEE var derfor ulik på dashbord og i rapporter). rapporter laster hele `shiftPlan`, index et
3-måneders vindu. skiftrapport.html henter «planlagte timer» fra boblene. `prodIntervalsForDate`, `plannedMinForDate` og `plannedMinFullDay`
bygger alle på den, så nedetid og OEE kan ikke komme i utakt. Pauser er en egenskap ved linja og
trekkes fra i begge tilfeller (`_subBreaks`, som også trekker pausen +1440 min for vinduer som går forbi
midnatt). **Bobler over midnatt teller i sin helhet på dagen de starter (22.09.2026)**: 22:00–06:00 gir
vinduet [1320,1800] — minutter forbi 1440 er neste kalenderdag. `plannedMinForDate` klipper mot nå i
absolutt tid, så et nattskift fra i går teller til det er ferdig. Ikke legg natt-timene inn på neste dag
også, da dobbelttelles de. Tellingen bør følge samme døgn: sett `resetTime` til skiftstart (06:00).
Samme +1440-regel i rapporter.html, skiftrapport.html (`plannedHours`) og innstillinger (`durMin`).
index.html laster bare et tre måneders vindu av
`shiftPlan` (`orderByKey/startAt/endAt`), ellers ville noden vokse uten grense i minnet.

Kalenderen viser ISO-ukenummer og norske helligdager. `easterSunday()` (anonym gregoriansk
algoritme, verifisert 2024–2030) driver de bevegelige. Røde dager = lovfestede helligdager +
søndager; julaften og nyttårsaften merkes gult siden de i praksis er halve dager, men ikke er
røde. Kopiering finnes på tre nivåer: utklippstavle for enkeltdager (`DAY_CLIP`), «→ Neste dag»,
og ⧉ per ukerad som kopierer uka sju dager fram. Innliming **erstatter** måldagen for den linjen
— tomme kildedager tømmer målet, ellers ville rester bli stående. Derfor laster
innstillinger.html en måned pluss buffer (−7/+14 dager), så ukekopiering ser dagene den skriver.

### Chatbot
Lokal databot i index.html — ingen API-nøkkel, ingen server. `botLocal()` tolker norske
spørsmål (nedetid, OEE, produksjon, verste maskin/årsak, status, ubehandlede) og regner svarene
med de **samme** funksjonene som dashboardet (`downtimeForDates`, `oeeOutput`, `eskerFor`), så
tallene stemmer alltid med skjermen. `botAsk()` er eneste inngang: sett `BOT.backend='api'` og
`BOT.endpoint` til en proxy-URL for å bytte til Claude API senere. **Nøkkelen skal aldri i denne
repoen** — siden er offentlig. `botContext()` sender et kompakt sammendrag, aldri hele databasen.

### Roller (22.09.2026)
- **eier** (05.11.2026) — nivået over master; `system/owner` = uid. Bare eieren kan opprette, endre og slette mastere, gi innsynsnivået «Høyeste» (3) i saker, og bestemme hvilke sider en master ser. Eieren ser alltid alle sider og alle saker. Før en eier er satt, virker alt som før (master styrer alle). Reglene håndhever dette: `users/$uid` kan skrives av eier, av master når målet verken er eller blir master, og av leder for operatører; `caseLevel` over 2 eller over masterens eget nivå avvises.
- **Sidetilgang** (`hide`) styrer hva som VISES: nav.js fjerner siden fra menyen og sender brukeren til dashbordet hvis den åpnes direkte. Det er ikke en databasesperre — dataene bak Rapporter, Tavle osv. er fortsatt lesbare for innloggede. **Innsyn i saker** (`caseLevel`) ER en databasesperre. Kjent hull: en master som er strupet kan fortsatt opprette en leder/operatør-bruker med standardnivå; skjul Brukere-siden for den masteren hvis det er et problem.
- **Brukertyper (24.11.2026)** — rettighetene (regler og sidenes auth-kode) bygger fortsatt på de tre grunnrollene i `role`. `type` skiller folk ut i Brukere og i merket øverst til høyre, og styrer forvalgene ved opprettelse. Definert ett sted: `TYPES` i nav.js (`window.userTypes`, `userTypeOf`, `userLabel`) — ny type = én linje der. **Skifttekniker** = `role:linjeoperator` + `type:skifttekniker` + `prodView:true` + `techAccess:true`, uten `shiftAccess`, `lines` = alle: ser all produksjon (dashbordet i ledervisning via `isOpView()`, Rapporter, Produkter) og fører teknisk skiftrapport, men kommer ikke inn i produksjonens skiftrapport og tvinges ikke inn i «Behandle nå». **Vedlikeholdsleder** = `role:leder` + `type:vedlikeholdsleder`: som leder, men i Brukere ser og oppretter hen skiftteknikere i stedet for linjeoperatører (`onMyLines`, `lederMakes()`); en produksjonsleder ser ikke teknikerne. Ingen regelendring trengs — en tekniker er en `linjeoperator` for reglene, så leder-regelen dekker det. `prodView` er bare visning (lesing er åpen for alle innloggede uansett).
- **master** — alt. Eneste som ser Import og Logg & data, og eneste som kan opprette ledere/mastere og slette brukere.
- **leder** — knyttes til linjer via `lines[]` (hukes av i brukere.html). Lederen ser bare sine linjer i
  Innstillinger (linjekort, produkter, skiftkalender, skiftmaler), Skiftrapport (skjema og historikk) og
  Brukere (bare operatører på egne linjer; kan opprette/redigere operatører der, ikke slette). Behandler
  sletteforespørsler bare for egne linjer. Globale innstillinger, dashboard-maler, planlagte stopp og
  generelle årsaker er master-only. **Leder uten linjer = alle linjer** (bakoverkompatibelt for eldre
  ledere). Dashbordet og Rapporter er IKKE linjefiltrert for leder — bevisst, de er lesing.
- **linjeoperator** — dashbord på egne linjer, registrerer hendelser, kan ikke slette (søker i stedet).
- Reglene håndhever: leder kan bare skrive `users/{uid}` når rollen er/blir `linjeoperator`. At linjene
  er lederens egne, håndheves bare i UI (arrays kan ikke sjekkes i RTDB-regler). Linjefiltrering i
  `settings`/`shiftPlan` er også bare UI — leder har skrivetilgang til hele noden.

### Nøkkelfunksjon
`lk(line)` = linjenavn med mellomrom/skråstrek → `_` (f.eks. "Løp 1" → "Løp_1"). Maskinnøkkel: `lk(line)+'__'+lk(machine)`.

## Filer i repoet

- `index.html` — hoveddashboard (KPI, OEE/Produksjon-faner, nedetidsanalyse, registrering, hendelseslogg, ubehandlet-banner + behandlingsmodal, dashboard-maler via `applyDashboard()`)
- `innstillinger.html` — mål, resetTime, planlagte stopp, årsaker (master); per linje: mål/maskiner/årsaker/pauser/produkter + skiftmaler og skiftkalender (master og leder, leder ser bare egne linjer)
- `brukere.html` — brukeradmin (master + leder): opprett/rediger bruker, rolle, linjer, dashboard-mal, `shiftAccess`-avkryssing. Leder ser og lager bare operatører på egne linjer **24.11.2026:** rollevelgeren viser brukertypene (Linjeoperatør, Skifttekniker, Leder (produksjon), Vedlikeholdsleder, Master); lista er gruppert med overskrift per type og **eieren øverst**. Skifttekniker får ingen linjevalg (alle linjer) og forvalgt teknisk skiftrapport (`typeChanged`).
- `tavle.html` — whiteboard-tavler etter fabrikkens fysiske tavler (07.10.2026). Tre typer, valgt med knapper eller `?tavle=hoved|teknisk|<lk>` (huskes i localStorage; operatør med én linje åpner sin): **Hovedtavle** (måltall per linje med i går/i dag + svinn % + uke, kolonner Menneske/Kvalitet/Effektivitet-kost som punktlister, dagens største risiko, informasjon, ukentlige prioriteringer), **Teknisk** (måltall kompakt, Tiltak i dag per linje + Annet, omstilling fra/til, linje prio, ukentlig fokus, info), **én per linje** (store kort for mål/faktisk/OEE/nedetid/svinn/uke, tiltak, kommentar, største stopp, omstilling, risiko, fokus, info). Alle felt er `contenteditable` «blobber» (`cell()`, lagres ved blur til `data-path`, Enter = ferdig, Esc = angre, tomt felt fjerner noden); punkter (`itemsHTML`) har ferdig-hake, ansvar, frist, slett — ferdige vises 20 t. **Auto-verdier:** mål = plan fra importen, faktisk = tellingen på linjer i `AUTO_LINES` (Glacier); merket «auto», kan overstyres, tøm feltet for å få auto tilbake. Andre linjer (også Soft is/Miks/Pallerom som ikke er MES-linjer) skrives inn for hånd. Uke-faktisk summerer dagene. «Vis detaljer» viser de gamle dataseksjonene (status, per linje, største stopp, uke, skiftrapporter, plan, åpne saker). ⛶ fullskjerm skalerer alt til skjermen (`fitScreen`, hopper over mens noen skriver); A−/A+/Tilpass ganger opp med `ZOOM` (localStorage `diplomis.tavlezoom`). Knapper og haker bruker delegerte lyttere på `document` — direkte lyttere forsvant når et felt mistet fokus og tavla ble tegnet på nytt mellom mousedown og click. Måltall har %-kolonner (faktisk/mål, grønn ≥100, gul ≥90, rød) for dag og uke. Omstilling finnes bare på linjetavlene. Teknisk har «Største stopp» for dagen på tvers av linjer. Tavle-loggen ligger nederst under «Vis detaljer». **Samme punkt to steder** (lik tekst, `normTxt`, i ulike scopes) merkes «samme punkt på …» og haking følger med (`twins()`). HMS-raden på hoved/teknisk summerer linjetavlenes `hms_fakt`/`hms_maal` automatisk når ingenting er skrevet inn. Tallene (mål/faktisk/svinn/HMS) er felles for alle tavler — samme Firebase-sti; notater og tiltak er per tavle/scope. **OEE-kjernen er kopiert ordrett fra rapporter.html** av `scratchpad/tavle-build.js`. **18.11.2026:** bryter øverst (`VIS`, localStorage `diplomis.tavlevis`, per nettleser) mellom «Mål / produsert» og «Bare %» — gjelder måltall-tabellen og KPI-kortene på linjetavlene; «Mål / produsert» har AO-nr (`aoFor`), mål, faktisk, % og kommentar; «Bare %» viser KUN linje, % produsert, svinn og % for uka (24.11.2026: uten AO-nr og kommentar). Tall skrives inn i «Mål / produsert»-visningen. `techCard()` viser åpne oppfølginger fra teknisk skiftrapport (`techOpen`) på Teknisk (alle) og på linjetavlene (linjas egne); haken «fulgt opp» krever Tavle-tilgang eller `techAccess`.
- `rotarsak.html` — **Saker og rotårsak** (ombygd 05.11.2026 etter OlavaTech, verktøyet fabrikken bruker fra før — samme arbeidsflyt, vårt utseende; menypunkt «Saker»). Én side med undermeny og hash-ruting (`#mottak`, `#sak=<id>` …): **Ny hendelse** (alle innloggede: beskriv, hvor, når, er noe gjort) → **Rapportmottak** (opprett sak fra rapport / koble til eksisterende / arkiver, pluss «Forslag fra MES»: stopp som gjentar seg siste 30 dager uten åpen sak) → **Saker** som tavle (Opprettet sak / Undersøker rotårsak / Rotårsak bekreftet; filtre mine, mine registrerte, høy prioritet, uten ansvarlig, søk) → **sak**: analyseansvarlig og deltakere, hendelsesrapporter, problembeskrivelse, rotårsaksanalyse i seks kategorier (Folk, Arbeidsmåte, Kontroll og data, Omgivelser, Råvarer og emballasje, Maskiner og utstyr) der hver årsak flagges mulig/trolig ikke, fiskebein tegnet som SVG (`fishSVG`), hvorfor-kjede PER årsak med klassifisering (Rotårsak / Medvirkende faktor / Symptom / Ikke relevant), rotårsaksoversikt, «Marker RCA som utført», tiltak delt i korrigerende/forebyggende med ansvarlig, frist, PDCA-status og effektvurdering + smultring, møter, fakta, diskusjon, aktivitetslogg, generert rapport (`reportHTML`, satt sammen av feltene — ingen AI), ferdigstill med arkiveringskommentar. **Tiltak** som tavle på tvers av saker (korrigerende / forebyggende / lukkede / ikke aktuelt; mine, over frist). **Gjentagende** (problemer som samler saker). **Arkivert** (med/uten RCA, arkiverte rapporter). **Mine oppgaver** og **Følger**. MES-kobling: sak med linje (+ maskin/årsak) får stopp siste 90 dager og «Virket det?» (før/etter lukket tiltak eller arkivering) regnet fra `events/`; `rotarsak.html?event=<id>` (🔍 i dashbordet) åpner Ny hendelse forhåndsutfylt. Lagring per felt ved `change` (`data-save`), alle knapper via delegerte lyttere (`data-act`/`data-add`/`data-del`/`data-go`); re-tegning utsettes mens noen skriver (`typing()`/`_dirty`). **Ikke med:** AI-delene (krever nøkkel på server, se Chatbot) og bilder/vedlegg (krever Firebase Storage). Bruk aldri `db.ref(sti + '/')` med skråstrek til slutt. **Demo-saker:** master har kortet «🎬 Demo-saker» nederst på Mine oppgaver — `loadDemo()` skriver fem saker i ulike stadier (én arkivert), ni rapporter (tre i mottaket) og to gjentagende problemer, alt merket `demo:true` og med ekte løpenummer fra `rca/counter`; `removeDemo()` sletter bare det som har merket. Demo-saker har «demo»-merke på kortet. **Assistent uten AI (05.11.2026):** alt er faste regler og lister som regnes i nettleseren — `advise(c)` (sjekkliste → «Neste steg» i Saksassistent og i rapporten), `suggestCauses` (rotårsaker i lignende saker + stopp i MES + ordlista `KB` med typiske årsaker per tema + generelle spørsmål `GEN`), `suggestActions` (maler per kategori i `TILTAK`), `similarCases` (ordoverlapp + linje/maskin), `titleFor`/`prioFor` ved opprettelse, utkast til problembeskrivelse/standardisering/konklusjon («Bruk forslaget»), `reportHTML` (automatisk rapport per sak) og fanen **Rapport** (`vRapport`, forbedringsrapport for 30/90/365 dager). Ny typisk årsak = én linje i `KB`. `mesFor` teller ikke planlagte stopp når saken ikke har årsak; uten maskin/årsak gjelder MES-tallene hele linja, og da dømmer ikke assistenten effekten. **Tilgang:** `MY_LEVEL` avgjør hvilke noder som lyttes på; nivå 0 ser bare «Meld en hendelse». Nivået på en sak settes i «Tilgang»-velgeren øverst i saken.
- `produkter.html` — produktoversikt (master/leder, leder bare egne linjer): søk på art.nr/navn/gruppe/linje, periode, sorterbar tabell med kjøringer, timer, dpack, snitt dpk/t, effektivitet, nedetid totalt/per kjøring/ved oppstart (2 første timer), svinn. Klikk på rad → KPI-er, grafer (effektivitet og nedetid per kjøring), kjøringstabell, nedetid per årsak, produktbytter, hendelser, skiftrapporter, med fritekstfilter. Kjøring = sammenhengende stemplede timer (`productHourly`) med samme produkt på linja; timene slås opp i absolutt tid via resetTime (`hourTs`), så kjøringer over midnatt henger sammen.
- `rapporter.html` — år/måned/uke-oversikter, sammenlign år, hastighet per produkt (master/leder)
- `teknisk.html` — **Skiftrapport teknisk** (18.11.2026), etter teknisk avdelings Excel-ark: velg dato og skift (Dag/Kveld/Natt-knapper, foreslås fra klokka og `settings/shiftTimes`), én blokk per linje/maskin med rader Området · Beskrivelse · AO · Status (Trenger oppfølging / Trenger ikke) · Bruker (fullt navn fra innloggingen, kan ikke skrives — David ville ha navn, ikke initialer; `initials` lagres fortsatt, men vises bare på eldre poster uten `byName`). Ingen lagre-knapp: feltene lagres 0,7 s etter siste tastetrykk og ved blur (`commit`, `PEND`, `flush()` før alt som tegner på nytt — på iPhone mister ikke et tekstfelt fokus når man trykker en knapp, så `change` alene mister tekst). Fanen **Oppfølging** (åpne + fulgt opp siste 30 dager, med notat om hva som ble gjort) og **Logg** (måned for måned: hvilke skift er ført, hvilke mangler; master/leder velger hvilke skift som forventes). Telefon: én post = ett kort. Utskrift ligner arket. **Rekkefølge (24.11.2026):** den tomme raden står øverst i hver linjeblokk og postene vises nyeste først, så en ny post havner over det som er skrevet tidligere. Tilgang: master, leder, `techAccess`. `?dato=&skift=&vis=oppf` åpner direkte.
- `skiftrapport.html` — skiftrapport per linje/dato (ny/rediger + historikk), skriver til `shiftReports/`. Har sjekkliste-maler, timekontroll-rutenett og **svinn-registreringer** (`svinnRegistreringer[]`, flere per skift med kg/tekst/tidspunkt/hvem, pluss `svinnSumKg`). Tilgang: master, leder, eller bruker med `shiftAccess:true`. Operatør og leder ser kun sine egne linjer i skjema og historikk. Datoen har ‹ › og «I dag» (`stepDate`, 24.11.2026).
- `logg.html` — «Logg & data» (**kun master**): rediger dagstall i `production/`, full hendelseslogg med retting/sletting, systemstatus fra `opc_status/`
- `import.html` — CSV/Excel-import (kun master). Produksjonsplan-fanen leser Power BI-matrisen «Kortsiktig produksjonsplan» direkte (`matrixToLong`: datorad + linje-grupperader + «(artnr) produkt»-rader, to kolonner per dato) i tillegg til vanlig lang liste. «STR.LINE» i Power BI er **Koba** (`normLine`). Ukjente linjer (f.eks. Soft is) hoppes over og rapporteres: plandata til `plan/production` og `plan/shift`, samt fletting av produkter inn i `settings/products`
- `dashbord.html` — dashbord-oppsett: bygg maler på et abstrakt lerret (uten levende grafer), og tildel delte maler til brukere. Alle kan lage egne; master ser delte + tildelingstabell
- `dashboard-widgets.js` — **delt** widget-register brukt av både index.html og dashbord.html. Legges en widget til her, dukker den opp begge steder
- `login.html` — innlogging, med «Glemt passord?» (Firebase sin e-postflyt)
- `theme.css` / `theme.js` — lys/mørk modus. Lastes av alle sider etter deres `<style>`; `theme.js` setter `data-theme` på `<html>` før tegning og legger en bryter i `nav .ml`. Valget ligger i localStorage (`diplomis.theme`) — per nettleser, ikke per bruker. Tokenene pluss ALLE faste pastellfarger (rød/gul/grønn/blå/lilla + hvite flater, også inline `style="background:#…"` via `[style*=]`) er overstyrt (24.09.2026). Ny fast lys farge i en side → legg klassen til i riktig familie i theme.css. Utskrift tvinges lys. **Diplom-Is-profilen (05.11.2026)** ligger som siste blokk i theme.css og overstyrer sidenes egne `:root`-tokens: krem bakgrunn `#fffaf0`, brun tekst `#330000`, rød aksent `#e4003a`, gul toppmeny `#ffd100` (bare lys modus), statusflater i støttefargene (Strawberry/Mango/Pistachio/Blueberry 100/200). Statusfarger for tall og grafer er bevisst ikke byttet. Font: `'Dazzed', Arial` — Dazzed er lisensiert og ligger IKKE i repoet, så den vises bare der den er installert; ellers Arial. Får vi webfont-filene: legg dem i `fonts/` og skru på den utkommenterte `@font-face`-blokken. theme.js setter samme font i Chart.js. Ny farge i en side: bruk tokenene (`var(--accent)` osv.), ikke faste hex. **Telefon-blokken (18.11.2026)** sist i fila: under 900 px får alt i `<main>` `min-width:0` og kortene `overflow-x:auto`, så et bredt bord ruller inne i kortet i stedet for å dra hele siden bredere enn skjermen («grid blowout»). Lav spesifisitet med vilje — en side som setter `min-width` selv, vinner.

- `nav.js` — **bygger hele menyen** på alle sider (07.10.2026): fjerner sidens egne `a.nl` i `<nav>` og setter inn Dashboard · Tavle · Saker · Rapporter ▾ (Rapporter, Produkter) · Skiftrapport · Admin ▾ (Innstillinger, Brukere, Dashbord-oppsett, Import, Logg & data). Ny side = én linje i `MENU`, ikke i hver HTML. Lenkene beholder id-ene (nav-rap, nav-set …) så sidenes auth-kode kan vise/skjule som før; gruppene skjules når alle barna er skjult (MutationObserver). Rollen huskes i localStorage (`diplomis.nav`) så menyen står riktig med én gang, bekreftes mot `users/{uid}`, tømmes ved utlogging. Nedtrekk åpnes på hover og klikk (touch). Reglene for roller her MÅ holdes lik sidenes egen auth-kode. Husk `?v=`-bump ved endring. **Sidetilgang (05.11.2026):** `MODS` er lista over sider som kan skjules per bruker (`users/{uid}.hide`); `applyHide` skjuler lenkene med `!important`-CSS (så sidenes egen auth-kode ikke kan vise dem igjen), `guard` sender brukeren til dashbordet fra en skjult side. Eieren (`system/owner`) unntas. `window.navModules` brukes av brukere.html til avkryssingslista. **Fersk side:** spør serveren om `Last-Modified` og laster på nytt når nettleseren viser en gammel kopi av HTML-en. **Mobil (18.11.2026):** under 900 px vises bare logo + ☰ (`.nav-burger`), som åpner alle sidene som liste med gruppene brettet ut. Før dette ble menyen bredere enn skjermen, og nedtrekkene åpnet seg utenfor (position:fixed med top:100 %). Skiftrapport er en gruppe: produksjon (`nav-skift`) og teknisk (`nav-tek`). **Brukermerket (24.11.2026):** nav.js setter `#ubadge` til «Navn · type» på alle sider (Eier, Master, Leder, Vedlikeholdsleder, Skifttekniker, Linjeoperatør) og observerer feltet, fordi sidene selv fortsatt skriver «Operatør» der. Rapporter og Produkter vises også for `prodView`.
- `time24.js` — 24-timers klokkeslett i alle skjema (24.09.2026). Chrome viser `type="time"`/`datetime-local` med AM/PM når Windows står på engelsk, og det kan ikke overstyres. Skriptet bytter `type="time"` til tekstfelt «HH:MM» som retter seg selv ved blur («830» → 08:30, ugyldig → tømt + rødt), og `datetime-local` til dato-felt + HH:MM-felt der det opprinnelige feltet blir `hidden` med en `.value`-accessor som gir/tar «YYYY-MM-DDTHH:MM». Sidene leser/skriver `.value` som før. MutationObserver tar felt som lages senere. Lastes etter theme.js på alle sider. Bruk fortsatt `type="time"` i ny markup — skriptet tar det. **Klokkevelger (24.11.2026):** trykk i et klokkefelt åpner en tabell med timer (00–23) og minutter (hvert 5.) pluss ± 1 min, «Nå» og «Ferdig»; skriving virker fortsatt. `change` sendes først når velgeren lukkes (sider som tegner seg på nytt ved endring ville ellers fjerne feltet midt i valget). På berøringsskjerm er `inputMode` `none`, så tastaturet ikke legger seg over velgeren; under 600 px ligger den fast nederst.

- `bridge.py` — OPC-UA→Firebase-bro. Kjører på fabrikk-PC, men vedlikeholdes her. Trenger `bridge_auth.py` ved siden av seg og `py -m pip install opcua`.
- `bridge_auth.py` — innlogging for broen (se sikkerhetsnotatet).

## Linjer
Løp 1, Løp 2, Løp 3, Rollo, Koba, Glacier, Krokan. Kun **Glacier** er koblet til OPC-UA pt.

## PLS / TIA Portal (S7-1500, CPU 1511-1 PN, IP 192.168.10.1:4840)

Global DB `"Produksjon"` (DB3): `antall_esker` (Int), `linje_kjorer` (Bool, flankeminne), `linje_aktiv` (Bool, nedetidssignal). Alle med "Accessible from HMI/OPC UA".
Sensor: I0.0, tag `"Glacier conuter"` (NPN, 24V=True ved eske).

Main OB1 (SCL):
```pascal
// Tell esker på stigende flanke (I0.0 = dpack-teller)
IF "Glacier conuter" AND NOT "Produksjon".linje_kjorer THEN
    "Produksjon".antall_esker := "Produksjon".antall_esker + 1;
END_IF;
"Produksjon".linje_kjorer := "Glacier conuter";

// Nedetid styres av is-sensoren (I0.1). Inaktiv sensor = linja står.
"Produksjon".linje_aktiv := "Glacier is";
```
Is-sensoren er tag `"Glacier_nedetid"` på `%I0.1` (Bool). **bridge.py leser den direkte**
(`ns=3;s="Glacier_nedetid"`), så OB1-endringen over er valgfri — `linje_aktiv` i DB3 brukes ikke
lenger av broen. Sensoren gir en **puls per is-enhet**, ikke et stabilt
drift-signal, så broen holder linja "i drift" i `HOLD_SEC` (90 s) etter siste puls — ellers
ble hvert mellomrom mellom produkter en falsk nedetid. Esker og nedetid er to uavhengige signaler: linja kan stå (I0.1 inaktiv) mens
esker fortsatt kommer ut på I0.0 en time senere, og nedetiden telles fra I0.1.

**Ingen timer i PLS-en.** Den gamle koden skrev til `"TON_DB".IN/.PT` og leste `.Q`, men å tilordne
felter på en `IEC_TIMER` starter ingen timer — `Q` ble aldri satt, så `linje_aktiv` var i praksis
rå sensorverdi hele tiden. Debouncingen skjer i bridge.py: stopp kortere enn `MIN_DOWNTIME_MIN`
(4 min) ignoreres. Er mellomrommene mellom is-produkter lengre enn det, må verdien opp.
Vil man ha hold-tid i PLS-en likevel, er det TOF (av-forsinkelse) som er riktig instruksjon, kalt
på instansen: `"TON_DB".TOF(IN := "Glacier is", PT := T#10S)` og deretter `"TON_DB".Q` — ikke testet.

**Retain:** `antall_esker` bør ha Retain avkrysset så telleren overlever PLS-omstart. `linje_kjorer`
trenger det ikke (bare flankeminne). I dag er det motsatt. Broen tåler nullstilling uansett.
Variabelnavn kan ikke ha æ/ø/å.

Node-IDer:
- `ns=3;s="Produksjon"."antall_esker"`
- `ns=3;s="Produksjon"."linje_aktiv"` (STATUS_NODE i bridge.py)
- `ns=3;s="Glacier conuter"`

## Kritiske lærdommer — IKKE gjenta disse feilene

1. **Firebase-lyttere UTENFOR `onAuthStateChanged`** — ellers dupliseres de ved re-auth. Bruk navngitte handlers (`handleEvents`, `handleSettings`) med `.off()` før `.on()`, 50ms debounce på `renderAll`.
2. **Ingen `:has()` CSS-selektor i JS** — krasjer Chrome-versjonen på fabrikken. Bruk `getElementById`.
3. **Unngå inline `onclick` med dynamiske strenger som inneholder anførselstegn** — historisk kilde til syntaksfeil. Bruk `addEventListener` eller enkle ID-strenger uten spesialtegn.
4. **Ved cache-problemer:** HTML-sidene har no-cache meta-tags, men GitHub Pages sender `Cache-Control: max-age=600` på ALT — så theme.css, theme.js, time24.js, nav.js og dashboard-widgets.js kan henge igjen i ti minutter etter en push. Derfor lastes de med `?v=YYYYMMDDx` i alle sider. **Endrer du en av dem: bump versjonen i alle HTML-filene** (én sed/node-erstatning), ellers ser brukeren gammel fil. Test i inkognito. **HTML-en selv caches også i ti minutter** (metataggene styrer ikke HTTP-cachen): den som nettopp har vært på en side, får den gamle kopien med gamle `?v=`-lenker — 05.11.2026 så det ut som «Saker fikk ikke ny profil, resten fikk». Derfor spør `nav.js` serveren med en HEAD utenom cache om sidens `Last-Modified`, og laster siden på nytt når den er nyere enn kopien som vises (maks én gang per versjon, `sessionStorage` `diplomis.fresh:<sti>`). `tools/serve.js` sender samme cache-hoder som GitHub Pages, så dette kan testes lokalt.
5. `linje_kjorer` er True i kun én PLS-syklus — ubrukelig for polling. Bruk `linje_aktiv` (30s holdetid) for nedetidsdeteksjon.
6. Nedetid registreres når linjen STARTER igjen, ikke når den stopper. Min. varighet: `MIN_DOWNTIME_MIN = 4` (er debouncingen for sensoren — se PLS-seksjonen).
7. **Dagstellingen må ha lagret nullpunkt.** Den gamle broen satte nullpunktet til PLS-verdien ved oppstart, så hver omstart skrev dagens telling til 0. Nullstilling av PLS oppdages ved at telleren går *bakover* (`_pls`), ikke ved sammenligning mot nullpunktet — det feiler så snart nullpunktet er negativt etter første nullstilling. Verifisert i simulering mot 8 scenarier.
8. Linjenøkler må prosentkodes i REST-stier (`urllib.parse.quote`). Glacier er ASCII så det har aldri vært testet; Løp-linjene har ø.
9. **PLS-klokka MÅ være riktig — den var i 2012.** Token-feilen `Security token has timed out (2012-... < 2026-...)` var IKKE en bibliotekfeil: `opcua` tar PLS-ens tidsstempel på tokenet (fra PLS-klokka), legger til 1 time levetid og sammenligner med PC-klokka. Med PLS i 2012 er ethvert token "utløpt" ved første rotasjon (~1 time). Fiks: TIA → Online & diagnostics → Set time, og aktiver NTP i CPU-egenskapene så den holder seg. `RECONNECT_MIN` (45 min ren reconnect) beholdes som belte-og-bukseseler. `asyncua` er ikke nødvendig for dette.
10. **PLS-en må ligge i eget subnett.** Fabrikk-PC-en har to nettverkskort. Med PLS på 192.168.0.1 — standard router-IP — sendte Windows OPC-trafikken til ruteren etter hver DHCP-fornyelse (~1 time): `10061 actively refused`, TIA falt samtidig, kabel ut/inn "fikset" det midlertidig. Flyttet til 192.168.10.1; PC-ens PLS-kort 192.168.10.2, statisk, UTEN gateway. **IP-endring via "Assign IP address" krever at CPU-en står i STOP** — i RUN nekter S7-1500 og gir "could not be assigned". Sett RUN igjen etterpå. Gi PC-kortet den nye adressen som EKSTRA IP først (New-NetIPAddress), så kontakten aldri mistes remote.
11. **ROTÅRSAKEN til alle bruddene (09.09.2026): PC-kortet sto på 100 Mbps HALF duplex.** PLS-porten kjører full → duplex mismatch → kollisjoner → progressivt pakketap (ping 4/4 → 2/4 → 0/4) til forbindelsen kollapset, uavhengig av IP/klokke/token. Symptom: disable/enable av kortet «fikset» det midlertidig. Fiks: `Set-NetAdapterAdvancedProperty -Name Ethernet -DisplayName "Speed & Duplex" -DisplayValue "Auto Negotiation"` + skru av Energy-Efficient Ethernet, Green Ethernet og Power Saving Mode (alle var Enabled). Krever admin-PowerShell. Verifiser med `Get-NetAdapter | Select FullDuplex` = True. **Ved ny linje/PC: sjekk dette FØRST**, før noe annet — det ser ut som alt mulig annet.
    **Oppdatering 09.09 kveld:** half duplex var reelt og er fikset (FullDuplex=True), men linken faller FORTSATT — sammenhengende brudd på ~2,5 min der fire restarter av PC-kortet ikke hjelper, før den kommer opp av seg selv. Det mønsteret peker IKKE på støy (støy gir korte drop som forhandler opp på sekunder) men på at PLS-siden/kabelen ikke gir link: mest sannsynlig marginal terminering på den egenkrympede 25 m Cat6-kabelen, alternativt PLS-port/CPU-restart. Avgjøres av (1) diagnosebufferet i TIA rundt bruddtidspunktet og (2) test med fabrikklaget kort patchekabel. `plsvakt.log` gir reell nedetid per brudd.
    **Sluttstatus 09.09 kl 22:** Med Monitor på flagget PLS-en «Inconsistency in transmission medium / duplex» på Port_1 — portene var aldri enige. Siste nedlasting (autoneg av på P1) ble AVBRUTT ~21:54:53, og linken har vært helt nede siden; PLS-en står trolig i STOP. PC-kort: Auto. PLS P1: TP 100 full + autoneg PÅ + Monitor PÅ (om nedlastingen ikke tok). Bro og vaktbikkje kjører og prøver evig. **Morgen:** lamper → strøm av/på PLS → holder linken? → ellers bytt kabel/prøv P2 → når stabil: ÉN nedlasting med autoneg AV + PC låst 100 full + Retain på antall_esker.
14. **`resolveEl()` forsvant i en opprydding (e1a28d9, 22.09) og ingen merket det på to uker** — `buildWidgets` kastet, `applyDashboard` fanget feilen stille, og alle så standardoppsettet uansett mal; «Behandle nå» ble også rammet. Gjenopprettet 07.10. Lærdom: feil i `applyDashboard` må synes, og ved større oppryddinger: last siden mot en falsk Firebase i minnet i nettleseren og les konsollen — det er eneste måte å se runtime-feil på uten innlogging. Oppskriften ligger i `tools/make-rca-test.js` (Saker) og `tools/make-page-test.js <side>.html` (alle andre sider: index, tavle, innstillinger …) — begge tar `?as=<uid>` for å logge inn som en annen testbruker — og `tools/test-rules.js` (simulerer regeluttrykkene) + `tools/serve.js` (05.11.2026); scratchpad-versjonene for index og tavle ble slettet da arbeidsmappa ble ryddet, så testverktøy skal ligge i repoet, ikke i scratchpad.
13. **Et rent `timekontroll`-klikk lager en shiftReports-oppføring uten `date`/`line`.** `reportRows()` i skiftrapport tok den med, `sort()` i `renderHistory()` kastet, og lytteren døde FØR `refreshChecklist()` — rutenettet ble ikke tegnet på nytt før linjebytte. Fiks: filtrer på `r.date&&r.line`, try/catch rundt historikken, og oppdater lokal `REPORTS` optimistisk i `toggleHourCell`.
12. **PowerShell-skript (.ps1) i repoet må være ren ASCII** (eller UTF-8 *med* BOM). PowerShell 5.1 leser BOM-løse filer som Windows-1252; en lang tankestrek (—) blir da bl.a. `”`, som PowerShell godtar som strengavslutter → «Unexpected token }» langt nede i fila. `plsvakt.ps1` er vaktbikkja som restarter nettverkskortet ved ping-tap og logger hvert brudd i `plsvakt.log`; kjøres som admin med `-ExecutionPolicy Bypass`.
15. **Test alltid på telefonbredde (18.11.2026).** Sidene var i praksis ubrukelige på mobil uten at noen hadde sett det: menyen var bredere enn skjermen, og CSS-rutenett med brede tabeller dro siden ut (et barn i et grid krymper ikke under innholdets minste bredde uten `min-width:0`). Sjekk: mobilvisning i nettleseren og `document.documentElement.scrollWidth === 375`. NB: i mobil-emulering vokser `innerWidth` med innholdet, så sammenlign mot 375, ikke `innerWidth`.
16. **En importfil skal testes mot importens EGEN kode, ikke en forenklet kopi (18.11.2026).** En vanlig liste (Dato, Linje, Art.nr, Produkt, Produksjonstid, Antall) ble tatt for Power BI-matrisen og ga «Ingen gyldige rader»: `normDate` falt tilbake på `new Date(s)`, som godtar rene tall (`12157` = år 12157) — og Chrome leser til og med «ROYAL VANILJE 8» som en dato — så en rad med art.nr og antall så ut som en rad med to datoer. Rettet to steder i import.html: `matrixToLong` gir seg når Dato, Linje/Maskin og Antall står som overskrifter i samme rad, og `normDate` slipper bare gjennom fri tekst med månedsnavn og firesifret år. Kontrollen jeg kjørte først brukte min egen `normDate`, og fanget derfor ingenting.
17. **Opprett bruker er to steg som kan stoppe midt i (24.11.2026).** Firebase Auth-kontoen lages først (i en midlertidig sekundær app), profilen i `users/{uid}` etterpå. Avvises eller feiler profilskrivingen, sto innloggingen igjen uten profil: brukeren fikk «Brukerprofil ikke funnet», og e-posten kunne ikke opprettes på nytt («allerede i bruk»). `createUser` i brukere.html sletter nå innloggingen igjen hvis profilen avvises (`cred.user.delete()`), fullfører en halvferdig konto når e-posten finnes uten profil og passordet stemmer, leser profilen tilbake før den sier OK, og sperrer dobbeltklikk. Passordfeltet er synlig tekst (`autocomplete="off"`) — en skrivefeil i et skjult felt gir en bruker som ikke kommer inn, og Chrome fylte ellers inn administratorens eget lagrede passord. login.html har «Glemt passord?». Klienten kan ikke liste Auth-kontoer, så halvferdige kontoer ses bare i Firebase-konsollen (Authentication mot Brukere-lista).

## Arbeidsflyt og preferanser

- David foretrekker **komplette, fungerende filer** — ved patching: verifiser anker-strenger først, sjekk brace/paren-balanse etterpå.
- Endringer pushes til GitHub Pages (denne repoen) — test alltid i inkognito.
- OPC-hendelser får `unhandled: true` → gult banner → behandlingsmodal (velg produkt/maskin → årsaker aktiveres → kommentar → lagre). Linjeoperatør har ingen "Hopp over"-knapp. Banneret er sticky og pulserer; for operatører åpner modalen seg selv når en NY ubehandlet hendelse dukker opp (`HANDLE_SEEN`, én gang per hendelse per økt), første kort får fokus.
- OEE på dashbordet er output-basert: dpack produsert **innenfor de planlagte vinduene** / (maks dpack per time × planlagt tid). Maks = `teknKapasitet/stkPerDpack` for aktivt produkt. `producedInPlan()` (index + rapporter) henter timebøttene fra `production/{produksjonsdag}/{lk}/hourly` og slår hver time opp under produksjonsdagen den tilhører (`prodDayKeyFor`, resetTime-regelen). Dagstellingen `count` brukes IKKE til OEE — den følger resetTime, ikke skiftkalenderen, og et nattskift over midnatt ga da 100 % OEE ved dagskiftets start (23.09.2026). Over 105 % av kapasitet vises som varsel i KPI-underteksten. "Alle linjer" = gjennomsnitt.
- **Nedetid per maskin og årsak** og «Fordeling per årsak» har eget periodefilter (`ND_PER`: I dag / Uke / Måned / Alt, standard **måned**, 24.11.2026). Før telte de alle hendelser som noen gang er registrert.
- **Dato-navigasjon på dashbordet (07.10.2026):** `DAY_OFF` (≤0) + `viewNow()` i filterlinja («‹ › « »», I dag). Alt som tegner dashbordet (isToday/isWTD/isMTD, daysThisWeek/Month, renderOEE, renderCharts, renderProdView, renderProdChart, renderEffTrend, KPI-ene) bruker `viewNow()`; live-ting (todayKey/linjestatus, klokke, timestempling, produktbytte, tempolinja «ferdig ca.») bruker ekte `new Date()`. Ny render-kode: bruk `viewNow()`, ikke `new Date()`.
- Dagsgrense styres av `settings/resetTime` (HH:MM) — før resetTime tilhører telling gårsdagen.

## Pågående / neste oppgaver

0. **Publiser `database.rules.json` (05.11.2026, utvidet 18.11.2026 med `techReports`/`techOpen` — uten dem kan ikke teknisk skiftrapport lagre)** — eier-rollen, `system/owner`, `caseLevel`/`hide`-validering og de tre saksnodene ligger i fila, men er IKKE live før de limes inn i Firebase-konsollen. Kjør `node tools/test-rules.js` (114 tester av uttrykkene mot eier/master/leder/operatør/tekniker/bro) og prøv i Rules playground først. Etter publisering: Brukere → «Gjør meg til eier». Til det er gjort, gjelder de gamle reglene (alle innloggede leser alle saker).

1. ~~Firebase-sikkerhet~~ **FERDIG 02.09.2026.** Reglene er publisert (se Firebase-seksjonen).
   Basen krever nå innlogging på alt; skriving er rollestyrt; operatører kan opprette/oppdatere
   hendelser men ikke slette. `bridge_auth.py` kjørt med `--oppsett` på fabrikk-PC-en, bro-bruker
   opprettet, broen logger inn som `bridge@diplom-is.no`. Verifisert: uinnlogget `curl` gir 401,
   broen skriver telling. `bridge_pw.txt` ligger i `Documents\Bridge\` (ikke i git).
   Neste steg innen sikkerhet: vurder å rotere API-nøkkelen i Google Cloud Console (den lå
   offentlig i månedsvis), og evt. slette den offentlige `pwResets`-historikken hvis den finnes.
2. bridge.py som Windows-tjeneste (NSSM) — oppskrift i `NSSM-oppsett.md`. Kritisk detalj:
   tjenesten MÅ kjøre som brukeren Teknisk-Felles (Log on-fanen), ellers finner den verken
   Python (per-user-install) eller `bridge_pw.txt`. Reconnect og roterende `bridge.log` er på
   plass; buffering av skriv ved nettbrudd mangler fortsatt.
3. Grunndata for 12xxx-produktserien mangler (har t.o.m. art.nr 11934).
4. Flere linjer på OPC-UA — er nå en konfigoppføring i `LINJER` i bridge.py pluss egne DB-tagger i PLS-en (mønster: `lop1_antall_esker`, `lop1_linje_aktiv`).
5. Ev. M3/Infor ION-integrasjon (fremtid).
