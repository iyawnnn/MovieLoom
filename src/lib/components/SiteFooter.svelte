<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured and these routes belong to later checkpoints, so typed resolve() has no route ids yet -->
<footer class="mt-16 border-t border-line bg-surface">
	<div class="page-x grid gap-4 py-10 text-sm text-ink-muted">
		<p class="max-w-3xl">
			Film data from Wikidata (CC0); images from Trakt; trailers via YouTube; AI by Cloudflare
			Workers AI, Built with Llama.
		</p>
		<p class="max-w-3xl">MovieLoom uses Trakt but is not endorsed or certified by Trakt.</p>
		<nav aria-label="Footer" class="flex flex-wrap gap-x-6">
			<a href="/about" class="inline-flex min-h-11 min-w-11 items-center text-ink">About</a>
			<a href="/legal" class="inline-flex min-h-11 items-center text-ink">Legal and sources</a>
		</nav>
	</div>
</footer>
