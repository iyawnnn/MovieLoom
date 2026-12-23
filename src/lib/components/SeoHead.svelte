<script lang="ts">
	import { ROBOTS, jsonLd } from '../seo';

	let {
		title,
		description,
		url,
		image,
		ld
	}: { title: string; description: string; url: string; image?: string | null; ld?: unknown } =
		$props();
	const full = $derived(title === 'MovieLoom' ? title : `${title} | MovieLoom`);
</script>

<svelte:head>
	<title>{full}</title>
	<meta name="description" content={description} />
	<meta name="robots" content={ROBOTS} />
	<link rel="canonical" href={url} />
	<meta property="og:site_name" content="MovieLoom" />
	<meta property="og:title" content={full} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={url} />
	<meta property="og:type" content="website" />
	{#if image}<meta property="og:image" content={image} />{/if}
	<meta name="twitter:card" content={image ? 'summary_large_image' : 'summary'} />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- JSON.stringify output with < escaped, not user HTML -->
	{#if ld}{@html `<script type="application/ld+json">${jsonLd(ld)}</script>`}{/if}
</svelte:head>
