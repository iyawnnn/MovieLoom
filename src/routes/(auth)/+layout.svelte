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
			<a href="/" aria-label="MovieLoom, home" class="inline-flex min-h-11 min-w-11 items-center">
				<img src="/favicon.svg" alt="" width="52" height="56" class="h-12 w-auto lg:h-14" />
			</a>
		</header>
		<main id="main" tabindex="-1" class="outline-none">
			{@render children()}
		</main>
		<footer>
			<ul class="-mx-2 flex flex-wrap">
				{#each links as l (l.href)}
					<li>
						<a
							href={l.href}
							class="inline-flex min-h-11 min-w-11 items-center px-2 text-sm text-ink-muted no-underline transition-colors duration-(--duration-fast) hover:text-ink"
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
	.frame {
		min-height: 100dvh;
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
		gap: 1.5rem;
		width: min(100%, 27rem);
		min-height: 100dvh;
		margin-inline: auto;
		padding: 1rem 1.25rem max(0.5rem, env(safe-area-inset-bottom));
	}
	@media (min-width: 64rem) {
		.frame {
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
			padding: 2.25rem 0 1.25rem;
		}
		main {
			align-self: center;
		}
	}
</style>
