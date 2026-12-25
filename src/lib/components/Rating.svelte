<script lang="ts">
	import Icon from '../ui/Icon.svelte';

	// 1-10 shown as 5 stars with half steps. With onchange it also offers a range slider (native keyboard and touch support).
	let { value, onchange }: { value: number | null; onchange?: (next: number) => void } = $props();

	const uid = $props.id();
	const fills = $derived(
		[0, 1, 2, 3, 4].map((i) => {
			const v = value ?? 0;
			return v >= 2 * (i + 1) ? 'full' : v >= 2 * i + 1 ? 'half' : 'empty';
		})
	);
</script>

<div class="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
	{#if onchange}<span class="text-sm font-semibold text-ink" aria-hidden="true">
			Your rating
		</span>{/if}
	<span
		role="img"
		aria-label={value === null ? 'Not yet rated' : `Rated ${value} out of 10`}
		class="inline-flex gap-0.5 text-gold"
	>
		{#each fills as fill, i (i)}
			<span data-star data-fill={fill} class="relative inline-block size-5">
				<span class="absolute inset-0 text-line-strong"><Icon name="star" size={20} /></span>
				{#if fill !== 'empty'}
					<span
						class="absolute inset-y-0 left-0 overflow-hidden"
						style:width={fill === 'half' ? '50%' : '100%'}
					>
						<Icon name="star" size={20} filled />
					</span>
				{/if}
			</span>
		{/each}
	</span>
	{#if value === null}
		<span class="text-sm text-ink-muted">Not yet rated</span>
	{:else}
		<span class="text-sm text-ink-muted tabular-nums" aria-hidden="true">{value}/10</span>
	{/if}
	{#if onchange}
		<label for="{uid}-r" class="sr-only">Your rating, 1 to 10</label>
		<input
			id="{uid}-r"
			type="range"
			min="1"
			max="10"
			step="1"
			value={value ?? 5}
			class="h-11 w-32 accent-accent-deep"
			onchange={(e) => onchange(Number(e.currentTarget.value))}
		/>
	{/if}
</div>
