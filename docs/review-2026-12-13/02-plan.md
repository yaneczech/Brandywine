# Implementační plán Brandywine

[Audit](01-audit.md) · [Cílový stav](03-cil.md)

Navržené pořadí pro jeden tým. Každý řádek je samostatně ověřitelný pracovní balík. Čísla A odkazují na nálezy auditu, K na přejímací scénáře. Odhady v člověkodnech zahrnují implementaci i testy. Jde o první odhad bez znalosti kapacity týmu a reálných zákaznických dat. Po první etapě jej přepočítat.

## 1. Získat opakovatelný výchozí stav

| Balík | Změna a odpovědnost | Důkaz dokončení | Dny |
|---|---|---|---:|
| 01 · A10 | Vývoj a provoz. Nová větev z main, Node podle app/.nvmrc, čisté npm ci pro app a worker, oddělená Compose instalace s testovacími daty. | Z čistého checkoutu proběhnou migrace, sestavení, tři stávající scénáře a kontrola workeru. V CI zůstanou záznamy selhání. | 2–3 |
| 02 · A01, A11 | Produkt a vývoj. Projít níže popsané obrazovky. Doplnit opakovatelný průvodce, ošetřit částečné vytvoření vzoru. | K1 a základ K9. Po opakování nevznikne duplicitní stránka, blok ani paleta. | 2–4 |
| 03 · A02 | Backend a produkt. Schválit matici práv z cíle. Sdílet rozhodnutí pro HTML, soubory a exporty. Označit dosavadní token jako omezený režim a nenabízet jej novým instalacím do dokončení balíku 10. | K2 pro existující režimy včetně zachování omezení po migraci. | 3–5 |

## 2. Připravit provozní pilot

| Balík | Změna a odpovědnost | Důkaz dokončení | Dny |
|---|---|---|---:|
| 04 · A03 | Backend. Přidat evidenci úloh pro dvojici verze souboru a typ výstupu. Zapsat požadavek s originálem v jedné DB transakci, frontu doplňovat z nevyřízených požadavků. Zápis výsledku zahrnout do dokončení úlohy. | K3. Výpadek fronty neztratí požadavek. Opakování nevytvoří druhý originál. Starý výsledek nepřepíše novou verzi. | 4–7 |
| 05 · A03, A09 | Rozhraní a provoz. Zobrazit stav výstupu, důvod chyby a opakování. Přidat poslední aktivitu workeru, stáří čekajících úloh a počty selhání do diagnostiky. | K3. Správce pozná pozastavený worker i při funkční DB a Redis. | 2–4 |
| 06 · A09, A10 | Provoz. Před obnovou zkontrolovat součty a čitelnost archivů. Zaznamenat verze obou obrazů a migrací. Otestovat zálohu při uploadu, obnovu do prázdné instance a upgrade z předchozího vydání. | K4. Protokol obsahuje kontrolní součty vzorových souborů, počet záznamů, verzi a čas obnovy. | 3–5 |

**Brána pilotu po 01–06.** Použít oddělenou instanci, jednu značku, jednoho editora a omezenou skupinu čtenářů. Ověřit K1–K4 v dostupných režimech. Před kompletní publikací neslibovat klientovi náhled konceptu ani tajný odkaz. Při nesplnění pokračovat jen s ukázkovými daty.

## 3. Zajistit spolehlivou editaci a publikaci

| Balík | Změna a odpovědnost | Důkaz dokončení | Dny |
|---|---|---|---:|
| 07 · A04, A06 | Backend a rozhraní. Přidat revizi editovaného záznamu. Pro změnu pořadí poslat seznam ID s revizí, ověřit příslušnost a uložit v transakci. Při konfliktu zachovat změny v editoru. | K5. Dvě záložky ani neúspěšný přesun nezpůsobí tichou ztrátu práce. | 3–5 |
| 08 · A06 | Backend. Doplnit trvalé klíče tokenů a identitu palety. Zachovat jedinečné dosavadní klíče. Před migrací vypsat kolize, nabídnout mapování a porovnání JSON. Označit zdroj tiskových hodnot. | K6. Obě kolidující barvy zůstanou dostupné, bez svévolného přesměrování existujícího klíče. | 2–4 |
| 09 · A05 | Backend a editor. Oddělit pracovní data a neměnné vydání. Přidat náhled, souhrn změn, publikování a návrat. Nejprve ověřit průřez jednou stránkou s dynamickou paletou a souborem, pak zapojit všechny bloky. | K7. HTML, Markdown, tokeny, soubory i MCP přepnou na stejnou verzi. Dřívější vydání lze obnovit. | 8–15 |
| 10 · A02 | Backend a rozhraní. Zavést sdílení vydaného manuálu s platností, přehledem a odvoláním. Rozlišit od přístupu k administraci a k pracovním náhledům. | K2 včetně odkazu platného, odvolaného a po expiraci. | 3–5 |

## 4. Připravit předání klientovi

| Balík | Změna a odpovědnost | Důkaz dokončení | Dny |
|---|---|---|---:|
| 11 · A07, A08 | Backend. Filtrovat soubory v dotazu, stránkovat výsledky, oddělit čtení barev od celého manuálu. Generovat seznam nástrojů z jedné definice. Otestovat plugin a nedostupný webhook. | K8 a K10. Srovnání velikostí odpovědí a časů před a po na stejných datech. | 3–6 |
| 12 · A10, A11 | Produkt, vývoj a provoz. Odstranit překážky z průchodu, ověřit CS/EN, spustit celý scénář na obrazech určených k vydání a aktualizovat návody. | K1–K10 doložené pro konkrétní verzi. Záznam zbývajících omezení, postup návratu a odpovědná osoba. | 3–6 |

Celkem **38–69 člověkodnů**, z toho první dvě etapy 16–28. Rozsah předpokládá zachování stacku, bez nového vizuálního stylu, samostatné cloudové služby a přepisu editoru. Největší nejistotou je kompatibilita dynamických bloků a pluginů při verzování. Po průřezu v balíku 09 rozhodnout, zda jsou nutné další adaptéry.

## Jak změny bezpečně nasadit

1. Přidat tabulky a sloupce bez odstranění stávajících dat. U starších souborů rozlišit existující výstup, chybějící výstup a formát bez náhledu. Nevytvářet hromadně nové konverze bez kontroly kapacity.
2. Ze současného veřejného obsahu vytvořit výchozí vydání. Porovnat cesty, viditelnost, tokeny, styly, soubory a exporty se stavem před migrací. Nejasné kolize předat správci. Při rozdílu nepřepínat čtenáře.
3. Nejdříve přepnout testovací instanci. Uchovat předchozí dvojici obrazů, zálohu a možnost návratu. Při návratu aplikace se vyhnout zobrazení pracovních dat starým čtecím kódem. Pokud schéma není kompatibilní, obnovit ověřenou kopii v oddělené instanci a vyhodnotit změny vzniklé od zálohy.
4. Odstranění starého formátu dat řešit až po úspěšném ověření obnovy a přejímce. Žádné automatické mazání souborů odkazovaných staršími vydáními.

## Protokol živé kontroly rozhraní

Zaznamenat obrazovku před akcí, po úspěchu a při chybě. U každého kroku uvést verzi, roli, jazyk, šířku, očekávání a skutečný výsledek. Použít desktop 1440 px, telefon 390 px a klávesnici bez myši. Jde o plán ověření.

1. Správce založí značku a vrátí se po přerušeném průvodci. Sleduje, co již bylo uloženo.
2. Editor vytvoří kapitolu, přesune blok a opraví problém přes audit. Sleduje návrat fokusu, čitelnost a zachování práce při chybě.
3. Editor přidá paletu, textový styl a dvě varianty loga. Ověří změnu pořadí i bez tažení myší.
4. Editor zobrazí náhled, vydavatel publikuje a vrátí vydání. Stav a dopad akce musí být čitelné i bez barev.
5. Čtenář na telefonu najde logo na tmavé pozadí, stáhne správný formát a zkopíruje HEX. Zkontrolovat rozlišení náhledu a originálu.
6. Správce odvolá sdílení a prověří další požadavek čtenáře. V diagnostice ověří pozastavenou úlohu a obnoví zpracování.
