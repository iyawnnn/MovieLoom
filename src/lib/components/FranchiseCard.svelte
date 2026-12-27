<script lang="ts">
	import type { FranchiseCard } from '#lib/server/franchise/queries.ts';
	import ArtBackdrop from './ArtBackdrop.svelte';
	import Poster from './Poster.svelte';

	// One collection. landscape: its picture with the name on it (universes, the home row). poster: its 2:3 poster with the
	// name under it (the collections grid). Progress shows only for a viewer who has started it.
	let {
		franchise: f,
		variant = 'landscape',
		level = 'h2',
		defer = false,
		sizes
	}: {
		franchise: FranchiseCard;
		variant?: 'landscape' | 'poster';
		/** Heading level of the name: h3 when the card sits under a section heading. */
		level?: 'h2' | 'h3';
		defer?: boolean;
		sizes?: string;
	} = $props();
	const started = $derived(f.progress && f.progress.watched > 0 ? f.progress : null);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; slugs are dynamic -->
{#snippet count()}
	{#if started}
		<span class="grid gap-1.5">
			<span>{started.watched} of {started.total} watched</span>
			<span class="block h-1 overflow-hidden rounded-full bg-ink/20" aria-hidden="true">
				<span
					class="block h-full rounded-full bg-accent"
					style:width="{Math.round((started.watched / started.total) * 100)}%"
				></span>
			</span>
		</span>
	{:else}
		{[
			f.films ? `${f.films} ${f.films === 1 ? 'film' : 'films'}` : '',
			f.shows ? `${f.shows} TV ${f.shows === 1 ? 'show' : 'shows'}` : ''
		]
			.filter(Boolean)
			.join(', ')}
	{/if}
{/snippet}

{#if variant === 'poster'}
	<a
		href={f.href ?? `/franchises/${f.slug}`}
		class="group grid min-w-0 content-start gap-2.5 rounded-md no-underline"
	>
		<!-- Two sheets behind the poster: more than one film in here. -->
		<span
			class="stack relative block transition-transform duration-(--duration-base) ease-projector motion-safe:group-hover:-translate-y-1"
		>
			<Poster
				film={{ title: f.name, year: null, posterUrl: f.posterUrl }}
				decorative
				{defer}
				{sizes}
				class="shadow-lift"
			/>
			<span
				class="pointer-events-none absolute inset-0 rounded-md ring-1 ring-ink/8 transition-shadow duration-(--duration-base) ring-inset group-hover:ring-ink/35"
			></span>
		</span>
		<span class="grid gap-0.5 px-0.5">
			<svelte:element
				this={level}
				class="line-clamp-2 text-sm leading-snug font-semibold tracking-normal"
			>
				{f.name}
			</svelte:element>
			<span class="text-sm text-ink-muted">{@render count()}</span>
		</span>
	</a>
{:else}
	<a
		href={f.href ?? `/franchises/${f.slug}`}
		class="group relative isolate flex aspect-video overflow-hidden rounded-md bg-surface no-underline shadow-lift"
	>
		<div
			class="absolute inset-0 -z-10 transition-transform duration-500 ease-projector motion-safe:group-hover:scale-[1.03]"
		>
			<ArtBackdrop src={f.backdropUrl} seed={f.slug} {sizes} />
		</div>
		<div class="scrim absolute inset-0 -z-10"></div>
		<span
			class="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-ink/8 transition-shadow duration-(--duration-base) ring-inset group-hover:ring-ink/35"
		></span>
		<div class="mt-auto grid w-full gap-1 p-4">
			<svelte:element this={level} class="text-lg leading-tight [overflow-wrap:anywhere]">
				{f.name}
			</svelte:element>
			<div class="text-sm text-ink-soft/85">{@render count()}</div>
		</div>
	</a>
{/if}

<style>
	.scrim {
		background: linear-gradient(to top, rgb(9 9 11 / 0.92) 4%, rgb(9 9 11 / 0.35) 50%, transparent);
	}
	.stack {
		margin-top: 0.75rem;
	}
	.stack::before,
	.stack::after {
		content: '';
		position: absolute;
		z-index: -1;
		height: 1.25rem;
		border-radius: var(--radius-md);
		box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12);
	}
	.stack::before {
		inset: -0.7rem 9% auto;
		background: #202025;
	}
	.stack::after {
		inset: -0.36rem 4.5% auto;
		background: #2b2b31;
	}
</style>
