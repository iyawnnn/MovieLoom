<script lang="ts">
	// Provider notices and logos live on /legal (Sources & Credits), where TMDB's FAQ asks for them.
	const links = [
		{ href: '/browse', label: 'Browse' },
		{ href: '/franchises', label: 'Franchises' },
		{ href: '/ask', label: 'Ask' },
		{ href: '/library', label: 'Library' }
	];
	const about = [
		{ href: '/about', label: 'About' },
		{ href: '/legal', label: 'Sources & Credits' },
		{ href: '/privacy', label: 'Privacy' },
		{ href: '/terms', label: 'Terms' }
	];
	const year = new Date().getFullYear();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
{#snippet list(items: typeof links, look: string)}
	<ul class="-mx-2 flex flex-wrap items-center">
		{#each items as l (l.href)}
			<li>
				<a
					href={l.href}
					class="inline-flex min-h-11 min-w-11 items-center justify-center px-2 no-underline transition-colors duration-(--duration-fast) hover:text-ink {look}"
				>
					{l.label}
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

<!-- Film leaves the camera's reels as three strips and is woven like cloth: a loom. The weave is the footer's top edge.
     The bottom right corner stays empty for the back-to-top button. -->
<footer class="relative isolate mt-18 overflow-x-clip">
	<div class="page-x">
		<div class="reel relative">
			<img
				src="/footer-film.svg"
				alt=""
				width="3400"
				height="190"
				loading="lazy"
				decoding="async"
				class="film absolute -z-10 max-w-none"
			/>
			<img
				src="/favicon.svg"
				alt=""
				width="112"
				height="120"
				loading="lazy"
				class="camera h-full w-auto"
			/>
		</div>
		<div class="grid gap-y-1 pt-5 pb-9 lg:grid-cols-[auto_1fr_auto] lg:gap-x-12 lg:pb-12">
			<a
				href="/"
				class="title-display inline-flex min-h-11 w-fit items-center text-2xl text-ink no-underline"
			>
				MovieLoom
			</a>
			<nav aria-label="Footer" class="contents">
				{@render list(links, 'text-base font-semibold text-ink-soft')}
				{@render list(about, 'text-sm text-ink-muted')}
			</nav>
			<p class="py-2 text-sm text-ink-muted lg:col-span-full lg:py-0">© {year} MovieLoom</p>
		</div>
	</div>
</footer>

<style>
	footer {
		background: linear-gradient(to bottom, transparent, rgb(19 19 22 / 0.72) 6rem);
	}
	/* Everything in the picture is measured from the camera, so strips and reels meet at any size. */
	.reel {
		--h: clamp(5.75rem, 4.6rem + 3vw, 7.5rem);
		height: var(--h);
	}
	.film {
		top: calc(var(--h) * -0.38);
		left: calc(var(--h) * 0.3);
		height: calc(var(--h) * 1.42);
		width: auto;
	}
	/* Lifts the camera off the film behind it. */
	.camera {
		filter: drop-shadow(0 6px 14px rgb(0 0 0 / 0.75));
	}
</style>
