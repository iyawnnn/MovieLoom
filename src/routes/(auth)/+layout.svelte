<script lang="ts">
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	const links = [
		{ href: '/privacy', label: 'Privacy' },
		{ href: '/terms', label: 'Terms' },
		{ href: '/legal', label: 'Sources & Credits' }
	];
</script>

<svelte:head>
	<meta name="robots" content="noindex" />
	<meta name="referrer" content="same-origin" />
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<div class="frame">
	<!-- The picture is original: film on a loom, every frame a small scene. A background, so phones never download it. -->
	<div class="art" aria-hidden="true"></div>
	<div class="side">
		<header>
			<a href="/" aria-label="MovieLoom, home" class="inline-flex min-w-11 items-center">
				<img src="/favicon.svg" alt="" width="52" height="56" class="logo" />
			</a>
		</header>
		<main id="main" tabindex="-1" class="outline-none">
			{@render children()}
		</main>
		<footer>
			<ul class="flex flex-wrap justify-center">
				{#each links as l (l.href)}
					<li>
						<a
							href={l.href}
							class="inline-flex min-h-(--tap) min-w-11 items-center px-2 text-sm text-ink-muted no-underline transition-colors duration-(--duration-fast) hover:text-ink"
						>
							{l.label}
						</a>
					</li>
				{/each}
			</ul>
		</footer>
	</div>
</div>

<style>
	/* The space the site keeps for a scrollbar would show as a dark seam beside the picture. */
	:global(html:has(.frame)) {
		scrollbar-gutter: auto;
	}
	/* One set of sizes for every page here. On desktop they follow the window's height, so registration fits a laptop. */
	.frame {
		--logo: 3rem;
		--title: 1.875rem;
		--control: 3rem;
		--tap: 2.75rem;
		--gap-block: 1.25rem;
		--gap-field: 1rem;
		min-height: 100dvh;
	}
	.logo {
		width: auto;
		height: var(--logo);
	}
	.frame :global(h1) {
		font-size: var(--title);
	}
	/* The rule between the form and Google, on every page here. */
	.frame :global(.or) {
		display: flex;
		align-items: center;
		gap: 1rem;
		color: var(--color-ink-muted);
		font-size: var(--text-sm);
	}
	.frame :global(.or)::before,
	.frame :global(.or)::after {
		content: '';
		flex: 1;
		height: 1px;
		background: rgb(255 255 255 / 0.14);
	}
	.side {
		display: grid;
		grid-template-rows: auto 1fr auto;
		gap: var(--gap-block);
		width: min(100%, 27rem);
		min-height: 100dvh;
		margin-inline: auto;
		padding: 1rem 1.25rem max(0.5rem, env(safe-area-inset-bottom));
	}
	@media (min-width: 64rem) {
		.frame {
			--logo: clamp(2.25rem, 6vh, 3.25rem);
			--title: clamp(1.5rem, 4vh, 2.25rem);
			--control: clamp(2.375rem, 6.2vh, 3rem);
			--tap: clamp(1.875rem, 4.6vh, 2.75rem);
			--gap-block: clamp(0.625rem, 2.2vh, 1.375rem);
			--gap-field: clamp(0.5rem, 1.5vh, 1rem);
			display: grid;
			grid-template-columns: minmax(0, 1.2fr) minmax(30rem, 1fr);
		}
		/* Stays put while a long form scrolls, and dissolves into the page instead of ending at a line. */
		.art {
			position: sticky;
			top: 0;
			height: 100dvh;
			background: url('/loom.svg') 40% 40% / cover no-repeat;
			mask-image: linear-gradient(to right, #000 62%, transparent);
		}
		.side {
			width: min(100% - 4rem, 25rem);
			padding: clamp(0.75rem, 3vh, 2rem) 0 clamp(0.25rem, 1.5vh, 1rem);
		}
		main {
			align-self: center;
		}
	}
</style>
