<script lang="ts">
	import Icon from '../ui/Icon.svelte';

	let { tmdb = false }: { tmdb?: boolean } = $props();

	const links = [
		{ href: '/browse', label: 'Browse' },
		{ href: '/franchises', label: 'Franchises' },
		{ href: '/ask', label: 'Ask' },
		{ href: '/library', label: 'Library' },
		{ href: '/about', label: 'About' }
	];
	const legal = [
		{ href: '/legal', label: 'Legal and sources' },
		{ href: '/privacy', label: 'Privacy' },
		{ href: '/terms', label: 'Terms' }
	];
	function toTop() {
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
		document.getElementById('main')?.focus({ preventScroll: true });
	}
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<!-- The end of the reel: our camera throws its light down the page, and the last lines stand in the beam. -->
<footer class="relative isolate mt-16 overflow-hidden">
	<div class="beam" aria-hidden="true"></div>
	<div class="page-x grid justify-items-center gap-7 pt-14 pb-10 text-center md:pt-20">
		<a href="/" aria-label="MovieLoom, home" class="lamp relative rounded-lg">
			<img src="/favicon.svg" alt="" width="75" height="80" loading="lazy" class="h-20 w-auto" />
		</a>
		<nav aria-label="Footer" class="mt-4 grid justify-items-center gap-1.5">
			<ul class="flex flex-wrap justify-center gap-x-5">
				{#each links as l (l.href)}
					<li>
						<a
							href={l.href}
							class="inline-flex min-h-11 min-w-11 items-center justify-center text-base font-semibold text-ink no-underline hover:underline"
						>
							{l.label}
						</a>
					</li>
				{/each}
			</ul>
			<ul class="flex flex-wrap justify-center gap-x-5">
				{#each legal as l (l.href)}
					<li>
						<a
							href={l.href}
							class="inline-flex min-h-11 min-w-11 items-center justify-center text-sm text-ink-muted no-underline hover:text-ink"
						>
							{l.label}
						</a>
					</li>
				{/each}
			</ul>
		</nav>
		<button
			type="button"
			onclick={toTop}
			class="toggle size-11"
			aria-label="Back to top"
			title="Back to top"
		>
			<Icon name="arrow-up" size={19} />
		</button>
		<div
			class="grid max-w-[68ch] justify-items-center gap-3 text-xs leading-relaxed text-ink-muted"
		>
			{#if tmdb}
				<img
					src="/tmdb.svg"
					alt="TMDB"
					width="92"
					height="12"
					loading="lazy"
					class="h-3 w-auto opacity-80"
				/>
				<p>
					This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise
					approved by TMDB.
				</p>
			{/if}
			<p>
				Film facts from Wikidata (CC0){tmdb ? ' and TMDB' : ''}, some images from Trakt, trailers
				via YouTube, AI by Cloudflare Workers AI (Built with Llama). Not endorsed or certified by
				Trakt.
			</p>
		</div>
	</div>
</footer>

<style>
	/* A cone of warm light from the lamp, widening and fading downwards. Still: nothing here moves. */
	.beam {
		position: absolute;
		z-index: -1;
		top: 8.5rem;
		left: 50%;
		width: min(76rem, 150vw);
		height: calc(100% - 8.5rem);
		transform: translateX(-50%);
		filter: blur(
			20px
		); /* on the parent: a blur on the clipped shape itself would be cut at its edge */
	}
	.beam::before {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(
			to bottom,
			rgb(255 226 206 / 0.24),
			rgb(229 60 50 / 0.06) 50%,
			transparent 90%
		);
		clip-path: polygon(48% 0, 52% 0, 90% 100%, 10% 100%);
	}
	.lamp::before {
		content: '';
		position: absolute;
		z-index: -1;
		inset: -3.5rem -5rem;
		background: radial-gradient(closest-side, rgb(229 9 20 / 0.34), transparent);
	}
</style>
