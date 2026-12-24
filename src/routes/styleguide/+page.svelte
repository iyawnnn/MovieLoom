<script lang="ts">
	// Dev tool: every component with synthetic data only (see tests/no-hardcoded-catalog.test.ts).
	import type { FilmSummary, Shelf as ShelfData } from '#lib/types.ts';
	import Poster from '#lib/components/Poster.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import Shelf from '#lib/components/Shelf.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import Rating from '#lib/components/Rating.svelte';
	import WatchActions from '#lib/components/WatchActions.svelte';

	// A data-URI poster so the guide needs no network. Real posters come from the Blob store.
	const svgPoster = (hue: number) =>
		`data:image/svg+xml;utf8,${encodeURIComponent(
			`<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 35% 30%)"/><stop offset="1" stop-color="hsl(${hue + 40} 40% 12%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`
		)}`;
	const film = (n: number, over: Partial<FilmSummary> = {}): FilmSummary => ({
		id: `sample-${n}`,
		title: `Sample Film ${n}`,
		titleEn: n % 2 ? `Sample Film ${n} (English)` : null,
		year: 1990 + n,
		genres: ['Drama'],
		tier: 'A',
		mature: false,
		posterUrl: svgPoster(n * 37),
		backdropUrl: null,
		...over
	});
	const films = Array.from({ length: 10 }, (_, i) =>
		film(i + 1, { mature: i === 3, posterUrl: i === 5 ? null : svgPoster((i + 1) * 37) })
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
		'ink-muted',
		'accent',
		'accent-strong',
		'accent-ink',
		'danger',
		'ok'
	];
</script>

<svelte:head>
	<title>Style guide | MovieLoom</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="page-x grid gap-14 py-10">
	<header>
		<p class="eyebrow">Design system</p>
		<h1 class="title-display text-display">Style guide</h1>
		<p class="mt-2 max-w-prose text-ink-muted">
			Every shared component, rendered with synthetic data. Rules and reasons live in DESIGN.md.
		</p>
	</header>

	<section aria-labelledby="sg-colour" class="grid gap-4">
		<h2 id="sg-colour" class="text-2xl">Colour</h2>
		<ul class="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
			{#each swatches as s (s)}
				<li class="grid gap-1 text-sm">
					<span
						class="h-16 rounded-md border border-line-strong"
						style:background="var(--color-{s})"
					></span>
					<code>{s}</code>
				</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="sg-type" class="grid gap-3">
		<h2 id="sg-type" class="text-2xl">Type</h2>
		<p class="title-display text-display">Sample Film Ñandú</p>
		<p class="title-display text-3xl">Original title, display type</p>
		<p class="title-display text-xl">Ang Kuwento ng Isang Pelikula</p>
		<p>Body text in the grotesk. A fine line reads well at about sixty characters.</p>
		<p class="text-sm text-ink-muted">Secondary text, muted but 4.5:1 or better.</p>
		<p class="eyebrow">Eyebrow label</p>
	</section>

	<section aria-labelledby="sg-buttons" class="grid gap-4">
		<h2 id="sg-buttons" class="text-2xl">Buttons</h2>
		<div class="flex flex-wrap items-center gap-3">
			<Button variant="primary">Primary</Button>
			<Button>Secondary</Button>
			<Button variant="ghost">Ghost</Button>
			<Button variant="primary" disabled>Disabled</Button>
			<Button href="/styleguide">As link</Button>
			<IconButton icon="search" label="Search" />
			<IconButton icon="heart" label="Favorite" filled />
		</div>
	</section>

	<section aria-labelledby="sg-badges" class="grid gap-4">
		<h2 id="sg-badges" class="text-2xl">Badges</h2>
		<div class="flex flex-wrap items-center gap-3">
			<Badge kind="mature" />
			<Badge kind="tier" tier="A" />
			<Badge kind="tier" tier="B" />
			<Badge kind="tier" tier="C" />
			<Badge kind="official-trailer" />
			<Badge kind="not-rated" />
		</div>
	</section>

	<section aria-labelledby="sg-rating" class="grid gap-4">
		<h2 id="sg-rating" class="text-2xl">Rating and actions</h2>
		<Rating value={rating} onchange={(v: number) => (rating = v)} />
		<Rating value={null} />
		<Rating value={5} />
		<WatchActions
			{watchlist}
			{watched}
			{favorite}
			onwatchlist={(v: boolean) => (watchlist = v)}
			onwatched={(v: boolean) => (watched = v)}
			onfavorite={(v: boolean) => (favorite = v)}
		/>
	</section>

	<section aria-labelledby="sg-posters" class="grid gap-4">
		<h2 id="sg-posters" class="text-2xl">Posters and cards</h2>
		<div class="grid max-w-3xl grid-cols-3 gap-4">
			<Poster film={films[0]} priority />
			<Poster film={films[5]} />
			<FilmCard film={films[3]} />
		</div>
	</section>

	<section aria-labelledby="sg-states" class="grid gap-4">
		<h2 id="sg-states" class="text-2xl">States</h2>
		<div class="grid max-w-3xl grid-cols-3 gap-4" aria-busy="true">
			<Skeleton shape="poster" />
			<Skeleton shape="poster" />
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

<Shelf {shelf} priorityFirst />
