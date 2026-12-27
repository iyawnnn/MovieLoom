<script lang="ts">
	import { personHref } from '../media.ts';
	import { onImageError } from '../ui/attach.ts';
	import Rail from './Rail.svelte';

	// Portrait cards in billing order. A name without a photo shows its initials in the same frame.
	let {
		cast,
		ids
	}: {
		cast: { name: string; character: string | null; photoUrl: string | null }[];
		/** Name to person id, where it is known. */
		ids: Record<string, string>;
	} = $props();
	let broken = $state<Record<string, boolean>>({});
	const initials = (name: string) => {
		const w = name.split(/\s+/).filter(Boolean);
		return ((w[0]?.[0] ?? '') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
	};
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<Rail title="Cast">
	{#each cast as p, i (i)}
		<li class="w-[clamp(6.5rem,9.4vw,10rem)] shrink-0 snap-start">
			<a href={personHref(p.name, ids[p.name])} class="group block rounded-md no-underline">
				<span
					class="grid aspect-[4/5] place-items-center overflow-hidden rounded-md bg-ink/8 text-2xl font-semibold text-ink-muted ring-1 ring-ink/8 transition-shadow duration-(--duration-base) ring-inset group-hover:ring-ink/35"
				>
					{#if p.photoUrl && !broken[p.photoUrl]}
						<img
							src={p.photoUrl}
							alt=""
							width="185"
							height="278"
							loading="lazy"
							decoding="async"
							referrerpolicy="no-referrer"
							{@attach onImageError(() => (broken[p.photoUrl!] = true))}
							class="size-full object-cover object-[50%_20%]"
						/>
					{:else}
						<span aria-hidden="true">{initials(p.name)}</span>
					{/if}
				</span>
				<span class="mt-2.5 block truncate text-sm font-semibold">{p.name}</span>
				{#if p.character}
					<span class="block truncate text-sm text-ink-muted" title={p.character}>
						<span class="sr-only">as </span>{p.character}
					</span>
				{/if}
			</a>
		</li>
	{/each}
</Rail>
