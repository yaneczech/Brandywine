/**
 * Local product help for the admin. Articles are plain data, shipped with the
 * app, so help works offline and never sends a search term anywhere.
 * Each text exists in English and Czech; add an article here and it appears in
 * the help index, in search and under /admin/help/<id>.
 */

export type HelpLocale = 'en' | 'cs';

export type HelpSection = { heading: string; body: string[]; links?: { label: string; href: string }[] };

export type HelpArticle = {
	/** URL slug: /admin/help/<id> */
	id: string;
	title: Record<HelpLocale, string>;
	summary: Record<HelpLocale, string>;
	/** Extra search terms (task names, synonyms) that do not appear in the text */
	keywords: Record<HelpLocale, string[]>;
	sections: Record<HelpLocale, HelpSection[]>;
};

export const HELP_ARTICLES: readonly HelpArticle[] = [
	{
		id: 'first-manual',
		title: { en: 'Build your first manual', cs: 'První manuál krok za krokem' },
		summary: {
			en: 'Create a page, add the first block and see it in the public manual.',
			cs: 'Vytvořte stránku, přidejte první blok a zkontrolujte ho ve veřejném manuálu.',
		},
		keywords: {
			en: ['start', 'getting started', 'new page', 'empty manual', 'first steps'],
			cs: ['začátek', 'jak začít', 'nová stránka', 'prázdný manuál', 'první kroky'],
		},
		sections: {
			en: [
				{ heading: 'Start with a page', body: ['Open Manual in the sidebar and create a page. Give it a title. The page title and short lead form the hero at the top of the page.'] },
				{ heading: 'Add the first block', body: ['In the page editor choose Add block. Pick a block by its name or search for the task, for example "logo" or "colors". Fill in the form and choose Save.'] },
				{ heading: 'Check the result', body: ['Use "View in manual" in the page editor to open the page. Administrators and editors see the saved draft there, marked "Draft preview".'] },
					{ heading: 'Publish for readers', body: ['Before the first release exists, readers see saved changes on the next load. After the first release, readers see only the latest release: ask an administrator to open Releases and publish. Until then your saved changes stay in the draft. See "Saving, previewing and publishing".'] },
			],
			cs: [
				{ heading: 'Začněte stránkou', body: ['V postranní liště otevřete Manuál a vytvořte stránku. Zadejte název. Název a krátký úvod tvoří hlavičku stránky.'] },
				{ heading: 'Přidejte první blok', body: ['V editoru stránky zvolte Přidat blok. Blok vyberte podle názvu nebo vyhledejte úkol, například „logo“ nebo „barvy“. Vyplňte formulář a zvolte Uložit.'] },
				{ heading: 'Zkontrolujte výsledek', body: ['Volbou „Zobrazit v manuálu“ v editoru stránky ji otevřete. Správce a editor tam vidí uložený koncept s upozorněním „Náhled konceptu“.'] },
					{ heading: 'Vydání pro čtenáře', body: ['Dokud neexistuje první vydání, čtenáři uložené změny vidí při dalším načtení. Po prvním vydání vidí čtenáři jen poslední vydání: požádejte správce, aby otevřel Vydání a publikoval. Do té doby zůstávají uložené změny v konceptu. Viz „Ukládání, náhled a publikace“.'] },
			],
		},
	},
	{
		id: 'blocks',
		title: { en: 'Choosing the right block', cs: 'Výběr vhodného bloku' },
		summary: {
			en: 'The six block groups and how to find the block for a task.',
			cs: 'Šest skupin bloků a jak najít blok pro konkrétní úkol.',
		},
		keywords: {
			en: ['block', 'picker', 'add block', 'palette', 'typography', 'gallery', 'download', 'settings', 'anchor', 'heading'],
			cs: ['blok', 'výběr bloku', 'přidat blok', 'paleta', 'typografie', 'galerie', 'stažení', 'nastavení', 'kotva', 'nadpis'],
		},
		sections: {
			en: [
				{ heading: 'Groups', body: ['Blocks come in six groups: Text, Media, Brand, Structure, Files and Advanced. Brand holds the blocks for colors, contrast, fonts, text styles, logo specification and downloads, do and don\'t, naming, icons, grid and process.'] },
				{ heading: 'Finding a block', body: ['The picker searches name, description and identifier. Accents do not matter, so "ochranna zona" finds "ochranná zóna". Press Enter to add the first result.'] },
				{ heading: 'Common block settings', body: ['Most blocks share an anchor (the link target inside the page), a heading and an intro. Block-specific options sit in the block\'s own form. A plugin can add further blocks.'] },
			],
			cs: [
				{ heading: 'Skupiny', body: ['Bloky jsou ve šesti skupinách: Text, Média, Značka, Struktura, Soubory a Pokročilé. Skupina Značka obsahuje bloky pro barvy, kontrast, písma, textové styly, specifikaci a stažení loga, správně/špatně, pojmenování, ikony, mřížku a postup.'] },
				{ heading: 'Hledání bloku', body: ['Výběr hledá v názvu, popisu i identifikátoru. Diakritika nehraje roli, dotaz „ochranna zona“ najde „ochranná zóna“. Enter přidá první výsledek.'] },
				{ heading: 'Společná nastavení bloků', body: ['Většina bloků sdílí kotvu (cíl odkazu uvnitř stránky), nadpis a úvod. Nastavení konkrétního bloku je v jeho formuláři. Další bloky může přidat plugin.'] },
			],
		},
	},
	{
		id: 'usage-examples',
		title: { en: 'Usage rules and examples (logo, colors, protected zone)', cs: 'Pravidla použití a ukázky (logo, barvy, ochranná zóna)' },
		summary: {
			en: 'Show what to do and what to avoid with the logo, colors and type.',
			cs: 'Ukažte, co dělat a čemu se vyhnout u loga, barev a písma.',
		},
		keywords: {
			en: ['logo', 'clear space', 'protected zone', 'minimum size', 'do and dont', 'dark background', 'variants', 'wrong use'],
			cs: ['logo', 'ochranná zóna', 'ochranna zona', 'minimální velikost', 'správně špatně', 'tmavé pozadí', 'varianty', 'chybné použití'],
		},
		sections: {
			en: [
				{ heading: 'Logo rules', body: ['Use the Logo specification block for light and dark logo, protected zone (clear space), minimum size in px and mm, and guidance. Use Logo download to offer the approved files.'] },
				{ heading: 'Do and don\'t', body: ['The Do / Don\'t block pairs an example with a short rule. Write the reason in the caption, for example "Do not stretch the logo", so the state is clear without color.'] },
				{ heading: 'Colors and type', body: ['Use Palette for values, Contrast to check a text and background pair, and Fonts, Text styles and Typography rules for type.'] },
			],
			cs: [
				{ heading: 'Pravidla loga', body: ['Blok Specifikace loga nabízí světlé a tmavé logo, ochrannou zónu, minimální velikost v px a mm a pokyny. Blok Stažení loga nabídne schválené soubory.'] },
				{ heading: 'Správně a špatně', body: ['Blok Správně/špatně spojí ukázku se stručným pravidlem. Důvod napište do popisku, například „Logo neroztahujte“, aby byl stav srozumitelný i bez barev.'] },
				{ heading: 'Barvy a písmo', body: ['Paleta ukáže hodnoty, Kontrast ověří dvojici textu a pozadí, písma a styly popíšou blok Písma, Textové styly a Typografická pravidla.'] },
			],
		},
	},
	{
		id: 'publishing',
		title: { en: 'Saving, previewing and publishing', cs: 'Ukládání, náhled a publikace' },
		summary: {
			en: 'Save changes to the draft, preview them, publish a release and roll back.',
			cs: 'Uložte změny do konceptu, zkontrolujte je, vydejte vydání a v případě potřeby se vraťte.',
		},
		keywords: {
			en: ['publish', 'save', 'preview', 'draft', 'release', 'rollback', 'visibility', 'access', 'password', 'share link', 'unsaved'],
			cs: ['publikovat', 'jak publikovat', 'uložit', 'náhled', 'koncept', 'vydání', 'vrátit', 'návrat', 'viditelnost', 'přístup', 'heslo', 'sdílený odkaz', 'neuloženo'],
		},
		sections: {
			en: [
				{ heading: 'Save writes the draft', body: ['Save writes the block or page to the draft. Before the first release exists, readers still see saved changes on the next load. From the first release on, readers, downloads, Markdown, JSON exports and MCP see the latest release; your saved changes stay in the draft until an administrator publishes them. Unsaved edits stay only in your open editor.'] },
				{ heading: 'Preview the draft', body: ['Administrators and editors who open the public manual see the draft, with a notice at the bottom left ("Draft preview") that names the release readers see. Use "Show published" in that notice to see exactly what readers see, and switch back the same way. Members and visitors always see the release. The admin sidebar shows which release readers see.'] },
				{ heading: 'Publish (administrators)', body: ['Only an administrator publishes: open Releases, review the list of changes, add an optional note, tick the confirmation and choose Publish. Publishing stops on errors: a block type that no longer exists, or a missing logo, favicon or font file. Each problem links to where you fix it. A block from a plugin is a warning: the release stores its data, not the plugin. If someone else published meanwhile, nothing is written and you review again. The release records the author, time and a summary of changes. Editors can see the changes and the history but cannot publish.'] },
				{ heading: 'Roll back', body: ['In the history an administrator can restore an earlier release. A rollback adds a new entry, deletes nothing and leaves the draft as it is, so work in progress is not lost. Afterwards the draft differs from what readers see; publishing it brings those edits back. Original files that any release uses stay on disk even if you delete them from the library.'] },
				{ heading: 'Who can read it', body: ['Access mode, password, allow list, share links and accounts are not part of a release. An administrator sets them in Brand Settings (Access) and Users, they apply immediately, and a rollback never restores old access rules. HTML, downloads, Markdown, llms.txt, tokens and MCP follow the same mode. Typofix settings (variant, disabled rules, exceptions) come from the release; the rule data itself ships with the app version.'] },
				{ heading: 'Keep unsaved work', body: ['Help links in the editor open in a new tab so the form you are working on stays untouched. Save before you close the editor tab.'] },
			],
			cs: [
				{ heading: 'Uložení zapisuje koncept', body: ['Uložit zapíše blok nebo stránku do konceptu. Dokud neexistuje první vydání, čtenáři uložené změny vidí při dalším načtení. Od prvního vydání vidí čtenáři, stažené soubory, Markdown, exporty JSON i MCP poslední vydání; uložené změny zůstávají v konceptu, dokud je správce nevydá. Neuložené úpravy zůstávají jen ve vašem otevřeném editoru.'] },
				{ heading: 'Náhled konceptu', body: ['Správce a editor, kteří otevřou veřejný manuál, vidí koncept s upozorněním vlevo dole („Náhled konceptu“), které uvádí, které vydání vidí čtenáři. Volbou „Zobrazit vydané“ v tomto upozornění uvidíte přesně to, co čtenáři, a stejně se vrátíte zpět. Členové a návštěvníci vidí vždy vydání. Postranní lišta administrace ukazuje, které vydání čtenáři vidí.'] },
				{ heading: 'Vydání (správce)', body: ['Vydává jen správce: otevřete Vydání, zkontrolujte seznam změn, případně doplňte poznámku, zaškrtněte potvrzení a zvolte Vydat. Vydání zastaví chyba: blok typu, který už neexistuje, nebo chybějící soubor loga, ikony či písma. U každého problému je odkaz na místo opravy. Blok z pluginu je jen varování: vydání uloží jeho data, ne plugin. Pokud mezitím vydal někdo jiný, nic se nezapíše a změny zkontrolujete znovu. Vydání eviduje autora, čas a souhrn změn. Editor změny a historii vidí, ale vydávat nemůže.'] },
				{ heading: 'Návrat k dřívějšímu vydání', body: ['V historii může správce obnovit dřívější vydání. Návrat přidá nový záznam, nic nemaže a koncept nechá beze změny, takže rozdělaná práce nezmizí. Po návratu se koncept liší od toho, co čtenáři vidí; jeho vydání tyto úpravy vrátí. Původní soubory, které některé vydání používá, zůstanou na disku, i když je z knihovny smažete.'] },
				{ heading: 'Kdo manuál přečte', body: ['Režim přístupu, heslo, seznam povolených, sdílené odkazy a účty nejsou součástí vydání. Správce je nastavuje v Nastavení značky (Přístup) a v Uživatelích, platí okamžitě a návrat vydání nikdy neobnoví staré přístupové pravidlo. HTML, stažení, Markdown, llms.txt, tokeny i MCP se řídí stejným režimem. Nastavení Typofix (varianta, vypnutá pravidla, výjimky) se bere z vydání; samotná data pravidel jsou součástí verze aplikace.'] },
				{ heading: 'Neztraťte rozepsanou práci', body: ['Odkazy na nápovědu v editoru se otevírají v nové záložce, takže rozepsaný formulář zůstane beze změny. Před zavřením záložky editoru změny uložte.'] },
			],
		},
	},
	{
		id: 'markdown',
		title: { en: 'Markdown and AI-readable export', cs: 'Markdown a export pro AI' },
		summary: {
			en: 'Download the manual as Markdown or give a model the same text.',
			cs: 'Stáhněte manuál jako Markdown nebo předejte modelu stejný text.',
		},
		keywords: {
			en: ['export', 'markdown', 'md', 'download', 'ai', 'text', 'tokens'],
			cs: ['export', 'markdown', 'stažení', 'umělá inteligence', 'text', 'tokeny'],
		},
		sections: {
			en: [
				{ heading: 'Download', body: ['The whole manual is available as a Markdown file at /api/manual/export.md. Readers who may open the manual may read it. It carries text, rules, color values and links to files they may open.'] },
				{ heading: 'What is left out', body: ['Pictures are not embedded. Interactive blocks are reduced to their text content, so write rules as text, not only as an image.'] },
					{ heading: 'Other machine-readable files', body: ['/llms.txt is a short index for AI crawlers. /api/brand/tokens.json holds the brand colors as design tokens. Both, like the Markdown file, answer "Manual access required" when the reader may not open the manual, so a plain download of a password, e-mail list or secret-link manual does not work without that access.'] },
					{ heading: 'Typography rules for AI', body: ['The Markdown export ends with the Typography rules section (Typofix) for the manual language, so a model can follow the same quotes, dashes and spaces. See "Typography, Typofix setup and review".'] },
					{ heading: 'Keep it current', body: ['After the first release the files show the published release, not your draft. Publish first, then download. Check the result with the access mode in mind: see "Users, roles and access to the manual".'] },
			],
			cs: [
				{ heading: 'Stažení', body: ['Celý manuál je ke stažení jako soubor Markdown na adrese /api/manual/export.md. Číst ho smí ten, kdo smí otevřít manuál. Obsahuje texty, pravidla, hodnoty barev a odkazy na soubory, které smí otevřít.'] },
				{ heading: 'Co chybí', body: ['Obrázky se nevkládají. Interaktivní bloky se zredukují na textový obsah, proto pravidla pište i textem, ne jen obrázkem.'] },
					{ heading: 'Další strojově čitelné soubory', body: ['/llms.txt je stručný rozcestník pro AI roboty. /api/brand/tokens.json obsahuje barvy značky jako design tokeny. Oba soubory, stejně jako Markdown, odpoví „Manual access required“, pokud čtenář nesmí manuál otevřít, takže prosté stažení manuálu s heslem, seznamem e-mailů nebo tajným odkazem bez tohoto přístupu nefunguje.'] },
					{ heading: 'Typografická pravidla pro AI', body: ['Export Markdown končí sekcí Typografická pravidla (Typofix) pro jazyk manuálu, aby model dodržel stejné uvozovky, pomlčky a mezery. Viz „Typografie, nastavení a kontrola Typofix“.'] },
					{ heading: 'Aktuálnost', body: ['Po prvním vydání soubory ukazují vydané vydání, ne koncept. Nejdřív publikujte, pak stahujte. Výsledek ověřte s ohledem na režim přístupu: viz „Uživatelé, role a přístup k manuálu“.'] },
			],
		},
	},
	{
		id: 'mcp',
		title: { en: 'Connect an AI assistant over MCP', cs: 'Připojení AI asistenta přes MCP' },
		summary: {
			en: 'An MCP endpoint lets assistants read the manual and, with a personal token, fill its draft.',
			cs: 'Rozhraní MCP umožní asistentům číst manuál a s osobním tokenem doplňovat jeho koncept.',
		},
		keywords: {
			en: ['mcp', 'claude', 'chatgpt', 'cursor', 'assistant', 'tools', 'api', 'ai'],
			cs: ['mcp', 'claude', 'chatgpt', 'cursor', 'asistent', 'nástroje', 'rozhraní', 'umělá inteligence'],
		},
		sections: {
			en: [
				{ heading: 'Endpoint', body: ['The endpoint is /api/mcp on your Brandywine address. Without a token it only reads and follows the manual\'s access mode: a protected manual needs a session that can view it. Admin → AI access shows the address and how to connect Claude Code or Cursor.'] },
				{ heading: 'Filling the manual with AI', body: ['In Admin → AI access, an editor or administrator creates a personal token with an expiry and adds it to the client as an Authorization: Bearer header. The assistant then also gets list_block_types, get_page_blocks, create_page, update_page, add_block, update_block, move_block, list_colors, create_palette, add_color, update_color, list_text_styles, add_text_style and update_text_style. Every change is saved to the draft under the token owner\'s name; readers see it only after an administrator publishes it in Releases. A token cannot delete anything, publish, or change settings, users, access or tokens. Revoke a token there at any time; it stops working at once.'] },
				{ heading: 'Tools', body: ['list_pages, get_page, search, get_colors, get_typography and get_full_manual. If several pages share a title, get_page lists the candidates; use the page id.'] },
					{ heading: 'How to ask', body: ['get_page takes an id, a path such as /logo or a title. Long file lists show 100 files at a time; the note under the list tells the offset for the next page. search returns 5 pages by default, at most 20, and says when more match. get_typography ends with the Typofix typography rules. The tools only read; they cannot change the manual.'] },
					{ heading: 'Protected manuals', body: ['The endpoint accepts POST only. A personal token from AI access opens it for its editor or administrator. It answers "Manual access required" (403) unless the request is allowed by the access mode, for example a signed-in administrator or editor session. An assistant that cannot sign in or carry the manual\'s access cookie cannot read a password, e-mail list or secret-link manual. Only the public mode is supported for a plain client; check with your assistant before relying on it.'] },
					{ heading: 'Which version it reads', body: ['After the first release, MCP without a token shows the published release, as readers see it. With a personal token it works on the draft, like the editor.'] },
			],
			cs: [
				{ heading: 'Adresa', body: ['Rozhraní je na adrese /api/mcp vaší instalace Brandywine. Bez tokenu jen čte a řídí se režimem přístupu k manuálu: chráněný manuál vyžaduje přihlášení s právem ho číst. Adresu a návod pro Claude Code nebo Cursor najdete v Administraci → Přístup pro AI.'] },
				{ heading: 'Doplňování manuálu přes AI', body: ['V Administraci → Přístup pro AI si editor nebo správce vytvoří osobní token s platností a vloží ho do klienta jako hlavičku Authorization: Bearer. Asistent pak získá i nástroje list_block_types, get_page_blocks, create_page, update_page, add_block, update_block, move_block, list_colors, create_palette, add_color, update_color, list_text_styles, add_text_style a update_text_style. Každá změna se uloží do konceptu pod jménem majitele tokenu; čtenáři ji uvidí až po vydání v části Vydání. Token nic nesmaže, nevydá a nemění nastavení, uživatele, přístup ani tokeny. Token tam můžete kdykoli zrušit a přestane okamžitě fungovat.'] },
				{ heading: 'Nástroje', body: ['list_pages, get_page, search, get_colors, get_typography a get_full_manual. Pokud se název stránky opakuje, get_page vypíše kandidáty; použijte id stránky.'] },
					{ heading: 'Jak se ptát', body: ['get_page přijme id, cestu například /logo nebo název. Dlouhé seznamy souborů ukazují 100 souborů najednou; poznámka pod seznamem uvádí posun pro další část. search vrací ve výchozím stavu 5 stránek, nejvýše 20, a ohlásí, že další vyhovují. get_typography končí typografickými pravidly Typofix. Nástroje jen čtou, manuál měnit nemohou.'] },
					{ heading: 'Chráněné manuály', body: ['Rozhraní přijímá jen POST. Osobní token z Přístupu pro AI ho otevře pro svého editora nebo správce. Odpoví „Manual access required“ (403), pokud režim přístupu požadavek nepustí, například přihlášená relace správce nebo editora. Asistent, který se nepřihlásí a nepřenese přístupovou cookie manuálu, manuál s heslem, seznamem e-mailů nebo tajným odkazem nepřečte. Pro běžného klienta je podporován jen veřejný režim; než se na to spolehnete, ověřte to u svého asistenta.'] },
					{ heading: 'Kterou verzi čte', body: ['Po prvním vydání ukazuje MCP bez tokenu vydané vydání, tak jak ho vidí čtenáři. S osobním tokenem pracuje s konceptem, stejně jako editor.'] },
			],
		},
	},
	{
		id: 'assets',
		title: { en: 'Asset library and logo variants', cs: 'Knihovna assetů a varianty loga' },
		summary: {
			en: 'Upload files, organise them, check processing and publish approved logo files.',
			cs: 'Nahrajte soubory, uspořádejte je, ověřte zpracování a zveřejněte schválené soubory loga.',
		},
		keywords: {
			en: ['assets', 'upload', 'files', 'folder', 'tags', 'logo variants', 'dark logo', 'svg', 'png', 'pdf', 'video', 'webp', 'avif', 'convert', 'processing', 'failed', 'retry', 'original', 'delete file', 'logo download'],
			cs: ['assety', 'nahrát', 'nahrání', 'soubory', 'složka', 'štítky', 'varianty loga', 'tmavé logo', 'svg', 'png', 'pdf', 'video', 'webp', 'avif', 'převod', 'zpracování', 'chyba', 'zopakovat', 'originál', 'smazat soubor', 'stažení loga'],
		},
		sections: {
			en: [
				{ heading: 'Upload files', body: ['Open Assets and drag files onto the page or choose Upload. Before the upload starts you can pick a folder and add comma-separated tags. One file may be up to 200 MiB. Images, SVG, PDF, video, fonts and other documents are accepted.'] },
				{ heading: 'Organise and find', body: ['Create folders with a name, parent folder and color; drag folders to reorder or nest them. Use tags, the type filter (Images, Video, Documents, Fonts, Other), search, sorting and grid or list view. Search looks through the whole library: names, tags, folders and formats such as PDF or JPG. Long lists show 200 files; Load more adds the next ones. Select several files to move or delete them together.'] },
				{ heading: 'Processing status', body: ['Each file keeps its original. Separate outputs are made from it: preview, SVG check, video frame and, on request, WebP and AVIF copies. Open a file to see every output as Waiting, Processing, Ready or Failed. A failed output shows the reason and a Retry button; "Retry failed" repeats all failed outputs. A failed output never affects the original, which stays available for download. If outputs wait for more than ten minutes, a banner warns that the media worker may be stopped; ask whoever runs the server to check it (see the backup and operations guide for ./brandywine doctor and logs).'] },
				{ heading: 'Convert images', body: ['In the file details choose Convert and pick WebP or AVIF. The copy is queued and appears as another output; the original is not replaced.'] },
				{ heading: 'Logo variants for download', body: ['Use the Logo downloads block. Add a variant per use, for example "Primary", "Dark background" or "One color". For each variant name it, choose the preview background (light, dark or a color), choose the logo from the library and add extra files (SVG, PNG, PDF) with a label. Readers see the variant with its background and can download the files. Use Logo specification for the clear space and minimum size rules.'] },
				{ heading: 'Before you delete', body: ['Deleting a file asks for confirmation and cannot be undone. Blocks that use the file will then show a missing file; Manual check reports it. Originals used by a published release stay on disk. Replace a logo by uploading the new file and choosing it in the block, then publish.'] },
				{ heading: 'Who can do this', body: ['Administrators and editors manage the library. Members and visitors can only download what the manual offers them, according to the access mode.'] },
			],
			cs: [
				{ heading: 'Nahrání souborů', body: ['Otevřete Assety, přetáhněte soubory na stránku nebo zvolte Nahrát. Před nahráním můžete vybrat složku a přidat štítky oddělené čárkou. Jeden soubor smí mít nejvýše 200 MiB. Přijímají se obrázky, SVG, PDF, video, písma a další dokumenty.'] },
				{ heading: 'Uspořádání a hledání', body: ['Složky vytvoříte zadáním názvu, nadřazené složky a barvy; přetažením je přeřadíte nebo vnoříte. Použijte štítky, filtr typu (Obrázky, Video, Dokumenty, Písma, Ostatní), hledání, řazení a mřížku nebo seznam. Hledá se v celé knihovně: v názvech, štítcích, složkách i formátech, například PDF nebo JPG. Dlouhý seznam ukáže 200 souborů, další přidá Načíst další. Více souborů můžete označit a společně přesunout nebo smazat.'] },
				{ heading: 'Stav zpracování', body: ['Každý soubor si uchová originál. Z něj vznikají samostatné výstupy: náhled, kontrola SVG, snímek videa a na požádání kopie WebP a AVIF. Po otevření souboru uvidíte každý výstup jako Čeká, Zpracovává se, Připraveno nebo Chyba. U chyby je uveden důvod a tlačítko Zopakovat; „Zopakovat chybné“ opakuje všechny. Chybný výstup originál neovlivní, ten lze dál stáhnout. Pokud výstupy čekají déle než deset minut, upozornění hlásí, že zpracování médií se možná zastavilo; požádejte toho, kdo spravuje server, aby to zkontroloval (viz návod k zálohám a provozu, příkazy ./brandywine doctor a logs).'] },
				{ heading: 'Převod obrázků', body: ['V detailu souboru zvolte Převést a vyberte WebP nebo AVIF. Kopie se zařadí do fronty a objeví se jako další výstup; originál se nenahrazuje.'] },
				{ heading: 'Varianty loga ke stažení', body: ['Použijte blok Stažení loga. Přidejte variantu pro každé použití, například „Hlavní“, „Tmavé pozadí“ nebo „Jednobarevné“. U každé varianty zadejte název, zvolte pozadí náhledu (světlé, tmavé nebo barvu), vyberte logo z knihovny a přidejte další soubory (SVG, PNG, PDF) s popiskem. Čtenář uvidí variantu na jejím pozadí a stáhne soubory. Pravidla ochranné zóny a minimální velikosti patří do bloku Specifikace loga.'] },
				{ heading: 'Před smazáním', body: ['Smazání souboru vyžaduje potvrzení a nejde vrátit. Bloky, které soubor používají, pak ukážou chybějící soubor; Kontrola manuálu to nahlásí. Originály, které používá vydané vydání, zůstávají na disku. Logo nahradíte nahráním nového souboru, jeho výběrem v bloku a publikací.'] },
				{ heading: 'Kdo to smí', body: ['Knihovnu spravují správci a editoři. Členové a návštěvníci mohou stáhnout jen to, co jim manuál nabízí podle režimu přístupu.'] },
			],
		},
	},
	{
		id: 'colors',
		title: { en: 'Colors and contrast', cs: 'Barvy a kontrast' },
		summary: {
			en: 'Build the palette, check contrast and export color values.',
			cs: 'Sestavte paletu, ověřte kontrast a exportujte hodnoty barev.',
		},
		keywords: {
			en: ['colors', 'colours', 'palette', 'hex', 'rgb', 'cmyk', 'pantone', 'ral', 'gradient', 'shades', 'contrast', 'wcag', 'accessibility', 'export', 'css', 'scss', 'tokens', 'ase', 'swatch', 'group'],
			cs: ['barvy', 'paleta', 'hex', 'rgb', 'cmyk', 'pantone', 'ral', 'přechod', 'odstíny', 'kontrast', 'wcag', 'přístupnost', 'export', 'css', 'scss', 'tokeny', 'ase', 'skupina'],
		},
		sections: {
			en: [
				{ heading: 'Add and group colors', body: ['Open Colors and choose Add color. Give it a name and a value, then optionally put it in a group (Group button creates one; deleting a group keeps its colors, they become ungrouped). Names are free text: keep them unambiguous, because exports and the AI export list colors by name.'] },
				{ heading: 'Production references', body: ['Under Production references add Pantone, RAL, NCS or vinyl references with a label and value. They appear in the manual and in get_colors over MCP. A missing reference is not guessed.'] },
				{ heading: 'Shades and gradients', body: ['The Shades view shows tints of a color; click a shade to copy its HEX. The Gradients tab creates linear, radial or conic gradients from colour stops picked from the palette.'] },
				{ heading: 'Check contrast', body: ['Every color shows its contrast on white and on black. To check a text and background pair, add the Contrast checker block to a page: it shows sample text on the chosen colors with the WCAG ratio and a pass or fail result, and the sample text can be edited to try your own copy. Use the Colour proportions block to say how much of each color to use.'] },
				{ heading: 'Export values', body: ['Use Export on the Colors screen: CSS variables, SCSS variables, design tokens (JSON), Adobe Swatch Exchange (ASE), GIMP palette, and shades as CSS or tokens. Exports need a signed-in account and contain the colors as currently saved in the draft. Readers get the published colors through the manual, /api/brand/tokens.json, Markdown and MCP, subject to the access mode.'] },
				{ heading: 'Publish the change', body: ['Saved colors are a draft once a release exists. Readers, JSON and MCP show the new palette after an administrator publishes.'] },
				{ heading: 'Who can do this', body: ['Administrators and editors edit colors. A member cannot open this screen.'] },
			],
			cs: [
				{ heading: 'Přidání a seskupení barev', body: ['Otevřete Barvy a zvolte Přidat barvu. Zadejte název a hodnotu, volitelně barvu zařaďte do skupiny (tlačítko Skupina ji vytvoří; smazáním skupiny barvy zůstanou, jen budou bez skupiny). Názvy jsou volný text: volte je jednoznačně, protože exporty i export pro AI barvy vypisují podle názvu.'] },
				{ heading: 'Produkční reference', body: ['V části Produkční reference přidejte reference Pantone, RAL, NCS nebo fólie s popiskem a hodnotou. Zobrazí se v manuálu i v get_colors přes MCP. Chybějící reference se nedomýšlí.'] },
				{ heading: 'Odstíny a přechody', body: ['Zobrazení odstínů ukáže světlejší a tmavší varianty barvy; kliknutím na odstín zkopírujete jeho HEX. Karta Přechody vytvoří lineární, radiální nebo kuželové přechody z barevných zarážek vybraných z palety.'] },
				{ heading: 'Kontrola kontrastu', body: ['Každá barva ukazuje kontrast na bílé a na černé. Dvojici textu a pozadí ověříte blokem Kontrola kontrastu na stránce: ukáže ukázkový text na vybraných barvách s poměrem podle WCAG a výsledkem splněno či nesplněno; ukázkový text lze upravit a vyzkoušet vlastní znění. Blok Poměr barev říká, kolik které barvy použít.'] },
				{ heading: 'Export hodnot', body: ['Tlačítkem Exportovat na obrazovce Barvy stáhnete proměnné CSS, proměnné SCSS, design tokeny (JSON), Adobe Swatch Exchange (ASE), paletu GIMP a odstíny jako CSS nebo tokeny. Export vyžaduje přihlášený účet a obsahuje barvy tak, jak jsou uložené v konceptu. Čtenáři dostanou vydané barvy v manuálu, na /api/brand/tokens.json, v Markdownu a přes MCP podle režimu přístupu.'] },
				{ heading: 'Zveřejnění změny', body: ['Po prvním vydání jsou uložené barvy jen koncept. Čtenáři, JSON i MCP ukážou novou paletu, až správce vydání publikuje.'] },
				{ heading: 'Kdo to smí', body: ['Barvy upravují správci a editoři. Člen tuto obrazovku neotevře.'] },
			],
		},
	},
	{
		id: 'typography',
		title: { en: 'Typography, Typofix setup and review', cs: 'Typografie, nastavení a kontrola Typofix' },
		summary: {
			en: 'Add fonts and text styles, set up Typofix rules and review suggestions in the editor.',
			cs: 'Přidejte písma a textové styly, nastavte pravidla Typofix a zkontrolujte návrhy v editoru.',
		},
		keywords: {
			en: ['typography', 'fonts', 'font', 'license', 'text styles', 'type styles', 'typofix', 'typographic rules', 'quotes', 'dashes', 'non-breaking space', 'rule set', 'variant', 'exceptions', 'proofreader', 'czech typography', 'review suggestions', 'credit'],
			cs: ['typografie', 'písma', 'písmo', 'nahrát font', 'sazba', 'licence', 'textové styly', 'typofix', 'typografická pravidla', 'uvozovky', 'pomlčky', 'nezalomitelná mezera', 'sada pravidel', 'varianta', 'výjimky', 'korektor', 'česká typografie', 'kontrola návrhů', 'autoři'],
		},
		sections: {
			en: [
				{ heading: 'Add fonts', body: ['Open Typography and choose Add font. Enter the family, foundry, license and role (Display, Body, Mono or Accent). Add a source URL or upload .woff2, .ttf or .otf files for self-hosting. If you fill in the license, readers see it; a missing license is not a permission to distribute the font. Mark a variable font and define its axes after saving.'] },
				{ heading: 'Text styles', body: ['Under Type styles use Defaults or Add. Each style has a tag, size, line height, weight, tracking, a theme (universal, light or dark) and the colors it may use. Contrast is checked against white and black.'] },
				{ heading: 'Set up Typofix', body: ['Typofix suggests typographic fixes (quotes, dashes, non-breaking spaces) for the language of the manual. Set that language in Settings → Localization or Brand Settings → Manual content language. Localization shows the effective Typofix status after you save the language. The separate manual conventions in Localization are stored independently. At the bottom of Typography find Typography rules (Typofix). Choose Follow manual language, Choose rule set manually, or Turn checking off. If several rule sets match, for example academic and traditional rules for Czech, the first is used until you choose another. Add brand exceptions, one term per line: they are never changed and win over every rule. Untick a rule to stop suggesting it; it is also not given to AI as binding. Choose Save typography.'] },
				{ heading: 'Review suggestions', body: ['In a rich text editor choose the Typography button. Suggestions appear as a before and after list. Nothing changes automatically: tick the ones you accept and choose Apply selected, or Close to keep the original text. Warning-only rules are shown but cannot be applied. If checking is off, needs a rule set, or has no rules for the language, the panel says so and the text stays unchanged.'] },
				{ heading: 'Show the rules in the manual', body: ['Open a chapter, choose Add block and search for Typography rules. Tick the languages readers should see. With nothing ticked, the block follows the manual language. Each language uses its own rule set and exceptions from Typography. Under Your own rules add what no rule database knows, such as how to write the brand name; readers see them below the Typofix rules. Save the block and check the draft preview before publishing.'] },
				{ heading: 'Typofix and AI', body: ['get_typography over MCP and the Markdown export end with a Typography rules section: the rule set, its status, exceptions and the rules with examples. Assistants are told to follow them when writing text for the brand. The settings (variant, disabled rules, exceptions) come from the published release; the rule data ships with the app version.'] },
				{ heading: 'Credit', body: ['Typofix is the European Typographic Proofreader, a project of an international team. UMPRUM confirms Filip Blažek and Radek Sidun as its main researchers. Brandywine ships the Typofix data release 2.0.0 under CC BY 4.0 without changes to the data files. Typofix itself is also a Word add-in, an InDesign plugin and a web app.'], links: [{ label: 'Typofix for Word, InDesign and the web', href: 'https://typofix.org/download/' }, { label: 'European Typographic Proofreader at UMPRUM', href: 'https://www.umprum.cz/en/web/about-umprum/science-and-research/research-projects/european-typographic-proofreader' }, { label: 'CC BY 4.0', href: 'https://creativecommons.org/licenses/by/4.0/' }] },
				{ heading: 'Who can do this', body: ['Administrators and editors edit fonts, styles and Typofix settings.'] },
			],
			cs: [
				{ heading: 'Přidání písma', body: ['Otevřete Typografie a zvolte Přidat písmo. Zadejte rodinu, výrobce, licenci a roli (Display, Body, Mono nebo Accent). Přidejte zdrojovou adresu nebo nahrajte soubory .woff2, .ttf či .otf pro vlastní hosting. Vyplněnou licenci vidí čtenáři; chybějící licence neznamená povolení písmo šířit. Variabilní písmo označte a osy nastavte po uložení.'] },
				{ heading: 'Textové styly', body: ['V části Typografické styly použijte Výchozí nebo Přidat. Styl má značku, velikost, řádkování, tloušťku, prostrkání, motiv (univerzální, světlý nebo tmavý) a barvy, které smí použít. Kontrast se ověřuje proti bílé a černé.'] },
				{ heading: 'Nastavení Typofix', body: ['Typofix navrhuje typografické opravy (uvozovky, pomlčky, nezalomitelné mezery) podle jazyka manuálu. Jazyk nastavíte v Nastavení → Lokalizace nebo v Nastavení značky → Jazyk obsahu manuálu. Po uložení jazyka ukáže Lokalizace aktuální stav Typofix. Ruční konvence v Lokalizaci se ukládají samostatně. Dole v Typografii najdete Typografická pravidla (Typofix). Zvolte Podle jazyka manuálu, Vybrat sadu ručně nebo Vypnout kontrolu. Pokud jazyku odpovídá více sad, například akademická a typografická pravidla u češtiny, použije se první, dokud nevyberete jinou. Výjimky značky zadejte po jedné na řádek: nikdy se neupravují a mají přednost před všemi pravidly. Odškrtnuté pravidlo se nenabízí a AI jej nedostane jako závazné. Zvolte Uložit typografii.'] },
				{ heading: 'Kontrola návrhů', body: ['V editoru formátovaného textu zvolte tlačítko Typografie. Návrhy se zobrazí jako seznam před a po. Nic se nemění samo: zaškrtněte přijaté a zvolte Použít vybrané, nebo Zavřít a text zůstane původní. Pravidla jen s upozorněním se zobrazí, ale nelze je použít. Je-li kontrola vypnutá, chybí výběr sady nebo pro jazyk nejsou pravidla, panel to řekne a text zůstane beze změny.'] },
				{ heading: 'Pravidla sazby v manuálu', body: ['Otevřete kapitolu, zvolte Přidat blok a vyhledejte Typografická pravidla. Zaškrtněte jazyky, které mají čtenáři vidět. Prázdný výběr znamená jazyk manuálu. Každý jazyk přebírá vlastní sadu a výjimky z části Typografie. Do Vlastních pravidel značky doplňte, co žádná databáze pravidel nezná, třeba zápis názvu značky; čtenáři je uvidí pod pravidly Typofix. Blok uložte a před vydáním zkontrolujte náhled konceptu.'] },
				{ heading: 'Typofix a AI', body: ['get_typography přes MCP a export Markdown končí sekcí Typografická pravidla: sada, stav, výjimky a pravidla s příklady. Asistenti mají tato pravidla dodržet při psaní textu pro značku. Nastavení (varianta, vypnutá pravidla, výjimky) se bere z vydaného vydání; data pravidel jsou součástí verze aplikace.'] },
				{ heading: 'Autoři', body: ['Typofix je Evropský typografický korektor, projekt mezinárodního týmu. UMPRUM uvádí jako hlavní řešitele Filipa Blažka a Radka Siduna. Brandywine obsahuje data Typofix ve vydání 2.0.0 pod licencí CC BY 4.0 bez úprav datových souborů. Typofix je také doplněk pro Word, plugin pro InDesign a webová aplikace.'], links: [{ label: 'Typofix pro Word, InDesign a web', href: 'https://typofix.org/download/' }, { label: 'Evropský typografický korektor na UMPRUM', href: 'https://www.umprum.cz/en/web/about-umprum/science-and-research/research-projects/european-typographic-proofreader' }, { label: 'CC BY 4.0', href: 'https://creativecommons.org/licenses/by/4.0/' }] },
				{ heading: 'Kdo to smí', body: ['Písma, styly a nastavení Typofix upravují správci a editoři.'] },
			],
		},
	},
	{
		id: 'pages',
		title: { en: 'Pages and blocks', cs: 'Správa stránek a bloků' },
		summary: {
			en: 'Create, hide, reorder and delete pages and blocks without losing work.',
			cs: 'Vytvářejte, skrývejte, řaďte a mažte stránky a bloky bez ztráty práce.',
		},
		keywords: {
			en: ['pages', 'subpage', 'new page', 'rename', 'hide page', 'delete page', 'slug', 'url', 'hero', 'card image', 'block', 'hide block', 'move block', 'insert block', 'delete block', 'anchor', 'duplicate title', 'structure'],
			cs: ['stránky', 'podstránka', 'nová stránka', 'přejmenovat', 'skrýt stránku', 'smazat stránku', 'adresa', 'úvodní sekce', 'obrázek karty', 'blok', 'skrýt blok', 'přesunout blok', 'vložit blok', 'smazat blok', 'kotva', 'stejný název', 'struktura'],
		},
		sections: {
			en: [
				{ heading: 'Create pages', body: ['Open Manual (Brand Manual) and choose Add page, or the plus on a row for a subpage. Enter a title and optionally a description; the slug (URL segment) is filled in from the title and you can edit it. The description shows in cards, search and link previews.'] },
				{ heading: 'Rename, hide, delete', body: ['Each row has Edit blocks, Rename, Hide or Show, Add subpage and Delete. A hidden page is marked with a crossed eye. Deleting a page also deletes all its blocks and subpages and asks for confirmation first, so hide a page when you only want it out of sight.'] },
				{ heading: 'Page settings', body: ['In the page editor open Page settings for the hero heading, lead, hero image and colors, a card image for page cards, and whether subpage cards sit at the start or the end. Two pages may share a title; the slug and path tell them apart, and AI tools list the candidates by id.'] },
				{ heading: 'Add and arrange blocks', body: ['Use Add block at the end or Insert block between blocks. Move blocks with the Move up and Move down buttons. Hide a block to keep it in the page but out of the public manual; it is marked as hidden. Delete block cannot be undone. Give a block an anchor (for example our-colours) to link to it and to list it in the table of contents; an anchor must be unique on the page.'] },
				{ heading: 'Saving and reading', body: ['Save writes to the draft. Use "View in manual" to see it. Keep the help open in another tab: help links in the editor open in a new tab so your form is untouched. Readers see changes after an administrator publishes (once the first release exists).'] },
				{ heading: 'Who can do this', body: ['Administrators and editors manage pages and blocks. Only administrators publish.'] },
			],
			cs: [
				{ heading: 'Vytvoření stránek', body: ['Otevřete Brand manuál a zvolte Přidat stránku, nebo plus na řádku pro podstránku. Zadejte název a volitelně popis; slug (část adresy) se doplní z názvu a můžete ho upravit. Popis se zobrazí v kartách, hledání a náhledech odkazů.'] },
				{ heading: 'Přejmenování, skrytí, smazání', body: ['Každý řádek nabízí Upravit bloky, Přejmenovat, Skrýt nebo Zobrazit, Přidat podstránku a Smazat. Skrytá stránka je označena přeškrtnutým okem. Smazání stránky smaže i všechny její bloky a podstránky a nejdřív se zeptá; chcete-li stránku jen schovat, použijte Skrýt.'] },
				{ heading: 'Nastavení stránky', body: ['V editoru stránky otevřete Nastavení stránky: nadpis a úvod hlavičky, obrázek a barvy hlavičky, obrázek karty pro karty stránek a umístění karet podstránek na začátek nebo na konec. Dvě stránky mohou mít stejný název; odliší je slug a cesta a nástroje AI vypíšou kandidáty podle id.'] },
				{ heading: 'Přidání a řazení bloků', body: ['Použijte Přidat blok na konci nebo Vložit blok mezi bloky. Bloky přesouvejte tlačítky Výš a Níž. Skrytý blok zůstane na stránce, ale ve veřejném manuálu se nezobrazí; je označen jako skrytý. Smazání bloku nejde vrátit. Blok může mít kotvu (například nase-barvy) pro odkaz a obsah stránky; kotva musí být na stránce jedinečná.'] },
				{ heading: 'Ukládání a čtení', body: ['Uložit zapisuje do konceptu. Výsledek uvidíte přes „Zobrazit v manuálu“. Nápovědu nechte otevřenou v jiné záložce: odkazy na nápovědu v editoru se otevírají v nové záložce, aby formulář zůstal beze změny. Čtenáři změny uvidí, až správce publikuje (po prvním vydání).'] },
				{ heading: 'Kdo to smí', body: ['Stránky a bloky spravují správci a editoři. Publikovat smí jen správce.'] },
			],
		},
	},
	{
		id: 'access',
		title: { en: 'Users, roles and access to the manual', cs: 'Uživatelé, role a přístup k manuálu' },
		summary: {
			en: 'Add accounts, choose roles and decide who can read the published manual.',
			cs: 'Přidejte účty, zvolte role a rozhodněte, kdo smí číst vydaný manuál.',
		},
		keywords: {
			en: ['users', 'accounts', 'roles', 'admin', 'editor', 'member', 'invite', 'password', 'magic link', 'sign in', 'access mode', 'public', 'email list', 'allow list', 'secret link', 'share link', 'revoke', 'permissions', 'private manual'],
			cs: ['uživatelé', 'účty', 'role', 'správce', 'editor', 'člen', 'pozvat', 'heslo', 'magic link', 'přihlášení', 'režim přístupu', 'veřejný', 'seznam e-mailů', 'tajný odkaz', 'sdílený odkaz', 'zrušit odkaz', 'oprávnění', 'soukromý manuál'],
		},
		sections: {
			en: [
				{ heading: 'Roles', body: ['Member: view and download only. Editor: manage colors, typography, assets and the manual, see changes and history, preview the draft. Administrator: everything, including users, Brand Settings, Settings, plugins and publishing. Administrators and editors always pass every access mode.'] },
				{ heading: 'Add and manage users', body: ['Only administrators open Users. Choose Add user, enter name, e-mail, role and a password of at least 8 characters, or leave the password for a magic link. The e-mail cannot be changed later and you cannot change your own role. Use the Magic link button to create a sign-in link valid for 15 minutes; anyone with the link can sign in as that user, so send it privately. Delete asks for confirmation.'] },
				{ heading: 'Choose the access mode', body: ['An administrator opens Brand Settings, section Access. Public: anyone with the address. Password: visitors pass a shared password gate; set a new password or leave the field empty to keep the current one. Email list: only signed-in users whose e-mail is listed; an entry like *@example.com allows a whole domain. Secret link: only a valid, unrevoked link opens the manual; signing in alone is not enough for members. Save the mode.'] },
				{ heading: 'Shared links', body: ['Choose the Secret link mode and save it, then in Shared links pick the validity (1, 7, 30, 90 or 365 days) and Create link. Copy the link at once: it is shown only once. A link opens the currently published manual until it expires or you choose Revoke; revoking takes effect on the reader\'s next request. Files already downloaded cannot be recalled.'] },
				{ heading: 'What the mode protects', body: ['Pages, downloads, Markdown, llms.txt, tokens and MCP follow the same mode. Access rules apply immediately and are not part of a release, so a rollback never restores an old rule. After changing the mode, open the manual in a private window to confirm what a reader sees.'] },
			],
			cs: [
				{ heading: 'Role', body: ['Člen: jen prohlíží a stahuje. Editor: spravuje barvy, typografii, assety a manuál, vidí změny a historii a náhled konceptu. Správce: vše, včetně uživatelů, Nastavení značky, Nastavení, pluginů a publikace. Správci a editoři projdou každým režimem přístupu.'] },
				{ heading: 'Přidání a správa uživatelů', body: ['Uživatele otevře jen správce. Zvolte Přidat uživatele, zadejte jméno, e-mail, roli a heslo alespoň o 8 znacích, nebo heslo nechte na magic linku. E-mail později nelze změnit a vlastní roli neměníte. Tlačítko Magic link vytvoří přihlašovací odkaz platný 15 minut; kdokoli s odkazem se přihlásí jako daný uživatel, proto ho posílejte soukromě. Smazání vyžaduje potvrzení.'] },
				{ heading: 'Volba režimu přístupu', body: ['Správce otevře Nastavení značky, sekci Přístup. Veřejný: kdokoli s adresou. Heslo: návštěvník projde společnou bránou s heslem; zadejte nové heslo, nebo pole nechte prázdné a zůstane stávající. Seznam e-mailů: jen přihlášení uživatelé s uvedeným e-mailem; zápis *@example.com povolí celou doménu. Tajný odkaz: manuál otevře jen platný, nezrušený odkaz; samotné přihlášení členovi nestačí. Režim uložte.'] },
				{ heading: 'Sdílené odkazy', body: ['Zvolte režim Tajný odkaz a uložte ho, pak v části Sdílené odkazy vyberte platnost (1, 7, 30, 90 nebo 365 dní) a zvolte Vytvořit odkaz. Odkaz zkopírujte hned: zobrazí se jen jednou. Odkaz otevírá právě vydaný manuál, dokud nevyprší nebo ho nezrušíte; zrušení platí od dalšího požadavku čtenáře. Již stažené soubory nelze vzít zpět.'] },
				{ heading: 'Co režim chrání', body: ['Stránky, stažení, Markdown, llms.txt, tokeny i MCP se řídí stejným režimem. Pravidla přístupu platí okamžitě a nejsou součástí vydání, takže návrat vydání nikdy neobnoví staré pravidlo. Po změně režimu otevřete manuál v anonymním okně a ověřte, co uvidí čtenář.'] },
			],
		},
	},
	{
		id: 'audit',
		title: { en: 'Manual check (audit)', cs: 'Kontrola manuálu' },
		summary: {
			en: 'Find empty blocks, missing files and weak spots before you publish.',
			cs: 'Najděte prázdné bloky, chybějící soubory a slabá místa před publikací.',
		},
		keywords: {
			en: ['audit', 'manual check', 'check', 'errors', 'recommendations', 'tips', 'score', 'missing file', 'empty block', 'alt text', 'duplicate anchor', 'broken', 'before publishing'],
			cs: ['audit', 'kontrola manuálu', 'kontrola', 'chyby', 'doporučení', 'tipy', 'skóre', 'chybějící soubor', 'prázdný blok', 'alternativní text', 'duplicitní kotva', 'rozbité', 'před publikací'],
		},
		sections: {
			en: [
				{ heading: 'Open the check', body: ['Open Manual and choose Manual check. Administrators and editors can use it.'] },
				{ heading: 'Read the result', body: ['Findings are grouped by page, and by Brand & settings. Filter them by Errors, Recommendations and Tips. Typical findings: no active landing page, an empty page or block, a missing logo or image file, an image without alternative text, a low-contrast hero, a button without a link, a duplicate anchor, no fonts or typographic rules. The score is only indicative and does not replace a brand or accessibility review.'] },
				{ heading: 'Fix and recheck', body: ['Select a finding to jump to the page or block where you fix it, save, then choose Check again. Hidden blocks are listed as information, not as a failure.'] },
				{ heading: 'Before publishing', body: ['Publishing stops on missing logo, favicon or font files and on block types that no longer exist; the audit finds more, including recommendations that never stop a release. Run the check, fix errors, then ask an administrator to publish.'] },
			],
			cs: [
				{ heading: 'Otevření kontroly', body: ['Otevřete Brand manuál a zvolte Kontrola manuálu. Použít ji mohou správci a editoři.'] },
				{ heading: 'Čtení výsledku', body: ['Nálezy jsou seskupeny podle stránek a části Značka a nastavení. Filtrujte je podle Chyby, Doporučení a Tipy. Typické nálezy: chybí aktivní úvodní stránka, prázdná stránka nebo blok, chybějící soubor loga či obrázku, obrázek bez alternativního textu, nízký kontrast hlavičky, tlačítko bez odkazu, duplicitní kotva, chybějící písma nebo typografická pravidla. Skóre je jen orientační a nenahrazuje kontrolu značky ani přístupnosti.'] },
				{ heading: 'Oprava a opětovná kontrola', body: ['Po výběru nálezu se otevře stránka nebo blok, kde ho opravíte. Uložte a zvolte Zkontrolovat znovu. Skryté bloky jsou uvedeny jako informace, ne jako chyba.'] },
				{ heading: 'Před publikací', body: ['Vydání zastaví chybějící soubor loga, ikony či písma a typ bloku, který už neexistuje; kontrola najde víc, včetně doporučení, která vydání nikdy nezastaví. Spusťte kontrolu, opravte chyby a požádejte správce o publikaci.'] },
			],
		},
	},
	{
		id: 'backup',
		title: { en: 'Operations: backup and restore', cs: 'Provoz: zálohování a obnova' },
		summary: {
			en: 'Back up the database, files and plugins, check a backup and restore it.',
			cs: 'Zálohujte databázi, soubory a pluginy, ověřte zálohu a obnovte ji.',
		},
		keywords: {
			en: ['backup', 'restore', 'recovery', 'disaster', 'server', 'docker', 'doctor', 'update', 'automatic backup', 'schedule', 'snapshot', 'checksum', 'database', 'uploads', 'command line', 'data loss'],
			cs: ['záloha', 'zálohování', 'zálohovat', 'obnova', 'obnovit', 'havárie', 'server', 'docker', 'doctor', 'aktualizace', 'automatická záloha', 'plán', 'kontrolní součet', 'databáze', 'nahrané soubory', 'příkazová řádka', 'ztráta dat'],
		},
		sections: {
			en: [
				{ heading: 'Who and where', body: ['Backups run on the server, not in the admin. Whoever runs the installation opens a terminal in the Brandywine folder. The full reference is docs/INSTALL.md in the repository.'] },
				{ heading: 'Make a backup', body: ['Run ./brandywine backup. It writes a dated folder in backups/ with database.dump, uploads.tar.gz, plugins.tar.gz, manifest.txt and SHA256SUMS. Copy backups/ somewhere other than the server; a backup on the same disk does not survive losing it. ./brandywine update makes a backup first.'] },
				{ heading: 'Automatic backups', body: ['They are off by default. Turn them on following "Automatic backups" in docs/INSTALL.md. Defaults: a snapshot every 24 hours, kept 14 days, in backups/automatic. ./brandywine doctor shows the last success and failure. Database, uploads and plugins are read one after another, so a change made during a backup may be in one part only.'] },
				{ heading: 'Restore', body: ['Run ./brandywine restore backups/<folder>. It first checks that database.dump and uploads.tar.gz exist, that SHA256SUMS lists exactly the archives and every hash matches, and that the dump and archives can be read. If a check fails it stops with "Nothing was changed." After the checks, type RESTORE to confirm. The command then makes a safety backup and restores the data. Automatic backups pause during a restore.'] },
				{ heading: 'Older backups', body: ['A backup without SHA256SUMS is accepted with a warning: it cannot be checked for damage, so compare it with your off-server copy. A backup without plugins.tar.gz keeps the runtime plugins installed now.'] },
				{ heading: 'After a restore', body: ['Open the manual and the admin and check pages, files, plugins, users and access. Write down how long the restore took; that is your real recovery time. Run ./brandywine doctor and ./brandywine logs if something looks wrong.'] },
				{ heading: 'Limits', body: ['Access settings, accounts, releases and files come back with the database and uploads of the backup you restore, so changes made after that backup are lost.'] },
			],
			cs: [
				{ heading: 'Kdo a kde', body: ['Zálohy se provádějí na serveru, ne v administraci. Kdo instalaci spravuje, otevře terminál ve složce Brandywine. Úplný popis je v docs/INSTALL.md v repozitáři.'] },
				{ heading: 'Vytvoření zálohy', body: ['Spusťte ./brandywine backup. Vznikne složka s datem v backups/ obsahující database.dump, uploads.tar.gz, plugins.tar.gz, manifest.txt a SHA256SUMS. Složku backups/ zkopírujte mimo server; záloha na stejném disku nepřežije jeho ztrátu. ./brandywine update nejdřív zálohuje.'] },
				{ heading: 'Automatické zálohy', body: ['Ve výchozím stavu jsou vypnuté. Zapněte je podle části „Automatic backups“ v docs/INSTALL.md. Výchozí hodnoty: záloha každých 24 hodin, uchování 14 dní, složka backups/automatic. ./brandywine doctor ukáže poslední úspěch i selhání. Databáze, nahrané soubory a pluginy se čtou postupně, takže změna provedená během zálohy může být jen v jedné části.'] },
				{ heading: 'Obnova', body: ['Spusťte ./brandywine restore backups/<složka>. Nejdřív ověří, že existují database.dump a uploads.tar.gz, že SHA256SUMS uvádí přesně tyto archivy a všechny součty sedí a že lze dump i archivy přečíst. Pokud kontrola selže, skončí hlášením „Nothing was changed.“ Po kontrole potvrďte obnovu zadáním RESTORE. Příkaz poté vytvoří pojistnou zálohu a obnoví data. Automatické zálohy se během obnovy pozastaví.'] },
				{ heading: 'Starší zálohy', body: ['Záloha bez SHA256SUMS se přijme s varováním: nelze ověřit poškození, porovnejte ji proto s kopií mimo server. Záloha bez plugins.tar.gz ponechá právě nainstalované runtime pluginy.'] },
				{ heading: 'Po obnově', body: ['Otevřete manuál i administraci a zkontrolujte stránky, soubory, pluginy, uživatele a přístup. Zapište si, jak obnova trvala; to je vaše skutečná doba obnovy. Při pochybnostech spusťte ./brandywine doctor a ./brandywine logs.'] },
				{ heading: 'Omezení', body: ['Nastavení přístupu, účty, vydání i soubory se vrátí podle obnovené zálohy, takže změny provedené po jejím vytvoření se ztratí.'] },
			],
		},
	},
	{
		id: 'plugins',
		title: { en: 'Plugins', cs: 'Pluginy' },
		summary: {
			en: 'Install, switch on, update and remove runtime plugins safely.',
			cs: 'Bezpečně instalujte, zapínejte, aktualizujte a odebírejte runtime pluginy.',
		},
		keywords: {
			en: ['plugin', 'plugins', 'extension', 'zip', 'upload plugin', 'enable', 'disable', 'update plugin', 'remove plugin', 'custom block', 'security', 'trust', 'PLUGIN_INSTALLS'],
			cs: ['plugin', 'pluginy', 'rozšíření', 'zip', 'nahrát plugin', 'zapnout', 'vypnout', 'aktualizovat plugin', 'odebrat plugin', 'vlastní blok', 'bezpečnost', 'důvěra', 'PLUGIN_INSTALLS'],
		},
		sections: {
			en: [
				{ heading: 'What a plugin does', body: ['A runtime plugin is a .zip file that can add manual blocks, admin pages, API routes and event handlers. It works as soon as it is switched on, without a rebuild. Developers find the package format in docs/extending/runtime-plugins.md.'] },
				{ heading: 'Trust first', body: ['A plugin runs its own code on the server with full access to your data. Only administrators can install plugins, and you should install only those from authors you trust.'] },
				{ heading: 'Install and switch on', body: ['Open Plugins and choose Upload plugin (.zip). The plugin is installed switched off; enable it in the list. Uploading a newer version of the same plugin updates it and keeps it switched on. If the page says installing is turned off, the server has PLUGIN_INSTALLS=disabled: installed plugins can still be enabled and disabled, but not uploaded.'] },
				{ heading: 'Disable and remove', body: ['Disabling hides the plugin\'s blocks (they show a placeholder), its pages and its routes at once. Removing deletes its files; its stored data and the blocks on your pages stay and come back if you install the plugin again. Built-in plugins from the installation\'s plugins/ folder are listed separately and change only by a rebuild.'] },
				{ heading: 'Plugins and releases', body: ['Publishing a block from a plugin is only a warning: the release stores the block data, not the plugin. If the plugin is later off, readers of that page may see a placeholder. Manual check and the publishing review show affected blocks.'] },
				{ heading: 'Backups', body: ['Plugin packages are included in ./brandywine backup (plugins.tar.gz). Only administrators open the Plugins screen.'] },
			],
			cs: [
				{ heading: 'K čemu plugin slouží', body: ['Runtime plugin je soubor .zip, který může přidat bloky manuálu, administrační stránky, API a obsluhu událostí. Funguje hned po zapnutí, bez přebuildování. Vývojáři najdou formát balíčku v docs/extending/runtime-plugins.md.'] },
				{ heading: 'Nejdřív důvěra', body: ['Plugin spouští vlastní kód na serveru s plným přístupem k vašim datům. Instalovat je smí jen správce a instalujte jen pluginy od autorů, kterým důvěřujete.'] },
				{ heading: 'Instalace a zapnutí', body: ['Otevřete Pluginy a zvolte Nahrát plugin (.zip). Plugin se nainstaluje vypnutý; zapněte ho v seznamu. Nahráním novější verze stejného pluginu se aktualizuje a zůstane zapnutý. Pokud stránka hlásí, že instalace je vypnutá, server má PLUGIN_INSTALLS=disabled: nainstalované pluginy lze dál zapínat a vypínat, ale nelze nahrávat nové.'] },
				{ heading: 'Vypnutí a odebrání', body: ['Vypnutí okamžitě skryje bloky pluginu (ukážou zástupný text), jeho stránky i trasy. Odebrání smaže jeho soubory; uložená data i bloky na stránkách zůstanou a vrátí se po opětovné instalaci. Zabudované pluginy ze složky plugins/ instalace jsou uvedeny zvlášť a mění se jen přebuildováním.'] },
				{ heading: 'Pluginy a vydání', body: ['Blok z pluginu je při publikaci jen varování: vydání uloží data bloku, ne plugin. Pokud je plugin později vypnutý, čtenář může na stránce vidět zástupný text. Dotčené bloky ukáže Kontrola manuálu i přehled při publikaci.'] },
				{ heading: 'Zálohy', body: ['Balíčky pluginů jsou součástí ./brandywine backup (plugins.tar.gz). Obrazovku Pluginy otevře jen správce.'] },
			],
		},
	},
	{
		id: 'activity',
		title: { en: 'Activity log', cs: 'Protokol aktivity' },
		summary: {
			en: 'See who changed what and when, including AI and sign-ins.',
			cs: 'Zjistěte, kdo co změnil a kdy, včetně AI a přihlášení.',
		},
		keywords: {
			en: ['activity', 'log', 'audit', 'history', 'who changed', 'changes', 'sign-in', 'failed login', 'export', 'csv'],
			cs: ['aktivita', 'protokol', 'log', 'audit', 'historie', 'kdo změnil', 'změny', 'přihlášení', 'neúspěšné přihlášení', 'export', 'csv'],
		},
		sections: {
			en: [
				{ heading: 'What is recorded', body: ['Every change made in the admin or through an AI token: pages, blocks, colours, palettes, gradients, fonts and text styles, files and folders, brand and access settings, Typofix, users and roles, share links, webhooks, plugins and AI tokens. Also sign-ins, failed sign-in attempts with the e-mail that was typed, sign-in links and password resets, sign-outs, releases and rollbacks, and the welcome wizard.'] },
				{ heading: 'What an entry shows', body: ['The time, the person, where the change came from (Admin, AI with the token name, or Not signed in), the action and the item. Open Changes to see each field before and after; long texts are shortened. Passwords, tokens and secrets are never stored, only that they changed.'] },
				{ heading: 'Finding something', body: ['Filter by person, area, source and dates, or search names, e-mails and actions. Filters stay in the address, so you can share a view. Download CSV exports the current view (at most the newest 10 000 entries).'] },
				{ heading: 'Who can see it and for how long', body: ['Only administrators open Activity, because it contains accounts and sign-ins. Entries are kept for 12 months by default; the server setting AUDIT_RETENTION_DAYS changes it. The log is part of every backup.'] },
			],
			cs: [
				{ heading: 'Co se zaznamenává', body: ['Každá změna v administraci nebo přes AI token: stránky, bloky, barvy, palety, gradienty, písma a textové styly, soubory a složky, nastavení značky a přístupu, Typofix, uživatelé a role, sdílené odkazy, webhooky, pluginy a AI tokeny. Dále přihlášení, neúspěšné pokusy o přihlášení se zadaným e-mailem, odkazy pro přihlášení a obnovy hesla, odhlášení, vydání a návraty a úvodní průvodce.'] },
				{ heading: 'Co záznam ukazuje', body: ['Čas, osobu, odkud změna přišla (Administrace, AI s názvem tokenu, nebo Bez přihlášení), akci a položku. V části Změny je každé pole před a po; dlouhé texty jsou zkrácené. Hesla, tokeny a tajné klíče se nikdy neukládají, jen to, že se změnily.'] },
				{ heading: 'Hledání', body: ['Filtrujte podle osoby, oblasti, zdroje a data nebo hledejte v názvech, e-mailech a akcích. Filtry zůstávají v adrese, takže výběr můžete sdílet. Stáhnout CSV vyexportuje aktuální výběr (nejvýše 10 000 nejnovějších záznamů).'] },
				{ heading: 'Kdo ho vidí a jak dlouho', body: ['Aktivitu otevřou jen správci, protože obsahuje účty a přihlášení. Záznamy se ve výchozím stavu uchovávají 12 měsíců; mění to nastavení serveru AUDIT_RETENTION_DAYS. Protokol je součástí každé zálohy.'] },
			],
		},
	},
];

export function normalizeLocale(locale: string | null | undefined): HelpLocale {
	return locale === 'cs' ? 'cs' : 'en';
}

export function getArticle(id: string): HelpArticle | undefined {
	return HELP_ARTICLES.find((a) => a.id === id);
}

/** Block types whose forms concern usage rules, logo, colors or type. */
const USAGE_BLOCKS = new Set([
	'do_dont', 'logo_spec', 'logo_download', 'colors', 'color_ratio', 'contrast_checker',
	'typography', 'text_styles', 'font_usage', 'typo_rules', 'naming',
]);

/** Help article for a block type; unknown and plugin blocks get the block overview. */
export function helpArticleForBlock(type: string | null | undefined): string {
	if (type === 'typofix_rules') return 'typography';
	return type && USAGE_BLOCKS.has(type) ? 'usage-examples' : 'blocks';
}

export function helpHref(id?: string): string {
	return id ? `/admin/help/${encodeURIComponent(id)}` : '/admin/help';
}
