<script lang="ts">
	import type { ShowDetail } from '#lib/server/catalog/film.ts';
	import Dropdown from './Dropdown.svelte';

	// What a show's seasons hold. For information only: there is nothing here to tick off.
	let { seasons }: { seasons: ShowDetail['seasons'] } = $props();

	const today = new Date().toISOString().slice(0, 10);
	const nameOf = (s: ShowDetail['seasons'][number]) => s.name ?? `Season ${s.number}`;
	let chosen = $state('');
	const season = $derived(seasons.find((s) => String(s.number) === chosen) ?? seasons[0]);
	const episodes = $derived(season.episodes ?? []);
	/** Enough to see what a season is; the rest on request. */
	const FEW = 12;
	let all = $state(false);
	const shown = $derived(all ? episodes : episodes.slice(0, FEW));
	const day = (iso: string) =>
		new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
</script>

<section aria-labelledby="seasons-h" class="page-x py-(--space-shelf)">
	<div class="mb-4 flex flex-wrap items-center gap-x-5 gap-y-3">
		<h2 id="seasons-h" class="text-xl">{seasons.length > 1 ? 'Seasons' : 'Episodes'}</h2>
		{#if seasons.length > 1}
			<Dropdown
				label="Season"
				value={String(season.number)}
				options={seasons.map((s) => ({ value: String(s.number), label: nameOf(s) }))}
				onselect={(v: string) => {
					chosen = v;
					all = false;
				}}
			/>
		{/if}
	</div>
	<div class="grid gap-x-8 gap-y-5 sm:grid-cols-[clamp(7rem,14.5vw,13rem)_minmax(0,1fr)]">
		<div class="flex items-center gap-4 sm:grid sm:content-start sm:gap-3">
			{#if season.posterUrl}
				<img
					src={season.posterUrl}
					alt=""
					width="342"
					height="513"
					loading="lazy"
					decoding="async"
					referrerpolicy="no-referrer"
					class="aspect-[2/3] w-20 rounded-md bg-ink/8 object-cover sm:w-full"
				/>
			{/if}
			<div class="grid gap-0.5 text-sm" aria-live="polite">
				<p class="font-semibold">{nameOf(season)}</p>
				{#if season.episodeCount}
					<p class="text-ink-muted">
						{season.episodeCount}
						{season.episodeCount === 1 ? 'episode' : 'episodes'}
					</p>
				{/if}
				{#if season.airDate}
					<p class="text-ink-muted">
						{season.airDate > today ? 'Starts' : 'From'}
						{day(season.airDate)}
					</p>
				{/if}
			</div>
		</div>
		{#if shown.length}
			<div class="min-w-0">
				<ol class="grid content-start gap-x-8 lg:grid-cols-2">
					{#each shown as e (e.n)}
						<li class="flex min-w-0 gap-4 border-b border-ink/10 py-3 text-sm">
							<span class="w-6 shrink-0 text-right font-bold text-ink-muted tabular-nums">
								<span class="sr-only">Episode </span>{e.n}
							</span>
							<span class="grid min-w-0 gap-0.5">
								<span class="font-semibold [overflow-wrap:anywhere]">
									{e.name || `Episode ${e.n}`}
								</span>
								<span class="flex flex-wrap gap-x-3 text-xs text-ink-muted">
									{#if e.date}<span>{day(e.date)}</span>{/if}
									{#if e.min}<span>{e.min} min</span>{/if}
								</span>
							</span>
						</li>
					{/each}
				</ol>
				{#if episodes.length > FEW}
					<button
						type="button"
						aria-expanded={all}
						onclick={() => (all = !all)}
						class="toggle mt-4 min-h-11 px-4.5 text-sm font-semibold"
					>
						{all ? 'Show fewer' : `Show all ${episodes.length} episodes`}
					</button>
				{/if}
			</div>
		{:else}
			<p class="text-sm text-ink-muted">Our sources have no episode list for this season.</p>
		{/if}
	</div>
</section>
