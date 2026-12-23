<script lang="ts">
	import type { CompanionPick } from '../../routes/api/companion/types';
	import Poster from './Poster.svelte';

	let { picks }: { picks: CompanionPick[] } = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- film routes are plain paths like the rest of the shell -->
<ul class="mt-3 grid gap-3">
	{#each picks as p (p.film.id)}
		<li class="flex gap-3 rounded-lg border border-line-strong bg-surface p-3">
			<div class="w-16 shrink-0 sm:w-20">
				<Poster film={p.film} sizes="5rem" />
			</div>
			<div class="grid min-w-0 content-start gap-1">
				<a
					href="/film/{p.film.id}"
					class="title-display text-lg leading-tight [overflow-wrap:anywhere]"
				>
					{p.film.title}
				</a>
				<span class="text-sm text-ink-muted">
					{p.film.year ?? 'Year unknown'}{p.film.titleEn && p.film.titleEn !== p.film.title
						? ` · ${p.film.titleEn}`
						: ''}
				</span>
				{#if p.reason}<p class="text-sm">{p.reason}</p>{/if}
			</div>
		</li>
	{/each}
</ul>
