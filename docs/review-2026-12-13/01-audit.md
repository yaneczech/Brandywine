# Brandywine • audit produktu a technického stavu

13. prosince 2026 · [Implementační plán](02-plan.md) · [Cílový stav](03-cil.md)

**Verdikt pro pilotní provoz.** Největší přínos má spolehlivě dokončit cestu od první instalace přes úpravu značky po stažení správného souboru. Riziková místa leží na hranicích mezi editorem a publikovaným obsahem, databází a workerem, manuálem a exporty. Před nasazením u klienta bych požadoval důkaz, že změnu lze vrátit, chybu zpracování rozpoznat a instalaci obnovit.

## Z čeho závěry vycházejí

Kontrola zdrojů na větvi redesign/design-system (6a73b23) proti [main 71cbd70](https://github.com/yaneczech/Brandywine/tree/71cbd70272a2f89cb67de807900f3bda18544e8a). Main obsahuje všechny commity větve a dalších 17. Rozdíl šesti souborů tvoří definice CI, vydávání verzí a závislosti aplikace a workeru. Pro implementaci vyjít z main. Cesty níže jsou relativní ke kořeni repozitáře.

- **Ověřeno během** – [CI č. 37](https://github.com/yaneczech/Brandywine/actions/runs/49022923118) na main uspělo. Zahrnuje typy, lint, jednotkové testy a sestavení aplikace, u workeru kontrolu typů. Lokálně prošla kontrola typů workeru (tsc --noEmit) i kontrola syntaxe obou shellových skriptů pomocí sh -n.
- **Izolovaně ověřeno** – v Node 24 nad zdrojovými funkcemi prošla cesta /logo/symbol, číslo podstránky 1.3 po dvou sekcích a prázdný výsledek po smazání vybrané palety. U exportu tokenů jsem nahradil databázi dvěma testovacími řádky a ověřil kolizi popsanou v A06.
- **Statická kontrola** – ostatní závěry níže vycházejí z vybraných cest v kódu. Rozsah projektu zahrnuje 45 API handlerů +server.ts, 33 SQL migrací, 17 souborů jednotkových testů a tři scénáře Playwright v jednom souboru. Počty nevyjadřují pokrytí.
- **Neověřeno** – chybí živý průchod rozhraním, reálné doručení e-mailu, měření výkonu, zkouška kompatibility klientů MCP, obnova i upgrade. V dostupném shellu chybí npm a Docker, místní Node je x64 a instalovaný Rolldown arm64. Lokální Vitest skončil před testy. Jde o výběrovou revizi produktu a kódu. Vizuální kvalita, přístupnost ani bezpečnost nejsou certifikované.

## Nálezy podle toku práce

P0 označuje podmínku před pilotem s reálnými daty, P1 podmínku pro předání klientovi, P2 následné zlepšení. Priority jsou návrh podle dopadu, nikoli odhad četnosti.

### A01 · P1 · První spuštění

Průvodce umí jazyk, název, barvu, logo, přístup a ukázkový obsah. V app/src/routes/admin/welcome/+page.server.ts kolem řádků 61–64 se onboardedAt ukládá před createSampleManual. Selhání druhého kroku může zanechat dokončený průvodce bez hotového vzoru. Zaznamenat dokončení až po úspěchu a umožnit bezpečné opakování. Otestovat výpadek uprostřed tvorby vzoru i volbu prázdného manuálu.

### A02 · P0 · Přístup čtenářů a předání klientovi

Rozhodování o přístupu existuje v (manual)/+layout.server.ts i lib/server/manual-access.ts. V režimu token ověřují přihlášení. Administrace zobrazuje varování a API nastavení režim přijímá. Tabulka share_links v lib/db/schema/shareLinks.ts má vazbu na asset, sama nedokládá fungující sdílení manuálu. Do dokončení nenabízet nové aktivace, zachovat dosavadní omezení stávajících instalací a vysvětlit správcům migraci.

MCP, Markdown a llms.txt používají canReadManual. Handler api/brand/tokens.json/+server.ts načítá barvy bez stejného rozhodnutí. Stažení v api/assets/[id]/download naopak posuzuje roli a složku. Sepsat zamýšlená práva zvlášť pro čtení, náhled a stažení originálu. Ověřit shodu výstupů pro každou roli a režim v testovací instalaci. Odlišné požadavky u originálů mohou být záměrné.

### A03 · P0 · Knihovna a zpracování souborů

V app/src/routes/api/assets/+server.ts kolem řádku 205 končí předání náhledu, SVG i videa do fronty prázdným catch. Odpověď 201 potvrzuje uložení originálu. Z ní nelze vyčíst, zda vznikne náhled. Ve worker/src/index.ts se zápis výsledku spouští až v události completed. Neúspěch zápisu skončí v logu. V lib/db/schema/assets.ts jsou cesty k výstupům, chybí průběh jednotlivých úloh.

Rozlišit uložení souboru, čekání ve frontě, vytvoření výstupu a potvrzení zápisu. Jedno video může mít dostupný originál a současně vadný náhled. Opakování musí umět opravit jen příslušný výstup. Prioritou je zachovat originál a ukázat editorovi další krok.

### A04 · P1 · Editor a souběžná práce

Editor odesílá celou konfiguraci bloku. Aktualizace v api/manual/blocks/[id]/+server.ts kolem řádku 64 vybírá podle ID, bez porovnání výchozí revize. Dvě otevřené záložky mohou přepsat změny. Přesun a následné přečíslování jsou samostatné kroky. Přidat kontrolu revize, zachovat lokální změny při konfliktu a provést přesun atomicky. Stávající audit s odkazem přímo do editoru bloku je dobrý základ pro kontrolu před publikací.

### A05 · P1 · Publikace a čtenářský manuál

Datový model lib/db/schema/sections.ts používá enabled a updatedAt. Veřejný manuál i lib/server/manual-export.ts pracují s aktuálními záznamy. Uložení aktivního bloku tedy může změnit klientský výstup bez samostatného schválení. Pouhé verzování textu nestačí. Dynamické bloky čtou také palety, styly, soubory a konfiguraci. Verze musí zahrnout tyto závislosti, jinak změna jedné barvy změní i starší vydání.

### A06 · P1 · Barvy, typografie a export

- admin/colors/+page.svelte ř. 145–155 ukládá pořadí mnoha PATCH požadavky bez kontroly HTTP výsledků. admin/typography/+page.svelte ř. 354–363 chyby při změně pořadí potlačí a obnoví seznam. Při dílčím selhání nemusí uložené pořadí odpovídat záměru. Zavést jeden transakční zápis na seznam.
- **Reprodukováno** – export api/brand/tokens.json normalizuje jméno na malá písmena a nahrazuje mezery pomlčkou. Pro Dark Blue (#111111) a dark-blue (#222222) zůstal pouze dark-blue s hodnotou #222222. Jde o ztrátu ve výstupu, databáze se nemění. Zajistit stabilní klíč, zobrazit konflikt před publikací a ochránit stávající integrace.
- lib/server/manual-export.ts ve funkci colorsMarkdown přepočítává chybějící CMYK z HEX. Výsledek ve stejné kolonce jako ručně zadané hodnoty může být zaměněn za schválenou tiskovou specifikaci. Uvádět původ hodnoty. U písma zobrazit licenci odděleně od oprávnění stáhnout soubor.

### A07 · P1 · Výkon a velké knihovny

V (manual)/+page.server.ts se data načítají podle typu bloku, což je dobrý základ. Přítomnost galerie nebo stažení ale vede k načtení všech assetů a vrácení assetRows stránce. loadManualSnapshot čte celou knihovnu i pro get_colors. searchManual sestavuje Markdown opakovaně pro každé slovo. Jde o riziko růstu nákladů, nikoli naměřenou pomalost. Nejprve měřit počet řádků, velikost odpovědi a čas. Omezit výběr podle bloku a nástroje, vyhledávací text vytvořit jednou na stránku.

### A08 · P1 · AI, exporty a integrace

/api/mcp implementuje šest nástrojů pouze pro čtení. V llms.txt chybí get_full_manual. Export assetList končí na 100 položkách bez oznámení zkrácení. get_page při více odpovídajících názvech vybere první shodu. Pro přesné odpovědi vracet cestu, vydání a informaci o zkrácení. Při nejednoznačnosti nabídnout stránky k výběru. První verze nepotřebuje zápis přes AI.

Registry bloků, pluginy a webhooky umožňují rozšiřování. V lib/server/webhooks.ts je časový limit a Promise.allSettled. Ověřit, že nedostupný příjemce nebrání uložení a správce rozpozná chybu. U pluginů testovat dopad deaktivace na již vydanou stránku i export.

### A09 · P0 · Instalace, aktualizace a obnova

CLI brandywine ř. 443–487 zálohuje databázi, soubory i pluginy, ukládá manifest a při dostupném nástroji kontrolní součty. Před obnovou vytváří bezpečnostní kopii. Obnova kontroluje existenci souborů, ale neověřuje vygenerované součty před zastavením služeb. Databáze a archivy vznikají postupně za provozu. Ověřit konzistenci při souběžném uploadu. Zavést kontrolu archivu před změnou dat i podporu starších záloh bez pluginů.

Compose implicitně používá latest. Manifest ukládá obraz aplikace, pro přesnou obnovu přidat i verzi workeru a schématu. Aktualizace při selhání git pull pokračuje s varováním. Výsledek musí uvést skutečně běžící verzi. /api/health sleduje PostgreSQL a Redis, samotný stav ok nepotvrzuje zpracování médií.

### A10 · P0 · Testy a vydávání

CI testuje sestavení a logiku aplikace. app/tests/e2e/manual.test.ts kontroluje úvodní stránku, přesměrování administrace a 404. V CI se Playwright nespouští. Worker má v CI kontrolu typů. Chybí důkaz o spolupráci služeb od uploadu po stažení, migraci a obnově. Release workflow už definuje sestavení obrazů. Doporučuji ověřovat konkrétní dvojici obrazů před označením verze jako připravené.

### A11 · P2 · Údržba a použitelnost

Stránky typografie (2 129 řádků), knihovny (1 975), barev (1 680) a značky (1 239) spojují mnoho interakcí. Při opravách oddělit společné řazení, práci s chybami a stav formulářů. Samotná velikost není důvod k přepisu. Vizuální závěry vyžadují běžící produkt. Kontrolní scénáře jsou v plánu.

## Rozhodnutí pro další vývoj

Nejdřív doložit provozní spolehlivost a správnost dat. Potom zavést konzistentní vydání manuálu. Teprve nad vydanými daty rozšířit vyhledávání a MCP. Zachovat SvelteKit, PostgreSQL, Redis, worker i způsob instalace. [Stávající roadmapa](../ROADMAP.md) zůstává dlouhodobým seznamem záměrů.
