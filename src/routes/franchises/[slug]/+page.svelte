<script lang="ts">
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import FranchiseTimeline from '#lib/components/FranchiseTimeline.svelte';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import { arrange, nextUnwatched, progress, type ViewOrder } from '#lib/franchise.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const f = $derived(data.franchise);

	const hasStory = $derived(f.entries.some((e) => e.storyOrder !== null));
	const storyConts = $derived(
		f.continuities.filter((c) =>
			f.entries.some((e) => e.continuity === c.key && e.storyOrder !== null)
		)
	);
	const order = $derived<ViewOrder>(
		page.url.searchParams.get('order') === 'story' && hasStory ? 'story' : 'release'
	);
	const moviesOnly = $derived(page.url.searchParams.get('movies') === '1');
	const continuity = $derived(
		storyConts.find((c) => c.key === page.url.searchParams.get('continuity'))?.key ??
			storyConts[0]?.key ??
			null
	);
	const view = $derived(arrange(f.entries, { order, moviesOnly, continuity }));
	const next = $derived(nextUnwatched(view.items));
	const done = $derived(progress(view.items));
	const chip =
		'inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 text-sm font-semibold no-underline hover:bg-raised aria-[current=true]:border-accent-deep aria-[current=true]:bg-accent-deep aria-[current=true]:text-accent-ink';
	const groupNames = $derived(Object.fromEntries(f.groups.map((g) => [g.key, g.name])));
	const link = (patch: Record<string, string | null>) => {
		const u = new SvelteURLSearchParams(page.url.searchParams.toString());
		for (const [k, v] of Object.entries(patch)) {
			if (v === null) u.delete(k);
			else u.set(k, v);
		}
		const q = u.toString();
		return q ? `?${q}` : page.url.pathname;
	};
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; links are same-page query changes -->
<SeoHead
	title={f.name}
	description={f.description}
	url={page.url.origin + '/franchises/' + encodeURIComponent(f.slug)}
/>

<div class="page-x py-8 md:py-10">
	<p class="text-sm">
		<a href="/franchises" class="inline-flex min-h-11 items-center text-ink-muted hover:text-ink">
			‹ All franchises
		</a>
	</p>
	<h1 class="text-3xl font-extrabold md:text-4xl">{f.name}</h1>
	<p class="mt-2 max-w-prose text-ink-muted">{f.description}</p>
	{#if f.related.length}
		<p class="mt-2 text-sm text-ink-muted">
			Related:
			{#each f.related as r, i (r.slug)}{i ? ', ' : ''}<a
					href="/franchises/{r.slug}"
					class="text-ink underline"
				>
					{r.name}
				</a>{/each}
		</p>
	{/if}

	<nav class="mt-6 flex flex-wrap items-center gap-2" aria-label="Viewing order">
		<a
			href={link({ order: null })}
			aria-current={order === 'release' ? 'true' : undefined}
			class={chip}
		>
			Release order
		</a>
		{#if hasStory}
			<a
				href={link({ order: 'story' })}
				aria-current={order === 'story' ? 'true' : undefined}
				class={chip}
			>
				Story order
			</a>
		{/if}
		<a
			href={link({ movies: moviesOnly ? null : '1' })}
			aria-current={moviesOnly ? 'true' : undefined}
			class={chip}
		>
			Movies only
		</a>
		{#if order === 'story' && storyConts.length > 1}
			{#each storyConts as c (c.key)}
				<a
					href={link({ continuity: c.key })}
					aria-current={continuity === c.key ? 'true' : undefined}
					class={chip}
				>
					{c.name}
				</a>
			{/each}
		{/if}
	</nav>

	{#if data.franchise.personal && done}
		<p
			class="mt-5 inline-flex max-w-3xl flex-wrap items-center gap-x-2 rounded-md border border-line bg-surface px-4 py-3"
			data-testid="progress"
		>
			<span class="font-bold">{done.watched} of {done.total} films watched.</span>
			{#if next}Next up: <a
					href="/film/{next.film?.id}"
					class="font-bold text-accent-strong underline"
				>
					{next.film?.title}
				</a>.{:else}You have watched them all.{/if}
		</p>
	{:else if !data.franchise.personal}
		<p class="mt-4 text-sm text-ink-muted">
			<a href="/login" class="text-ink underline">Sign in</a> to track what you have watched and see what
			is next.
		</p>
	{/if}

	<div class="mt-6 max-w-3xl">
		{#if view.items.length === 0}
			<p class="text-ink-muted">Nothing in this view.</p>
		{:else}
			<FranchiseTimeline
				items={view.items}
				numbered={order === 'story' && !moviesOnly ? 'story' : 'index'}
				groups={order === 'release' ? groupNames : {}}
			/>
		{/if}
		{#if view.unplaced.length}
			<h2 class="mt-10 text-xl font-bold">No sourced story place</h2>
			<p class="text-sm text-ink-muted">Listed after the numbered entries, without a number.</p>
			<FranchiseTimeline items={view.unplaced} numbered="none" groups={groupNames} />
		{/if}

		<details class="mt-10 border-t border-line pt-2">
			<summary class="flex min-h-11 items-center text-lg font-bold">
				How these orders are built
			</summary>
			<div class="grid gap-5 pb-4 text-sm text-ink-muted">
				{#if f.orderNote}<p class="max-w-prose">{f.orderNote}</p>{/if}
				{#if f.verifiedOn}<p>Last verified {f.verifiedOn}.</p>{/if}
				{#if f.continuities.length}
					<dl class="grid gap-3">
						{#each f.continuities as c (c.key)}
							<div>
								<dt class="font-semibold text-ink">
									{c.name}{c.canon ? '' : ' (not part of the main canon)'}
								</dt>
								<dd>{c.explanation}</dd>
							</div>
						{/each}
					</dl>
				{/if}
				<div>
					<h2 class="font-semibold text-ink">Sources</h2>
					<ul class="mt-1 grid gap-1">
						{#each f.sources as s (s.id)}
							<li>
								<a href={s.url} rel="noopener noreferrer" class="underline">{s.title}</a>
								({s.publisher}, read {s.accessed})
							</li>
						{/each}
					</ul>
				</div>
			</div>
		</details>
	</div>
</div>
