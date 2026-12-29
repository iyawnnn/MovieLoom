<script lang="ts">
	import type { FilmSummary } from '../types';
	import { stateOf, viewer } from '../library-state.svelte';
	import Icon from '../ui/Icon.svelte';
	import Poster from './Poster.svelte';
	import QuickActions from './QuickActions.svelte';
	import WatchedMark from './WatchedMark.svelte';
	import { genreLabel } from '../genres';
	import { runLabel, titleHref } from '../media';

	let {
		film,
		href = titleHref(film),
		variant = 'poster',
		priority = false,
		defer = false,
		caption = true,
		wrap = false,
		actions,
		mark = false,
		sizes
	}: {
		film: FilmSummary;
		href?: string;
		/** landscape: a 16:9 still. poster: the 2:3 poster. */
		variant?: 'landscape' | 'poster';
		priority?: boolean;
		defer?: boolean;
		/** Off in ranked rows, where the poster and the number are the card (the name stays for assistive tech). */
		caption?: boolean;
		/** Two lines for the title, where films share a long beginning (a franchise). */
		wrap?: boolean;
		/** Quick actions: for signed-in viewers unless said. Off where the card already has its own buttons. */
		actions?: boolean;
		/** Show which titles the viewer has watched, in a list that includes them. */
		mark?: boolean;
		sizes?: string;
	} = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- film routes are dynamic -->
<div class="quick-host relative min-w-0">
	<a {href} class="group block min-w-0 rounded-md no-underline">
		<span
			class="relative block rounded-md transition-transform duration-(--duration-base) ease-projector motion-safe:group-hover:scale-[1.025]"
		>
			<Poster
				{film}
				kind={variant === 'landscape' ? 'backdrop' : 'poster'}
				decorative
				{priority}
				{defer}
				{sizes}
				class="shadow-lift"
			/>
			<!-- A light edge keeps dark artwork off the dark page, and answers the pointer. -->
			<span
				class="pointer-events-none absolute inset-0 rounded-md ring-1 ring-ink/8 transition-shadow duration-(--duration-base) ring-inset group-hover:ring-ink/35"
			></span>
		</span>
		<span class={caption ? 'mt-2.5 grid gap-0.5 px-0.5' : 'sr-only'}>
			<span
				class="{wrap ? 'line-clamp-2' : 'truncate'} text-sm leading-snug font-semibold text-ink"
			>
				{film.title}
			</span>
			<span class="flex min-w-0 items-center gap-x-2.5 text-sm text-ink-muted">
				{#if film.rating}
					<span class="inline-flex shrink-0 items-center gap-1 font-semibold text-ink-soft">
						<span class="text-gold"><Icon name="star" size={12} filled /></span>
						<span class="sr-only">Rated</span>
						{film.rating.score.toFixed(1)}
						<span class="sr-only">out of 10 on {film.rating.source}.</span>
					</span>
				{/if}
				<span class="shrink-0">{film.year ?? 'Year unknown'}</span>
				<!-- In a list of both kinds this is what tells a show from a film. -->
				{#if film.kind === 'show'}
					<span class="truncate">{runLabel(film) ?? 'TV show'}</span>
				{:else if film.genres[0]}<span class="truncate">{genreLabel(film.genres[0])}</span>{/if}
			</span>
		</span>
	</a>
	{#if mark && stateOf(film.id).watched}<WatchedMark />{/if}
	{#if actions ?? viewer.signedIn}
		<!-- The size of the picture, so the buttons keep to its corner whatever the caption below it holds. -->
		<div
			class="pointer-events-none absolute inset-x-0 top-0 {variant === 'landscape'
				? 'aspect-video'
				: 'aspect-[2/3]'}"
		>
			<QuickActions {film} />
		</div>
	{/if}
</div>
