# Cíl Brandywine pro první klientské vydání

[Audit](01-audit.md) · [Implementační plán](02-plan.md)

**Studio předá klientovi jednu adresu, na které vždy najde poslední schválenou verzi značky.** Editor může současně měnit manuál, soubory i pravidla. Čtenář, export a AI při stejném oprávnění pracují se stejným vydáním. Správce umí obnovit obsah i celou instalaci.

Následující specifikace je návrh k přijetí. Popisuje budoucí chování. Pro první vydání předpokládá jednu značku na instanci, vlastní hosting a současné role.

## Jak vypadá úspěch

Studio připravuje nové logo. Klient dál stahuje původní schválené SVG. Editor nahraje druhou verzi, upraví ochrannou zónu i barvu a v náhledu ověří variantu pro tmavé pozadí. Správce uvidí seznam změn a publikuje je jedním potvrzením. Od dalšího načtení ukazuje manuál novou verzi, stejnou barvu vrátí JSON i MCP. Po zjištění chyby správce obnoví původní vydání bez zásahu do databáze a bez ztráty rozpracované opravy.

## Role a rozsah přístupu

| Akce | Správce | Editor | Člen | Návštěvník |
|---|---|---|---|---|
| Nastavení instance, účty, režim přístupu, sdílení | ano | ne | ne | ne |
| Úprava značky, knihovny, stránek a náhled konceptu | ano | ano | ne | ne |
| Publikace a návrat vydání | ano | ne | ne | ne |
| Čtení vydání a jeho obsahových exportů | ano | ano | podle režimu | podle režimu |
| Stažení originálu | ano | ano | dle oprávnění nebo zveřejněného stažení | jen zveřejněné stažení při přístupu k manuálu |

Publikace pouze správcem je navržené výchozí rozhodnutí. Nevyžaduje novou roli. Před migrací vysvětlit editorům změnu proti dnešnímu přímému ukládání.

- **Veřejný manuál** je čitelný bez přihlášení. **Heslo** vyžaduje platné potvrzení přístupu. **Seznam povolených adres** vyžaduje přihlášení a shodu adresy nebo povolené domény. **Sdílený odkaz** vyžaduje platné, neodvolané oprávnění ke konkrétnímu manuálu. Samotné členství tento odkaz nenahrazuje.
- Sdílený odkaz sleduje právě publikované vydání. Jeho zrušení se projeví při dalším požadavku. Již stažené kopie nelze vzít zpět. Přístup k náhledu obrázku sám o sobě nedává právo stáhnout originál.
- HTML, Markdown, llms.txt, JSON a MCP uplatňují stejnou viditelnost vydaných dat. Klient bez podporovaného způsobu přihlášení k chráněnému manuálu nedostane soukromá data. V návodu uvést pouze ověřené kombinace klienta a režimu.

## Pravidla produktu

1. **Uložit** zapíše pracovní změny a vrátí novou revizi. **Náhled** je dostupný jen oprávněným uživatelům. **Publikovat** zaznamená autora, čas, ID vydání a souhrn změn. Na každé obrazovce editor pozná, co je uloženo a co čtenář právě vidí.
2. Vydání obsahuje strom stránek, bloky, nastavení vzhledu, palety, styly, verze souborů a výběr položek dynamických galerií. U pluginu uložit reprodukovatelný výstup nebo publikaci zastavit s konkrétním vysvětlením. Účty a aktuální omezení přístupu zůstávají mimo vydání.
3. Publikaci zastaví chybějící povinný soubor, nevyřešená kolize tokenů nebo nečitelný povinný blok. Volitelný náhled s dostupnou náhradou je varování. Každý problém vede přímo na místo opravy.
4. Jedna odpověď používá jedinou verzi dat. Přepnutí vydání proběhne jako celek. Návrat vytvoří nový záznam v historii, zachová dosavadní vydání a upozorní na koncept založený na jiné verzi.
5. Soubor má originál a samostatné výstupy. Výstup má stav čeká, zpracovává se, připraveno nebo chyba. U chyby je uvedeno, co zůstává použitelné a jak zopakovat dotčený krok. Nepotřebný výstup se nezobrazuje jako chyba.
6. Zveřejněná varianta loga uvádí účel, vhodné pozadí, formát a dostupné stažení. U písma je vidět licence, pokud ji studio vyplnilo. Chybějící údaj se nepovažuje za povolení k distribuci.

## Přejímací scénáře

| ID | Zkouška | Podmínka úspěchu |
|---|---|---|
| K1 | Čistá instalace, přerušené vytvoření vzoru, opakování a samostatně prázdný start | Právě jedna sada vzorových dat, nebo prázdný manuál podle volby. Průvodce skončí až po dokončení. |
| K2 | Pro každou roli a režim porovnat stránku, náhled, originál, Markdown, llms.txt, tokeny a MCP. Zopakovat po odvolání odkazu a změně režimu. | Všechny výsledky odpovídají matici. Přístupová pravidla se nevrátí na původní hodnoty ani po návratu vydání. |
| K3 | Nahrát PNG, SVG, PDF a video. V testovací instanci postupně přerušit frontu, worker a zápis výsledku. | Originál zůstane dostupný oprávněnému uživateli. Fronta se po obnovení doplní, chybný krok lze opakovat, nevzniknou duplicity. |
| K4 | Záloha při práci, obnova do prázdné instance, neúplný archiv a upgrade z předchozí verze | Ověřené soubory, stránky, pluginy a práva souhlasí. Vadný archiv je odmítnut před změnou cílových dat. Zaznamenána skutečná doba obnovy. |
| K5 | Dvě záložky upraví stejný blok. Během změny pořadí barev nebo stylů dojde k chybě. | Druhá změna první tiše nepřepíše. Uživatel má svou verzi k dispozici. Po načtení zůstane celé původní nebo celé nové pořadí. |
| K6 | Exportovat Dark Blue a dark-blue, přejmenovat paletu a přidat barvu bez CMYK | Výstup zachová dvě samostatné hodnoty i stabilní klíče po přejmenování. Odvozené tiskové hodnoty jsou označené. |
| K7 | Vydat A, změnit odstavec, logo, paletu, styl a galerii v konceptu B, vydat B a vrátit A | Před vydáním čtenář vidí pouze A. Po každé změně odpovídají HTML, stažené soubory, Markdown, JSON a MCP témuž vydání. |
| K8 | Dvě stejně pojmenované stránky, galerie se 101 položkami, šest nástrojů MCP, deaktivovaný plugin a nedostupný webhook | Výběr stránky je jednoznačný, zkrácení přiznané a zbytek dohledatelný. Seznam nástrojů souhlasí. Vydaná stránka zůstane čitelná a chyba integrace je dohledatelná. |
| K9 | Čtenář na telefonu bez nápovědy hledá tmavou variantu loga a HEX. Editor dokončí úpravu klávesnicí. | Navržený cíl je alespoň 4 z 5 nových čtenářů se správným souborem i hodnotou do 90 sekund. Editor neztratí fokus ani změny. |
| K10 | Stejný server, 100 stran, 1 000 bloků, 10 000 souborů, galerie 20 položek. Po zahřátí 30 opakování. | get_colors nečte knihovnu. Galerie přenáší jen požadovaný výběr a údaje ke stránkování. Zapsat velikost, medián a p95 před a po. Limit času určit po výchozím měření. |

**Hotovo pro předání** znamená úspěch K1–K10 na určené verzi, doložený výsledek pro každý scénář, funkční obnovu a předaný návod správci. Neprovedená zkouška zůstává otevřená.

## Co odložit

Samostatné klientské portály nad více značkami, placený hosting, plánované vydávání, kompletní vícejazyčný obsah, automatické generování grafiky a zápis přes MCP. Pro další rozhodnutí sledovat při pilotu čas od instalace po první vydání, úspěšnost hledání správného podkladu a počet zásahů správce při zpracování médií.
