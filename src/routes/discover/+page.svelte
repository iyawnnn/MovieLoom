<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import Ambient from '#lib/components/Ambient.svelte';
	import FeatureCard from '#lib/components/FeatureCard.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Dropdown from '#lib/components/Dropdown.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import ScopeTabs from '#lib/components/ScopeTabs.svelte';
	import { loadStates } from '#lib/library-state.svelte.ts';
	import { countOf } from '#lib/media.ts';
	import { genreLabel } from '#lib/genres.ts';
	import { DEFAULT_SORT, LENGTHS, OLDEST_DECADE, RATINGS, sortsFor } from './params.ts';
	import type { MediaScope, Option } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const p = $derived(data.params);
	const pages = $derived(Math.max(1, Math.ceil(data.total / data.pageSize)));
	const category = $derived(data.category);
	/** This page with some of its filters changed (empty removes one), back at page 1. */
	function at(change: Record<string, string | null>) {
		const q = new SvelteURLSearchParams(page.url.search);
		q.delete('page');
		for (const [k, v] of Object.entries(change)) {
			if (v) q.set(k, v);
			else q.delete(k);
		}
		const s = q.toString();
		return '/discover' + (s ? `?${s}` : '');
	}
	/** Reset stays inside the open category, kind and order. */
	const NONE = {
		genre: null,
		year: null,
		decade: null,
		rating: null,
		language: null,
		length: null,
		country: null,
		watched: null
	};
	const base = $derived(at(NONE));
	/** The options, with the one in use added when it came from an older link and is not offered. */
	const choices = (any: string, list: Option[], now?: string): Option[] => [
		{ value: '', label: any },
		...(now && !list.some((o) => [o, ...(o.sub ?? [])].some((s) => s.value === now))
			? [{ value: now, label: genreLabel(now) }]
			: []),
		...list
	];
	const lengths = $derived(LENGTHS[p.scope]);
	/** Decades with their years, from the years that have titles; the oldest are one choice. */
	const years = $derived.by(() => {
		const of = data.facets.years;
		const decades = [...new Set(of.map((y) => Math.floor(y / 10) * 10))];
		const list: Option[] = decades
			.filter((d) => d >= OLDEST_DECADE)
			.map((d) => ({
				value: `${d}s`,
				label: `${d}s`,
				sub: [
					{ value: `${d}s`, label: `All of the ${d}s` },
					...of
						.filter((y) => y >= d && y < d + 10)
						.map((y) => ({ value: String(y), label: String(y) }))
				]
			}));
		if (of.some((y) => y < OLDEST_DECADE))
			list.push({ value: `before-${OLDEST_DECADE}`, label: `Before ${OLDEST_DECADE}` });
		return list;
	});
	const yearNow = $derived(
		p.before ? `before-${p.before}` : p.decade ? `${p.decade}s` : String(p.year ?? '')
	);
	const withWatched = $derived(data.canHide && !!p.watched);
	/** The filters in use, each with the address that drops it. */
	const chips = $derived(
		(
			[
				['genre', p.genre && genreLabel(p.genre)],
				['year', p.before ? `Before ${p.before}` : yearNow],
				['rating', p.rating && `Rated ${p.rating}+`],
				[
					'language',
					p.language &&
						(data.facets.languages.find((l) => l.value === p.language)?.label ?? p.language)
				],
				['length', lengths.find(([k]) => k === p.length)?.[1]],
				['country', p.country],
				['watched', withWatched && 'Including watched']
			] as const
		).flatMap(([key, label]) =>
			label
				? [{ label, href: at(key === 'year' ? { year: null, decade: null } : { [key]: null }) }]
				: []
		)
	);
	const active = $derived(chips.length > 0);
	// A list with watched titles in it says which they are.
	$effect(() => {
		if (withWatched) void loadStates().catch(() => undefined);
	});
	let sheet = $state<HTMLDialogElement>();
	const busy = $derived(navigating.to?.url.pathname === '/discover');

	// "Pick one for me": the last picks of this tab are sent along, so none comes up twice in a row.
	const PICKED = 'movieloom:picked';
	let picking = $state(false);
	let note = $state('');
	async function pick() {
		picking = true;
		note = '';
		try {
			let recent: string[] = [];
			try {
				recent = JSON.parse(sessionStorage.getItem(PICKED) ?? '[]') as string[];
			} catch {
				// Storage is off: a repeat is possible, a pick still works.
			}
			const q = new SvelteURLSearchParams(page.url.search);
			q.set('not', recent.join(','));
			const res = await fetch(`/api/pick?${q}`);
			if (!res.ok) throw new Error();
			const got = (await res.json()) as { id: string | null; href: string | null };
			if (!got.id || !got.href) {
				note = `Nothing to pick here: every match is unreleased${data.canHide && !withWatched ? ' or already watched' : ''}. Try fewer filters.`;
				return;
			}
			try {
				const next = [...recent.filter((id) => id !== got.id), got.id].slice(-20);
				sessionStorage.setItem(PICKED, JSON.stringify(next));
			} catch {
				// As above.
			}
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path is configured
			await goto(got.href);
		} catch {
			note = 'Could not pick a title. Try again in a moment.';
		} finally {
			picking = false;
		}
	}
	// A note answers one press; another view makes it stale.
	afterNavigate(() => (note = ''));
	function href(p: number) {
		const q = new SvelteURLSearchParams(page.url.search);
		if (p <= 1) q.delete('page');
		else q.set('page', String(p));
		const s = q.toString();
		return '/discover' + (s ? `?${s}` : '');
	}
	// A category sets its own dates, so "Upcoming" inside one would mostly be an empty page.
	const sorts = $derived(sortsFor(p.scope).filter(([k]) => !category || k !== 'upcoming'));
	const what = $derived(countOf(2, p.scope).slice(2));
</script>

<SeoHead
	title={category
		? category.title
		: p.genre
			? `${genreLabel(p.genre)} ${what}`
			: `Discover ${what}`}
	description="Discover movies and TV shows by genre, year, rating, language and length."
	url={page.url.origin + '/discover'}
/>

<Ambient src={data.films[0]?.backdropUrl ?? data.films[0]?.posterUrl} />

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<div class="page-x py-6 md:py-8">
	{#if category}
		<a
			href="/discover"
			class="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-soft no-underline hover:text-ink"
		>
			<Icon name="chevron-left" size={14} /> Discover
		</a>
	{/if}
	<!-- A category names itself; the plain page is its toolbar and titles. -->
	<h1 class={category ? 'mb-5 text-3xl' : 'sr-only'}>{category?.title ?? `Discover ${what}`}</h1>
	<p class="sr-only" role="status">{countOf(data.total, p.scope)}</p>

	<!-- One row from md up, with the filters behind a button until xl has room for them. On a phone two full rows: what is listed and its filters, then the pick and the order. -->
	<div class="flex flex-wrap items-center gap-2">
		{#if !category?.fixed}
			<div
				class="max-md:grow [&_a]:grow [&_a]:justify-center max-[23rem]:[&_a]:px-2.5 [&>nav]:w-full"
			>
				<ScopeTabs
					scope={p.scope}
					all={false}
					label="Movies or TV shows"
					href={(s: MediaScope) =>
						at({
							type: s === 'show' ? 'tv' : null,
							length: null,
							sort: p.sort === 'seasons' ? null : (p.sort ?? null)
						})}
					stay
				/>
			</div>
		{/if}
		<Button
			aria-haspopup="dialog"
			onclick={() => sheet?.showModal()}
			class="px-4! ring-1 ring-ink/12 ring-inset max-[23rem]:px-3! xl:hidden {category?.fixed
				? 'max-md:grow'
				: ''}"
		>
			<Icon name="sliders" size={16} />
			Filters
			{#if active}
				<span
					class="grid size-5 place-items-center rounded-full bg-ink text-xs font-bold text-canvas"
				>
					{chips.length}<span class="sr-only">&nbsp;in use</span>
				</span>
			{/if}
		</Button>
		<div class="hidden xl:contents">{@render filters('label')}</div>
		<div class="flex min-w-0 items-center gap-2 max-md:w-full md:ml-auto">
			<Button
				onclick={pick}
				disabled={picking || data.total === 0}
				class="shrink-0 px-4! whitespace-nowrap ring-1 ring-ink/12 ring-inset max-md:grow"
			>
				<Icon name="shuffle" size={16} />
				Pick one for me
			</Button>
			<Dropdown
				label="Sort"
				value={p.sort ?? (category ? '' : DEFAULT_SORT)}
				options={[
					...(category ? [{ value: '', label: 'Best match' }] : []),
					...sorts.map(([value, label]) => ({ value, label }))
				]}
				href={(v: string) => at({ sort: v })}
			/>
		</div>
	</div>
	{#if active}
		<!-- One line on a phone: the filters swipe, Reset stays in view. -->
		<div class="mt-2 flex items-center gap-2">
			<div class="min-w-0 overflow-hidden">
				<ul class="chip-row max-sm:py-0" aria-label="Filters in use">
					{#each chips as c (c.label)}
						<li class="min-w-0">
							<a
								href={c.href}
								data-sveltekit-reset="false"
								aria-label="Remove filter: {c.label}"
								class="group inline-flex min-h-11 max-w-full items-center no-underline"
							>
								<span
									class="inline-flex h-8 min-w-0 items-center gap-1.5 rounded-full bg-ink/14 pr-2.5 pl-3 text-sm font-semibold transition-colors duration-(--duration-fast) group-hover:bg-ink/24"
								>
									<span class="truncate">{c.label}</span>
									<span class="shrink-0 text-ink-muted"><Icon name="close" size={13} /></span>
								</span>
							</a>
						</li>
					{/each}
				</ul>
			</div>
			<a
				href={base}
				data-sveltekit-reset="false"
				class="inline-flex min-h-11 shrink-0 items-center px-1 text-sm font-semibold text-ink-soft underline decoration-ink/40 hover:text-ink hover:decoration-ink"
			>
				Reset filters
			</a>
		</div>
	{/if}
	<p role="status" class="text-sm text-ink-soft {note ? 'mt-3' : ''}">{note}</p>
</div>

<!-- Below xl the filters live here. Each choice applies at once, behind the sheet. -->
<Sheet bind:dlg={sheet} title="Filters">
	<div class="-mx-3 grid gap-1">{@render filters('row')}</div>
	{#snippet footer()}
		{#if active}
			<Button
				href={base}
				variant="ghost"
				class="shrink-0 px-3! whitespace-nowrap"
				data-sveltekit-reset="false"
				data-sveltekit-keepfocus
			>
				Reset filters
			</Button>
		{/if}
		<Button variant="primary" class="grow px-4! whitespace-nowrap" onclick={() => sheet?.close()}>
			{data.total ? `Show ${countOf(data.total, p.scope)}` : 'No matches'}
		</Button>
	{/snippet}
</Sheet>

{#snippet filters(look: 'label' | 'row')}
	<Dropdown
		{look}
		label="Genre"
		all=""
		value={p.genre ?? ''}
		options={choices(
			'All genres',
			data.facets.genres.map((g) => ({ value: g, label: g })),
			p.genre
		)}
		href={(v: string) => at({ genre: v })}
	/>
	<Dropdown
		{look}
		label="Year"
		all=""
		value={yearNow}
		options={choices('Any year', years, yearNow)}
		href={(v: string) => at({ year: v, decade: null })}
	/>
	{#if data.facets.rated}
		<Dropdown
			{look}
			label="Rating"
			all=""
			value={String(p.rating ?? '')}
			options={[
				{ value: '', label: 'Any rating' },
				...RATINGS.map((r) => ({ value: String(r), label: `${r}+ on TMDB` }))
			]}
			href={(v: string) => at({ rating: v })}
		/>
	{/if}
	<Dropdown
		{look}
		label="Language"
		all=""
		value={p.language ?? ''}
		options={choices('Any language', data.facets.languages, p.language)}
		href={(v: string) => at({ language: v })}
	/>
	<Dropdown
		{look}
		label={p.scope === 'show' ? 'Seasons' : 'Length'}
		all=""
		value={p.length ?? ''}
		options={[
			{ value: '', label: 'Any length' },
			...lengths.map(([value, label]) => ({ value, label }))
		]}
		href={(v: string) => at({ length: v })}
	/>
	{#if data.canHide}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
		<a
			href={at({ watched: withWatched ? null : '1' })}
			role="switch"
			aria-checked={withWatched}
			data-on={withWatched || undefined}
			data-sveltekit-reset="false"
			class={look === 'row'
				? 'flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-sm font-semibold no-underline hover:bg-ink/8'
				: 'toggle min-h-11 gap-2 px-4 text-sm font-semibold whitespace-nowrap no-underline'}
		>
			{#if look === 'row'}
				Include watched
				<span class="ml-auto {withWatched ? 'text-ink' : 'font-medium text-ink-muted'}">
					{withWatched ? 'On' : 'Off'}
				</span>
			{:else}
				<Icon name="eye" size={16} /> Include watched
			{/if}
		</a>
	{/if}
{/snippet}

<div class="page-x pb-12">
	{#if data.failed}
		<ErrorState
			title="The catalog could not be loaded"
			description="Something went wrong on our side. Try again in a moment."
		/>
	{:else if data.films.length === 0}
		<EmptyState
			title={data.total > 0
				? 'That page is empty'
				: active
					? `No ${what} match these filters`
					: category
						? 'Nothing left to show here'
						: `No ${what} yet`}
			description={data.total > 0
				? 'There is nothing more on this page.'
				: active
					? 'Remove a filter to see more.'
					: data.canHide
						? 'You may have watched everything here.'
						: 'The catalog is still being built. Check back soon.'}
		>
			{#snippet actions()}{#if active || data.total > 0}<Button
						href={data.total > 0 ? href(1) : base}
						variant="primary"
					>
						{data.total > 0 ? 'Back to page 1' : 'Reset filters'}
					</Button>{/if}{/snippet}
		</EmptyState>
	{:else}
		<ul
			aria-busy={busy}
			class="grid grid-cols-2 gap-x-3.5 gap-y-6 transition-opacity delay-150 duration-(--duration-base) aria-busy:opacity-50 sm:grid-cols-3 lg:grid-cols-4"
		>
			{#each data.films as film, i (film.id)}
				{#if i === 0}
					<li class="col-span-2 sm:col-span-3 lg:col-span-2 lg:row-span-2">
						<FeatureCard {film} overview={data.lead?.overview} hasTrailer={data.lead?.hasTrailer} />
					</li>
				{:else}
					<li class="min-w-0">
						<FilmCard
							{film}
							mark={withWatched}
							variant="landscape"
							priority={i < 5}
							defer={i >= 9}
							sizes="(min-width: 1024px) 23vw, (min-width: 640px) 31vw, 46vw"
						/>
					</li>
				{/if}
			{/each}
		</ul>
		<Pagination page={p.page} {pages} {href} />
	{/if}
</div>
