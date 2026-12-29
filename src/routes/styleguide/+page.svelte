<script lang="ts">
	// Dev tool: every component with synthetic data only (see tests/no-hardcoded-catalog.test.ts).
	import type { FilmSummary, Shelf as ShelfData } from '#lib/types.ts';
	import Poster from '#lib/components/Poster.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import Shelf from '#lib/components/Shelf.svelte';
	import Button from '#lib/components/Button.svelte';
	import Dropdown from '#lib/components/Dropdown.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import Rating from '#lib/components/Rating.svelte';
	import WatchActions from '#lib/components/WatchActions.svelte';

	const decades = [2020, 2010].map((d) => ({
		value: `${d}s`,
		label: `${d}s`,
		sub: [
			{ value: `${d}s`, label: `All of the ${d}s` },
			...[2, 1, 0].map((n) => ({ value: String(d + n), label: String(d + n) }))
		]
	}));
	let when = $state('');
	let order = $state('new');

	// A data-URI poster so the guide needs no network. Real posters come from the Blob store.
	const svgPoster = (hue: number) =>
		`data:image/svg+xml;utf8,${encodeURIComponent(
			`<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 35% 30%)"/><stop offset="1" stop-color="hsl(${hue + 40} 40% 12%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`
		)}`;
	const svgBackdrop = (hue: number) =>
		`data:image/svg+xml;utf8,${encodeURIComponent(
			`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 35% 30%)"/><stop offset="1" stop-color="hsl(${hue + 40} 40% 10%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`
		)}`;
	const film = (n: number, over: Partial<FilmSummary> = {}): FilmSummary => ({
		id: `sample-${n}`,
		kind: 'film',
		title: `Sample Film ${n}`,
		titleOriginal: n % 2 ? `Sample Film ${n} (original)` : null,
		year: 1990 + n,
		genres: ['Drama'],
		tier: 'A',
		mature: false,
		posterUrl: svgPoster(n * 37),
		backdropUrl: svgBackdrop(n * 37),
		...over
	});
	const films = Array.from({ length: 10 }, (_, i) =>
		film(i + 1, {
			mature: i === 3,
			posterUrl: i === 5 ? null : svgPoster((i + 1) * 37),
			backdropUrl: i === 5 ? null : svgBackdrop((i + 1) * 37)
		})
	);
	const shelf: ShelfData = {
		id: 'sample',
		title: 'Sample Shelf',
		reason: 'Because these are synthetic films that exist only for the style guide.',
		films
	};

	let watchlist = $state(false);
	let watched = $state(true);
	let favorite = $state(false);
	let rating = $state<number | null>(7);

	const swatches = [
		'canvas',
		'surface',
		'raised',
		'line',
		'line-strong',
		'ink',
		'ink-soft',
		'ink-muted',
		'accent',
		'accent-deep',
		'accent-strong',
		'gold',
		'danger',
		'ok'
	];
	const scale = [
		['text-display', 'Hero title, up to 3.25rem', 'text-display'],
		['text-2xl', 'Page title, 1.5 to 1.75rem', 'text-2xl'],
		['text-xl', 'Section and shelf title, 1.125rem', 'text-xl'],
		['text-base', 'Body, 15px. A fine line reads well at about sixty characters.', 'text-base'],
		['text-sm', 'Controls and secondary text, 13px', 'text-sm font-bold'],
		['text-xs', 'Meta lines and captions, 12px', 'text-xs text-ink-muted']
	];
</script>

<svelte:head>
	<title>Style guide | MovieLoom</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="page-x grid gap-10 py-8">
	<header>
		<h1 class="text-2xl">Style guide</h1>
		<p class="mt-1 max-w-prose text-sm text-ink-muted">
			Every shared component, rendered with synthetic data. Rules and reasons live in DESIGN.md.
		</p>
	</header>

	<section aria-labelledby="sg-colour" class="grid gap-3">
		<h2 id="sg-colour" class="text-xl">Colour</h2>
		<ul class="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-7">
			{#each swatches as s (s)}
				<li class="grid gap-1 text-xs">
					<span class="h-12 rounded-md ring-1 ring-ink/20" style:background="var(--color-{s})"
					></span>
					<code>{s}</code>
				</li>
			{/each}
		</ul>
		<p class="max-w-prose text-xs text-ink-muted">
			Red is the only accent: primary buttons use accent-deep, red text uses accent-strong, gold is
			for ratings only. Radius by role: sm (badges), md (controls, cards, artwork), lg (panels).
		</p>
	</section>

	<section aria-labelledby="sg-type" class="grid gap-2">
		<h2 id="sg-type" class="text-xl">Type: Manrope, weights 400 / 500 / 700 / 800</h2>
		{#each scale as [token, sample, cls] (token)}
			<p class="flex flex-wrap items-baseline gap-x-4">
				<code class="w-24 shrink-0 text-xs text-ink-muted">{token}</code>
				<span class={cls}>{sample}</span>
			</p>
		{/each}
	</section>

	<section aria-labelledby="sg-buttons" class="grid gap-3">
		<h2 id="sg-buttons" class="text-xl">Buttons</h2>
		<p class="max-w-prose text-xs text-ink-muted">
			One primary per view. 44px minimum height. Icon-only buttons need a label.
		</p>
		<div class="flex flex-wrap items-center gap-2">
			<Button variant="primary">Primary</Button>
			<Button>Secondary</Button>
			<Button variant="ghost">Ghost</Button>
			<Button variant="primary" size="lg">Large primary</Button>
			<Button variant="primary" disabled>Disabled</Button>
			<Button href="/styleguide">As link</Button>
			<IconButton icon="search" label="Search" />
			<IconButton icon="heart" label="Favorite" filled />
			<IconButton icon="close" label="Close" />
		</div>
	</section>

	<section aria-labelledby="sg-dropdown" class="grid gap-3">
		<h2 id="sg-dropdown" class="text-xl">Dropdown</h2>
		<p class="max-w-prose text-xs text-ink-muted">
			A floating panel from 640px up, a sheet from the bottom below that. A group opens beside the
			list, or under its row in the sheet.
		</p>
		<div class="flex flex-wrap items-center gap-2">
			<Dropdown
				label="Year"
				all=""
				value={when}
				options={[{ value: '', label: 'Any year' }, ...decades]}
				onselect={(v: string) => (when = v)}
			/>
			<Dropdown
				label="Sort"
				value={order}
				options={[
					{ value: 'new', label: 'Newest' },
					{ value: 'old', label: 'Oldest' }
				]}
				onselect={(v: string) => (order = v)}
			/>
		</div>
	</section>

	<section aria-labelledby="sg-rating" class="grid gap-3">
		<h2 id="sg-rating" class="text-xl">Rating and actions</h2>
		<Rating value={rating} onchange={(v: number | null) => (rating = v)} />
		<Rating value={null} onchange={() => {}} />
		<WatchActions
			{watchlist}
			{watched}
			{favorite}
			onwatchlist={(v: boolean) => (watchlist = v)}
			onwatched={(v: boolean) => (watched = v)}
			onfavorite={(v: boolean) => (favorite = v)}
		/>
	</section>

	<section aria-labelledby="sg-posters" class="grid gap-3">
		<h2 id="sg-posters" class="text-xl">Poster, landscape card, poster card</h2>
		<p class="max-w-prose text-xs text-ink-muted">
			Poster is 2:3 (kind poster) or 16:9 (kind backdrop). A missing image becomes the title on a
			dark panel. FilmCard variant landscape uses the backdrop, poster uses the poster.
		</p>
		<div class="grid max-w-4xl grid-cols-2 gap-4 sm:grid-cols-4">
			<Poster film={films[0]} priority />
			<Poster film={films[5]} />
			<FilmCard film={films[3]} />
			<FilmCard film={films[1]} variant="landscape" />
			<FilmCard film={films[5]} variant="landscape" actions />
		</div>
	</section>

	<section aria-labelledby="sg-states" class="grid gap-3">
		<h2 id="sg-states" class="text-xl">States</h2>
		<div class="grid max-w-3xl grid-cols-3 gap-3" aria-busy="true">
			<Skeleton shape="poster" />
			<Skeleton shape="landscape" />
			<div class="grid content-start gap-2"><Skeleton shape="line" /><Skeleton shape="line" /></div>
		</div>
		<EmptyState title="Nothing on this shelf yet" description="Add a film to see it here.">
			{#snippet actions()}<Button variant="primary" href="/styleguide">
					Browse films
				</Button>{/snippet}
		</EmptyState>
		<ErrorState title="We could not load this" description="Try again in a moment.">
			{#snippet actions()}<Button>Try again</Button>{/snippet}
		</ErrorState>
	</section>
</div>

<Shelf {shelf} />
<Shelf shelf={{ ...shelf, id: 'sample-posters', title: 'Poster row' }} variant="poster" />
