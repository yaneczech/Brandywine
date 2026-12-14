# Stav nálezů po vydání 0.2.1

14. prosince 2026 · [Audit](01-audit.md) · [Implementační plán](02-plan.md) · [Cílový stav](03-cil.md)

**Shrnutí.** Release candidate a vydání 0.2.0–0.2.1 uzavřely v kódu většinu nálezů P0 a P1. Otevřené zůstávají tři věci: diagnostika workeru, úplná identita zálohy a průchod scénářů K1–K10 na běžící instalaci. Před pilotem s reálnými daty chybí hlavně doložení, ne další funkce.

Stav vychází z kontroly zdrojů na main 597aa9c (po vydání v0.2.1 a sloučení #50) a z CI. Ta na každém PR spouští kontrolu typů, lint, jednotkové a databázové testy, sestavení, e2e scénáře Playwright a zkoušku integrity zálohy a obnovy. Živý průchod rozhraním ani měření výkonu neproběhly. „Vyřešeno“ proto znamená vyřešeno v kódu a pokryto testy tam, kde je to uvedeno.

## Nálezy auditu

| Nález | Stav | Doklad v kódu | Co zbývá |
|---|---|---|---|
| A01 · P1 · První spuštění | Vyřešeno | Průvodce zapisuje `onboardedAt` ve stejné transakci jako vzorový manuál. `createSampleManual` přeskočí, co už existuje (`admin/welcome/+page.server.ts`). Testy `welcome.test.ts`, `welcome.db.test.ts`. | Ověřit K1 na běžící instalaci. |
| A02 · P0 · Přístup a sdílení | Vyřešeno | Sdílené odkazy s platností a odvoláním, hash tokenu (`manual-access.ts`). `tokens.json` i MCP používají `canReadManual`. Pravidla pro originály v `original-downloads.ts`. Omezení počtu pokusů (#46). Testy `manual-access`, `manual-layout-access`, `brand-tokens-route`, `settings-access-mode`. | Projít matici K2 pro každou roli a režim. |
| A03 · P0 · Zpracování souborů | Z větší části | Tabulka `asset_jobs` (migrace 0034) se zakládá v transakci s assetem. Worker úlohu převezme a výsledek zapíše v jedné transakci. Ztracené úlohy se znovu zařadí. Endpoint `assets/[id]/retry` a stav v knihovně. Test `media-queue.test.ts`. | Zbývá diagnostika (plán, balík 05): `/api/health` ověřuje jen PostgreSQL a Redis, `./brandywine doctor` jen to, že kontejner workeru běží. Chybí poslední aktivita workeru, stáří čekajících úloh a počet selhání. |
| A04 · P1 · Souběžná editace | Vyřešeno | Blok má `version` (migrace 0035), zastaralá změna dostane 409. Test `conflicts.db.test.ts`. | Ověřit K5 ve dvou záložkách. |
| A05 · P1 · Publikace | Vyřešeno | Neměnná vydání v samostatném schématu (migrace 0036): náhled konceptu, kontrola před publikací, historie, návrat. Testy `releases-*`. | Projít K7 včetně návratu. |
| A06 · P1 · Barvy a export | Vyřešeno | Pořadí barev i stylů se ukládá v jedné transakci (`colors/reorder`, `styles/reorder`). Klíče tokenů jsou jedinečné (`planKeys` v `color-tokens.ts`). CMYK nese svůj původ (`labelledCmyk`). Test `color-tokens.test.ts`. | Ověřit K6. |
| A07 · P1 · Výkon | Z větší části | Manuál načítá jen soubory, které vybírá viditelný blok (`loadBlockAssets`). `get_colors` čte jen barvy. Vyhledávání sestaví Markdown jednou na stránku. | Měření K10 neproběhlo. |
| A08 · P1 · AI a integrace | Vyřešeno | `llms.txt` uvádí všech šest nástrojů. Zkrácené seznamy říkají, kde pokračovat. `get_page` při více shodách vrátí kandidáty. | Otestovat deaktivovaný plugin a nedostupný webhook (K8). |
| A09 · P0 · Záloha a obnova | Z větší části | `verify_backup` kontroluje SHA256SUMS před zásahem do dat. Instalace a aktualizace fixují `BRANDYWINE_VERSION` místo `latest`. CI zkouší integritu zálohy a obnovy. | Manifest zálohy uvádí obraz aplikace a počet migrací, ale ne obraz workeru (`brandywine`, ř. 561–565). Neověřena konzistence zálohy při souběžném uploadu ani upgrade z předchozího vydání (K4). |
| A10 · P0 · Testy a vydávání | Z větší části | CI spouští e2e (`manual.test.ts`, `responsive.test.ts`), zkoušku zálohy a obnovy a vydání publikuje obrazy i Release z tagu. | Chybí e2e průchod mezi službami: nahrání souboru přes aplikaci, náhled z workeru, stažení. Proto zůstává otevřený i #18 (bullmq 6). |
| A11 · P2 · Údržba | Otevřeno | Stránky typografie (2 165 řádků), knihovny (2 238), barev (1 711) a značky (1 274) jsou dál velké. | Bez naléhavosti; rozdělovat při opravách. |

## Přejímací scénáře

Žádný scénář K1–K10 zatím nebyl doložen průchodem na běžící instalaci. Tabulka říká, co z nich už hlídají automatické testy.

| ID | Automaticky pokryto | Ručně ověřit |
|---|---|---|
| K1 | Transakce průvodce, opakování bez duplicit | Přerušení během tvorby vzoru, prázdný start |
| K2 | Rozhodování o přístupu pro režimy a role, tokeny | Celá matice stránka / náhled / originál / exporty / MCP, odvolání odkazu |
| K3 | Fronta a obnova ztracených úloh | Přerušit frontu, worker a zápis výsledku s PNG, SVG, PDF a videem |
| K4 | Integrita zálohy a obnovy v CI | Záloha při uploadu, obnova do prázdné instance, upgrade 0.2.0 → 0.2.1 |
| K5 | Konflikt verzí bloku, transakční řazení | Dvě záložky v prohlížeči |
| K6 | Jedinečné klíče tokenů, původ CMYK | Přejmenování palety se stávající integrací |
| K7 | Kontroly a rozsah vydání | Vydat A, změnit, vydat B, vrátit A; porovnat HTML, soubory, Markdown, JSON, MCP |
| K8 | Zkrácení seznamů, kandidáti `get_page` | Deaktivovaný plugin, nedostupný webhook |
| K9 | Responzivní e2e | Test s pěti čtenáři na telefonu |
| K10 | — | Měření na 100 stranách, 10 000 souborech |

## Doporučené pořadí

1. **Diagnostika workeru** (A03, balík 05): poslední aktivita, stáří čekajících úloh a počty selhání v `/api/health` nebo v `doctor`. Malá změna, velký přínos pro provoz.
2. **Obraz workeru v manifestu zálohy** (A09): jeden řádek v `backup_cmd`.
3. **E2E průchod nahrání → náhled → stažení v CI** (A10). Poté upgradovat bullmq 6 v aplikaci i workeru najednou.
4. **Ruční průchod K1–K9** na testovací instanci se zápisem výsledků; K10 změřit zvlášť.
