// The copy button appears only where it can work
for (const button of document.querySelectorAll('.command button')) {
	if (!navigator.clipboard) continue;
	const label = button.textContent;
	button.hidden = false;
	button.addEventListener('click', async () => {
		try {
			await navigator.clipboard.writeText(button.previousElementSibling.textContent.trim());
			button.textContent = button.dataset.done;
		} catch {
			getSelection().selectAllChildren(button.previousElementSibling);
			return;
		}
		setTimeout(() => (button.textContent = label), 2000);
	});
}
