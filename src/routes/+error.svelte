<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/components/Button.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import SeoHead from '#lib/components/SeoHead.svelte';

	const notFound = $derived(page.status === 404);
</script>

<SeoHead
	title={notFound ? 'Page not found' : 'Something went wrong'}
	description="MovieLoom"
	url={page.url.origin + page.url.pathname}
/>
<div class="page-x py-16">
	<h1 class="sr-only">{notFound ? 'Page not found' : 'Something went wrong'}</h1>
	<ErrorState
		title={notFound ? 'We could not find that page' : 'Something went wrong'}
		description={notFound
			? 'The film or page may have been removed, or the link is mistyped.'
			: 'The problem is on our side. Try again in a moment.'}
	>
		{#snippet actions()}
			<Button href="/" variant="primary">Back to home</Button>
			<Button href="/search">Search films</Button>
		{/snippet}
	</ErrorState>
</div>
