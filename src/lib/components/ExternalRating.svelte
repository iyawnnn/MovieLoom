<script lang="ts">
	import Icon from '../ui/Icon.svelte';
	import type { FilmRating } from '../types';

	// A provider's audience score, always with its name and how many votes it rests on, never as a bare number. The score
	// is the provider's (TMDB users), not ours and not another site's. Nothing renders when the provider has no score.
	let {
		rating,
		certification = null,
		compact = false
	}: { rating?: FilmRating | null; certification?: string | null; compact?: boolean } = $props();

	const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
	const full = new Intl.NumberFormat('en');
</script>

{#if rating || certification}
	<span class="inline-flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-ink-soft">
		{#if rating}
			<span class="inline-flex items-center gap-1">
				<span class="sr-only">
					Rated {rating.score.toFixed(1)} out of 10 on {rating.source} by {full.format(
						rating.votes
					)} people.
				</span>
				<span aria-hidden="true" class="inline-flex items-center gap-1">
					<span class="text-gold"><Icon name="star" size={13} filled /></span>
					<span class="font-bold text-ink">{rating.score.toFixed(1)}</span>
					<span>{rating.source}{compact ? '' : ` · ${short.format(rating.votes)} votes`}</span>
				</span>
			</span>
		{/if}
		{#if certification}
			<span class="rounded-sm px-1 py-px font-semibold text-ink ring-1 ring-ink/25">
				<span class="sr-only">Age rating </span>{certification}
			</span>
		{/if}
	</span>
{/if}
