<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { centerCurrent } from '#lib/center-current.ts';
	import { postLibrary } from '#lib/library-client.ts';
	import { forgetStates } from '#lib/library-state.svelte.ts';
	import Ambient from '#lib/components/Ambient.svelte';
	import Dropdown from '#lib/components/Dropdown.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Button from '#lib/components/Button.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import Rating from '#lib/components/Rating.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import type { IconName } from '#lib/ui/icons.ts';
	import { countOf, SCOPES, scopeOf, TYPE_PARAM } from '#lib/media.ts';
	import type { FilmSummary, MediaScope } from '#lib/types.ts';
	import { PAGE_SIZE } from '../discover/params.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type Row = FilmSummary & { myRating?: number | null };
	// `off` and `body`: how a film leaves the list, as a button on its poster. Ratings have their own control.
	const tabs: {
		id: 'watchlist' | 'watching' | 'watched' | 'favorites' | 'rated';
		label: string;
		empty: string;
		icon: IconName;
		off?: string;
		body?: Record<string, unknown>;
	}[] = [
		{
			id: 'watchlist',
			label: 'Watchlist',
			empty: 'Nothing on your watchlist yet.',
			icon: 'bookmark',
			off: 'Remove from watchlist',
			body: { action: 'watchlist', on: false }
		},
		{
			id: 'watching',
			label: 'Watching',
			empty: 'You are not in the middle of any show.',
			icon: 'eye',
			off: 'Stop watching',
			body: { action: 'watching', on: false }
		},
		{
			id: 'watched',
			label: 'Watched',
			empty: 'You have not marked anything as watched.',
			icon: 'check',
			off: 'Unmark watched',
			body: { action: 'unwatch' }
		},
		{
			id: 'favorites',
			label: 'Favorites',
			empty: 'No favorites yet.',
			icon: 'heart',
			off: 'Remove from favorites',
			body: { action: 'favorite', on: false }
		},
		{ id: 'rated', label: 'Rated', empty: 'You have not rated anything.', icon: 'star' }
	];
	type TabId = (typeof tabs)[number]['id'];

	// Section, order and page are in the address: the account page links to one, and Back finds them again.
	const query = $derived(page.url.searchParams);
	const tab = $derived<TabId>(tabs.find((t) => t.id === query.get('tab'))?.id ?? 'watchlist');
	const SORTS = ['recent', 'title', 'year'] as const;
	const sort = $derived(SORTS.find((s) => s === query.get('sort')) ?? 'recent');
	const scope = $derived(scopeOf(query.get('type')));
	const href = (p: number, t: TabId = tab, s: string = sort, m: MediaScope = scope) =>
		`/library?tab=${t}&sort=${s}${m === 'all' ? '' : `&type=${TYPE_PARAM[m]}`}${p > 1 ? `&page=${p}` : ''}`;
	// Another section, kind or order starts at its first page.
	const show = (t: TabId, s: string = sort, m: MediaScope = scope) =>
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path is configured
		void goto(href(1, t, s, m), { replace: true, reset: false });

	const of = (list: Row[]) => (scope === 'all' ? list : list.filter((r) => r.kind === scope));
	const rows = $derived<Record<TabId, Row[]>>({
		watchlist: of(data.library.watchlist),
		watching: of(data.library.watching),
		watched: of(data.library.watched),
		favorites: of(data.library.favorites),
		rated: of(data.library.rated)
	});
	// Rows arrive newest first, so "recent" keeps the server order.
	const sorted = $derived.by(() => {
		const list = [...rows[tab]];
		if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
		if (sort === 'year') list.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
		return list;
	});
	const pages = $derived(Math.max(1, Math.ceil(sorted.length / PAGE_SIZE)));
	// Removing the last film of the last page, or an old link, lands on the last page that has films.
	const current = $derived(
		Math.min(pages, Math.max(1, Math.trunc(Number(query.get('page'))) || 1))
	);
	const shown = $derived(sorted.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE));
	const active = $derived(tabs.find((t) => t.id === tab)!);

	let busy = $state<string | null>(null);
	let error = $state('');
	const rated = $state<Record<string, number>>({});
	// Server-side the userId comes from the session; the page only names the film.
	async function undo(body: Record<string, unknown>, id: string) {
		busy = id;
		error = '';
		try {
			await postLibrary(body);
			forgetStates();
			// A new rating makes the film the most recent one: keep it where it is, rather than on another page, until the next visit.
			if (typeof body.rating === 'number') rated[id] = body.rating;
			else await invalidateAll();
		} catch (e) {
			error = e instanceof Error ? e.message : 'That did not save. Try again.';
		} finally {
			busy = null;
		}
	}
</script>

<svelte:head>
	<title>Your library · MovieLoom</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<Ambient src={shown[0]?.backdropUrl ?? shown[0]?.posterUrl} />

<div class="page-x grid gap-6 pt-3 pb-6 sm:pt-6 md:py-8">
	<h1 class="sr-only">Your library</h1>
	<!-- On a phone: a swipeable tab bar, then the count and order. With room, one line. -->
	<div class="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-4">
		<div
			role="group"
			aria-label="Library sections"
			class="chip-row max-sm:-mx-3 max-sm:w-[calc(100%+1.5rem)] max-sm:gap-0 max-sm:border-b max-sm:border-ink/12 max-sm:p-0 sm:w-fit sm:gap-0.5 sm:rounded-[1.6rem] sm:bg-ink/8 sm:p-1"
			{@attach centerCurrent(tab)}
		>
			{#each tabs as t (t.id)}
				<button
					type="button"
					aria-pressed={tab === t.id}
					onclick={() => show(t.id)}
					class="min-h-11 text-sm font-semibold max-sm:px-3 max-sm:focus-visible:-outline-offset-3 sm:rounded-full sm:px-4 {tab ===
					t.id
						? 'max-sm:text-ink max-sm:shadow-[inset_0_-2px_0_var(--color-accent)] sm:bg-ink sm:text-canvas forced-colors:underline'
						: 'max-sm:text-ink-muted sm:text-ink-soft sm:hover:bg-ink/10'}"
				>
					{t.label} <span class="tabular-nums max-sm:hidden">({rows[t.id].length})</span>
				</button>
			{/each}
		</div>
		<div class="flex items-center justify-between gap-4 max-sm:w-full">
			<p class="text-sm text-ink-muted tabular-nums sm:hidden">
				{countOf(sorted.length, scope)}
			</p>
			<div class="flex items-center gap-2">
				<Dropdown
					label="Type"
					all="all"
					value={scope}
					options={SCOPES.map((s) => ({ value: s.scope, label: s.label }))}
					onselect={(m: MediaScope) => show(tab, sort, m)}
				/>
				<Dropdown
					label="Sort"
					value={sort}
					options={[
						{ value: 'recent', label: 'Recently added' },
						{ value: 'title', label: 'Title' },
						{ value: 'year', label: 'Year, newest first' }
					]}
					onselect={(s: string) => show(tab, s)}
				/>
			</div>
		</div>
	</div>

	{#if error}
		<p role="alert" class="text-sm text-danger">{error}</p>
	{/if}

	{#if shown.length}
		<div>
			<ul class="card-grid">
				{#each shown as r, i (r.id)}
					<li class="grid content-start gap-2">
						<div class="relative">
							<FilmCard
								film={r}
								variant="landscape"
								actions={false}
								priority={i < 5}
								defer={i >= 10}
							/>
							{#if active.off}
								<!-- Lit because the film is in this list; pressing it takes the film out. -->
								<button
									type="button"
									data-on
									title={active.off}
									disabled={busy === r.id}
									onclick={() => undo({ ...active.body, filmId: r.id }, r.id)}
									class="toggle absolute top-1.5 right-1.5 size-11"
								>
									<Icon name={active.icon} size={19} filled />
									<span class="sr-only">{active.off} for {r.title}</span>
								</button>
							{/if}
							{#if tab === 'rated' && r.myRating}
								<div class="absolute top-0 right-0">
									<Rating
										compact
										value={rated[r.id] ?? r.myRating}
										film={r.title}
										disabled={busy === r.id}
										onchange={(rating) => undo({ action: 'rating', filmId: r.id, rating }, r.id)}
									/>
								</div>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
			<Pagination page={current} {pages} {href} />
		</div>
	{:else}
		<EmptyState
			title={active.empty}
			description="Open any title and use its buttons to add it here."
		>
			{#snippet actions()}
				<Button variant="primary" href="/discover">Discover titles</Button>
			{/snippet}
		</EmptyState>
	{/if}
</div>
