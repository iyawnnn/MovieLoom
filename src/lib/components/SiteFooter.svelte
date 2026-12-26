<script lang="ts">
	let { tmdb = false }: { tmdb?: boolean } = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured and these routes belong to later checkpoints, so typed resolve() has no route ids yet -->
<footer class="mt-12 bg-surface/60">
	<div class="page-x grid gap-1 py-6 text-xs text-ink-muted">
		<nav aria-label="Footer" class="flex flex-wrap gap-x-5">
			<a
				href="/about"
				class="inline-flex min-h-11 min-w-11 items-center text-sm font-semibold text-ink"
			>
				About
			</a>
			<a href="/legal" class="inline-flex min-h-11 items-center text-sm font-semibold text-ink">
				Legal and sources
			</a>
		</nav>
		<p class="max-w-3xl">
			{#if tmdb}
				Film data from TMDB and Wikidata (CC0), images from TMDB and Trakt, trailers via YouTube, AI
				by Cloudflare Workers AI (Built with Llama). MovieLoom uses TMDB and the TMDB APIs but is
				not endorsed, certified, or otherwise approved by TMDB, and uses Trakt but is not endorsed
				or certified by Trakt.
			{:else}
				Film data from Wikidata (CC0), images from Trakt, trailers via YouTube, AI by Cloudflare
				Workers AI (Built with Llama). MovieLoom uses Trakt but is not endorsed or certified by
				Trakt.
			{/if}
		</p>
	</div>
</footer>
