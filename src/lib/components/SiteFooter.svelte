<script lang="ts">
	import { siteLinks } from '../site-links';
	import Wordmark from './Wordmark.svelte';

	const year = new Date().getFullYear();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<!-- With the bottom bar on screen, its More menu holds these links instead. -->
<footer class="mt-10 pb-5 text-center max-lg:hidden">
	<!-- A drive-in at dusk: the brand stands on the horizon between the pines and the screen. -->
	<div class="scene relative mx-auto h-24 max-w-5xl overflow-hidden">
		<svg
			viewBox="0 0 1000 96"
			preserveAspectRatio="xMidYMax slice"
			class="absolute inset-0 size-full"
			aria-hidden="true"
		>
			<defs>
				<linearGradient id="footer-ground" x1="0" y1="0" x2="0" y2="1">
					<stop stop-color="#2a2a31" />
					<stop offset="1" stop-color="#2a2a31" stop-opacity="0" />
				</linearGradient>
				<linearGradient id="footer-rim" x1="0" x2="1" y1="0" y2="0">
					<stop stop-color="#767676" />
					<stop offset=".3" stop-color="#aeaeb6" />
					<stop offset=".5" stop-color="#e50914" />
					<stop offset=".7" stop-color="#aeaeb6" />
					<stop offset="1" stop-color="#767676" />
				</linearGradient>
				<linearGradient id="footer-screen" x1="0" y1="0" x2="1" y2="1">
					<stop stop-color="#aeaeb6" />
					<stop offset="1" stop-color="#5a5a64" />
				</linearGradient>
			</defs>
			<!-- far range -->
			<path
				fill="#1f2028"
				d="M0 78 70 56l34 9 62-31 40 22 30-12 58 24 52-10 60 16h188l52-14 44 8 66-30 38 20 28-9 62 27 44-14 72 18v2H0Z"
			/>
			<!-- pines -->
			<path
				fill="#34353f"
				d="M368 78h-4v-5h-9l6-9h-4l6-9h-3l6-11 6 11h-3l6 9h-4l6 9h-9ZM344 79h-3v-4h-7l5-7h-3l5-7h-2l4-8 4 8h-2l5 7h-3l5 7h-8ZM312 78h-4v-5h-8l6-9h-4l5-8h-2l5-10 5 10h-2l5 8h-4l6 9h-8ZM262 80h-3v-4h-6l4-7h-3l5-9 5 9h-3l4 7h-6ZM196 80h-3v-4h-7l5-8h-3l6-10 6 10h-3l5 8h-6Z"
			/>
			<!-- the screen, and the car that came to watch -->
			<g transform="translate(-18)">
				<path fill="#34353f" d="M644 68h3v11h-3zm31 0h3v11h-3zM633 37h56v33h-56z" />
				<path fill="url(#footer-screen)" d="M636 40h50v27h-50z" />
				<path fill="#34353f" d="M727 76c0-3 2-4 6-4l5-5h13l6 5c5 0 7 1 7 4v3h-37Z" />
				<circle cx="735" cy="79" r="3" fill="#17171b" />
				<circle cx="756" cy="79" r="3" fill="#17171b" />
				<path fill="#ff4d55" d="M762 74h2v2h-2z" />
			</g>
			<!-- near ground -->
			<path
				fill="url(#footer-ground)"
				d="M0 81c90-6 150 1 240-1s160-5 260-4 170 4 260 4 160-5 240 1v15H0Z"
			/>
			<path
				fill="none"
				stroke="url(#footer-rim)"
				stroke-width="1.25"
				d="M0 81c90-6 150 1 240-1s160-5 260-4 170 4 260 4 160-5 240 1"
			/>
		</svg>
		<p class="absolute inset-x-0 bottom-5 flex items-end justify-center gap-2.5">
			<img src="/favicon.svg" alt="" width="42" height="45" loading="lazy" class="h-11 w-auto" />
			<Wordmark class="mb-0.5 h-6 text-ink" />
		</p>
	</div>
	<nav aria-label="Footer">
		<ul class="flex flex-wrap justify-center gap-x-1">
			{#each siteLinks as l (l.href)}
				<li>
					<a
						href={l.href}
						class="link inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 text-sm text-ink-soft no-underline transition-colors duration-(--duration-base) hover:text-ink focus-visible:text-ink"
					>
						<span>{l.label}</span>
					</a>
				</li>
			{/each}
		</ul>
	</nav>
	<p class="text-xs text-ink-muted">© {year} MovieLoom</p>
</footer>

<style>
	/* The land runs out into the page's own light instead of ending. */
	.scene {
		mask-image: linear-gradient(to right, transparent, #000 16%, #000 84%, transparent);
	}
	/* A red line draws itself out from the middle of the word. */
	.link span {
		padding-block: 0.25rem;
		background: linear-gradient(var(--color-accent), var(--color-accent)) no-repeat 50% 100% / 0 2px;
		transition: background-size var(--duration-base) var(--ease-projector);
	}
	.link:is(:hover, :focus-visible) span {
		background-size: 100% 2px;
	}
</style>
