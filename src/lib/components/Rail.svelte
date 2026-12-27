<script lang="ts" module>
	// How far each row was scrolled, so Back finds it as it was. Written in the browser only.
	const places: Record<string, number> = {};
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { navigating, page as here } from '$app/state';
	import type { Snippet } from 'svelte';
	import Icon from '../ui/Icon.svelte';
	import IconButton from './IconButton.svelte';

	// One sideways row: a heading, native overflow scroll with snap, and two arrows for a mouse. The arrows sit in the page
	// gutter, outside the cards, appear while the row is hovered or holds focus, and only in a direction that has more.
	// Touch swipes; the keyboard tabs through the cards. Pass the cards as <li> children.
	let {
		title,
		reason,
		note,
		href,
		hrefLabel,
		hideTitle = false,
		captioned = true,
		actions,
		children
	}: {
		title: string;
		/** What puts a film in this row, for assistive tech. */
		reason?: string;
		/** The same kind of thing when everyone should see it. */
		note?: string;
		href?: string;
		/** Words of its own for the link, always shown beside the heading. Without them the heading itself is the link. */
		hrefLabel?: string;
		/** The heading is for assistive tech only: the page already says what the row is. */
		hideTitle?: boolean;
		/** The cards have text under their picture: the arrows centre on the picture alone. */
		captioned?: boolean;
		/** Controls beside the heading. */
		actions?: Snippet;
		children: Snippet;
	} = $props();

	const uid = $props.id();
	let place = '';
	let scroller = $state<HTMLUListElement>();
	let canPrev = $state(false);
	let canNext = $state(false);

	function sync() {
		if (!scroller) return;
		places[place] = scroller.scrollLeft;
		canPrev = scroller.scrollLeft > 4;
		canNext = scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 4;
	}
	function page(dir: 1 | -1) {
		if (!scroller) return;
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		scroller.scrollBy({
			left: dir * scroller.clientWidth * 0.8,
			behavior: reduce ? 'auto' : 'smooth'
		});
	}
	$effect(() => {
		if (!scroller) return;
		place = untrack(() => `${here.url.pathname} ${title}`);
		if (untrack(() => navigating.type) === 'popstate') scroller.scrollLeft = places[place] ?? 0;
		const ro = new ResizeObserver(sync);
		ro.observe(scroller);
		return () => ro.disconnect();
	});
	const arrow = $derived(
		`absolute z-10 hidden -translate-y-1/2 bg-canvas/70 opacity-0 pointer-fine:inline-grid ${captioned ? 'top-[calc(50%-1.6rem)]' : 'top-1/2'}`
	);
	const shown = 'group-hover/rail:opacity-100 group-focus-within/rail:opacity-100 hover:bg-raised';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<section aria-labelledby="{uid}-h" class="py-(--space-shelf)">
	<header class={hideTitle ? 'sr-only' : 'page-x mb-1.5'}>
		<div class="flex {actions ? 'items-center gap-1.5' : 'items-baseline gap-4'}">
			<h2 id="{uid}-h" class="text-xl">
				{#if href && !hrefLabel}
					<!-- The cue is hidden from assistive tech: the link is already named by its heading. -->
					<a {href} class="more inline-flex min-h-11 items-center gap-2.5 text-ink no-underline">
						{title}
						<span
							class="cue inline-flex items-center gap-1 text-sm font-medium text-ink-muted"
							aria-hidden="true"
						>
							<span class="label">See all</span>
							<Icon name="chevron-right" size={14} />
						</span>
					</a>
				{:else}
					{title}
				{/if}
			</h2>
			{#if href && hrefLabel}
				<a
					{href}
					class="inline-flex min-h-11 items-center text-sm font-medium text-ink-muted no-underline hover:text-ink"
				>
					{hrefLabel}<span class="sr-only"> {title}</span>
				</a>
			{/if}
			{@render actions?.()}
		</div>
		{#if note}<p class="mt-0.5 text-sm text-ink-muted">{note}</p>{/if}
		{#if reason}<p class="sr-only">{reason}</p>{/if}
	</header>
	<div class="group/rail relative">
		<!-- `relative`: the cards' visually hidden labels are absolutely placed, and without a positioned scroller they
		     escape its clipping and make the whole page scroll sideways. -->
		<ul
			bind:this={scroller}
			onscroll={sync}
			aria-label="{title}, scroll sideways for more"
			class={[
				'hide-scrollbar relative flex snap-x snap-proximity scroll-px-(--page-gutter) gap-3.5 overflow-x-auto overflow-y-hidden px-(--page-gutter) py-3',
				{ 'fade-start': canPrev, 'fade-end': canNext }
			]}
		>
			{@render children()}
		</ul>
		<IconButton
			icon="chevron-left"
			label="Scroll left"
			class="{arrow} left-[max(0px,calc((var(--page-gutter)-2.75rem)/2))] {canPrev
				? shown
				: 'invisible'}"
			onclick={() => page(-1)}
		/>
		<IconButton
			icon="chevron-right"
			label="Scroll right"
			class="{arrow} right-[max(0px,calc((var(--page-gutter)-2.75rem)/2))] {canNext
				? shown
				: 'invisible'}"
			onclick={() => page(1)}
		/>
	</div>
</section>

<style>
	/* Touch: a chevron says the heading opens a page. A mouse or the keyboard gets "See all" as well, on hover or focus; its
	   room is kept, so nothing moves. */
	.label {
		display: none;
	}
	@media (hover: hover) and (pointer: fine) {
		.label {
			display: inline;
		}
		.cue {
			opacity: 0;
			translate: -0.375rem 0;
			transition:
				opacity var(--duration-base),
				translate var(--duration-base) var(--ease-projector);
		}
		.more:is(:hover, :focus-visible) .cue {
			opacity: 1;
			translate: 0 0;
		}
	}
	/* Cards dissolve into the gutter on a side that has more, which is also where the arrow sits. */
	ul {
		--from: #000;
		--to: #000;
		mask-image: linear-gradient(
			to right,
			var(--from),
			#000 var(--page-gutter),
			#000 calc(100% - var(--page-gutter)),
			var(--to)
		);
	}
	.fade-start {
		--from: transparent;
	}
	.fade-end {
		--to: transparent;
	}
</style>
