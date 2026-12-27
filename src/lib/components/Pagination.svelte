<script lang="ts">
	import Button from './Button.svelte';

	// Previous and Next as real links, so each page has an address and Back works. Nothing to show for a single page.
	let { page, pages, href }: { page: number; pages: number; href: (page: number) => string } =
		$props();
</script>

{#if pages > 1}
	<nav aria-label="Pagination" class="mt-10 flex items-center justify-between gap-4">
		<Button
			href={href(page - 1)}
			aria-disabled={page <= 1}
			tabindex={page <= 1 ? -1 : undefined}
			rel="prev"
		>
			Previous
		</Button>
		<p class="text-sm text-ink-muted" aria-current="page">Page {page} of {pages}</p>
		<Button
			href={href(page + 1)}
			aria-disabled={page >= pages}
			tabindex={page >= pages ? -1 : undefined}
			rel="next"
		>
			Next
		</Button>
	</nav>
{/if}
