# Stav nálezů po vydání 0.2.1

14. prosince 2026 · [Audit](01-audit.md) · [Implementační plán](02-plan.md) · [Cílový stav](03-cil.md)

**Shrnutí.** Nálezy P0 a P1 jsou uzavřené v kódu a scénáře K1–K8 a K10 jsou z větší části doložené na běžící instalaci (25. prosince 2026). Přejímka přitom odhalila tři chyby, které jsou opravené. Před pilotem zbývá hlavně K9 se skutečnými čtenáři.

Stav vychází z kontroly zdrojů na main 597aa9c (po vydání v0.2.1 a sloučení #50) a z CI. Ta na každém PR spouští kontrolu typů, lint, jednotkové a databázové testy, sestavení, e2e scénáře Playwright a zkoušku integrity zálohy a obnovy. Živý průchod a měření proběhly 25. prosince 2026, viz Přejímací scénáře. „Vyřešeno“ proto znamená vyřešeno v kódu a pokryto testy tam, kde je to uvedeno.

## Nálezy auditu

| Nález | Stav | Doklad v kódu | Co zbývá |
|---|---|---|---|
| A01 · P1 · První spuštění | Vyřešeno | Průvodce zapisuje `onboardedAt` ve stejné transakci jako vzorový manuál. `createSampleManual` přeskočí, co už existuje (`admin/welcome/+page.server.ts`). Testy `welcome.test.ts`, `welcome.db.test.ts`. | Ověřit K1 na běžící instalaci. |
| A02 · P0 · Přístup a sdílení | Vyřešeno | Sdílené odkazy s platností a odvoláním, hash tokenu (`manual-access.ts`). `tokens.json` i MCP používají `canReadManual`. Pravidla pro originály v `original-downloads.ts`. Omezení počtu pokusů (#46). Testy `manual-access`, `manual-layout-access`, `brand-tokens-route`, `settings-access-mode`. | Projít matici K2 pro každou roli a režim. |
| A03 · P0 · Zpracování souborů | Vyřešeno | Tabulka `asset_jobs` (migrace 0034) se zakládá v transakci s assetem; worker výsledek zapíše v jedné transakci a ztracené úlohy znovu zařadí. Opakování přes `assets/[id]/retry`. Worker posílá heartbeat do Redisu; nástěnka, `GET /api/diagnostics/media` a `./brandywine doctor` hlásí zastavený worker, úlohy čekající přes 15 min a selhání za 24 h (#53). Testy `media-queue`, `media-diagnostics`. | Ověřit K3 na běžící instalaci. |
| A04 · P1 · Souběžná editace | Vyřešeno | Blok má `version` (migrace 0035), zastaralá změna dostane 409. Test `conflicts.db.test.ts`. | Ověřit K5 ve dvou záložkách. |
| A05 · P1 · Publikace | Vyřešeno | Neměnná vydání v samostatném schématu (migrace 0036): náhled konceptu, kontrola před publikací, historie, návrat. Testy `releases-*`. | Projít K7 včetně návratu. |
| A06 · P1 · Barvy a export | Vyřešeno | Pořadí barev i stylů se ukládá v jedné transakci (`colors/reorder`, `styles/reorder`). Klíče tokenů jsou jedinečné (`planKeys` v `color-tokens.ts`). CMYK nese svůj původ (`labelledCmyk`). Test `color-tokens.test.ts`. | Ověřit K6. |
| A07 · P1 · Výkon | Vyřešeno | Manuál načítá jen soubory, které vybírá viditelný blok (`loadBlockAssets`). `get_colors` čte jen barvy. Vyhledávání sestaví Markdown jednou na stránku. | Měření K10 je níže. |
| A08 · P1 · AI a integrace | Vyřešeno | `llms.txt` uvádí všech šest nástrojů. Zkrácené seznamy říkají, kde pokračovat. `get_page` při více shodách vrátí kandidáty. | Otestovat deaktivovaný plugin a nedostupný webhook (K8). |
| A09 · P0 · Záloha a obnova | Vyřešeno | `verify_backup` kontroluje SHA256SUMS před zásahem do dat. Instalace a aktualizace fixují `BRANDYWINE_VERSION` místo `latest`. CI zkouší integritu zálohy a obnovy. | Manifest uvádí i verzi a obraz workeru. Záloha při nahrávání, obnova a upgrade jsou ověřené (K4). Zbývá zkouška obnovy na jiném serveru. |
| A10 · P0 · Testy a vydávání | Vyřešeno | CI spouští e2e (`manual.test.ts`, `responsive.test.ts`), zkoušku zálohy a obnovy a vydání publikuje obrazy i Release z tagu. | Průchod mezi službami pokrývá `tests/stack`. Navazuje bullmq 6 (#18). |
| A11 · P2 · Údržba | Otevřeno | Stránky typografie (2 165 řádků), knihovny (2 238), barev (1 711) a značky (1 274) jsou dál velké. | Bez naléhavosti; rozdělovat při opravách. |

## Přejímací scénáře

Doplněno 25. prosince 2026. Scénáře běží automaticky nad skutečnou instalací (aplikace, worker, PostgreSQL, Redis a Caddy v kontejnerech, zálohy přes `./brandywine`): `node tests/stack/run.mjs --build`. CI je spouští na každém PR.

| ID | Doloženo na běžící instalaci | Zůstává otevřené |
|---|---|---|
| K1 | Souběžné i opakované dokončení průvodce vytvoří jednu sadu vzorových dat | Přerušení během tvorby vzoru (kryje jen databázový test) |
| K2 | Matice 4 role × 7 výstupů ve všech režimech, odvolání odkazu, změna vydání nevrátí stará pravidla | — |
| K3 | PNG, SVG, PDF a video od nahrání po stažení; zastavený worker i Redis bez ztráty a duplicit | Přerušení přesně při zápisu výsledku |
| K4 | Záloha při nahrávání, poškozený archiv odmítnut beze změny, obnova na stav zálohy, upgrade 0.2.1 → aktuální verze a obnova zálohy z 0.2.1 | Obnova na jiný server |
| K5 | Druhá záložka dostane konflikt s uloženou verzí | Přerušené řazení (kryje databázový test) |
| K6 | Kolidující názvy zůstanou jako dvě hodnoty | Přejmenování palety s existující integrací |
| K7 | Vydání A, B a návrat k A: stránka, Markdown, tokeny, MCP i soubory se mění společně | — |
| K8 | Nejednoznačný název vrátí kandidáty, nedostupný webhook nezdrží editora a chyba se zapíše | Deaktivovaný plugin (kryje jednotkový test) |
| K9 | Kontrola 18 obrazovek na šířkách 1440 a 390 px: bez přetékání, chyb a nepojmenovaných polí po opravě | Test s pěti čtenáři |
| K10 | Měření níže | Srovnání na cílovém serveru |

### Co přejímka odhalila

- **Obnova zálohy selhala v půlce**, pokud po záloze vzniklo další vydání nebo byla záloha ze starší verze. Aplikace zůstala zastavená. Opraveno: záloha se načte do vedlejší databáze a prohodí se až po úspěchu.
- **Nahrání souboru bez Redisu čekalo bez konce.** Opraveno: nahrání skončí nejvýš po dvou sekundách čekání na frontu, náhled se doplní později.
- **Knihovna pracovala jen s 200 nejnovějšími soubory**, výběr souboru se 100. Opraveno: filtruje a hledá databáze.

### K10: měření

100 stran, 1 000 bloků, 10 000 souborů, 30 opakování po zahřátí, vývojářský Mac s Docker Desktop. Hodnoty před úpravami nejsou k dispozici, jde o výchozí měření.

| Požadavek | Medián | p95 | Velikost |
|---|---:|---:|---:|
| Stránka s galerií 20 souborů | 10 ms | 14 ms | 71 KB |
| Textová stránka | 9 ms | 29 ms | 60 KB |
| MCP `get_colors` | 3 ms | 5 ms | 0,1 KB |
| MCP `get_page` | 33 ms | 43 ms | 5 KB |
| MCP hledání | 38 ms | 43 ms | 2 KB |
| Celý manuál jako Markdown | 42 ms | 47 ms | 582 KB |
| Hledání ve výběru souboru | 10 ms | 11 ms | 17 KB |
| Knihovna v administraci | 19 ms | 23 ms | 568 KB |

Odpověď `get_colors` se s velikostí knihovny nemění a stránka s galerií přenáší jen svých 20 souborů.

## Doporučené pořadí

1. ~~**Diagnostika workeru**~~ (A03, balík 05): hotovo v #53.
2. ~~**Obraz workeru v manifestu zálohy**~~ (A09): hotovo, i u automatických záloh.
3. ~~**E2E průchod nahrání → náhled → stažení v CI**~~ (A10): hotovo. Teď lze upgradovat bullmq 6 v aplikaci i workeru najednou.
4. **Zbytek přejímky**: K9 s pěti čtenáři a otevřené části z tabulky.
