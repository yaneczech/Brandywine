<script lang="ts">
	import type { BlockRenderProps } from '../types';
	import RichTextRender from '../rich_text/Render.svelte';

	const props: BlockRenderProps = $props();
</script>

<!-- The editor stores rich content; older blocks keep their Markdown text. Rich text reads both. -->
<RichTextRender {...props} />
