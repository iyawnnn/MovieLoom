<script lang="ts">
	import { SCOPES } from '../media';
	import type { MediaScope } from '../types';

	// All, Movies or TV Shows. Links, so each has an address and works without JavaScript.
	let {
		scope,
		href,
		label = 'Show',
		stay = false,
		all = true
	}: {
		scope: MediaScope;
		href: (scope: MediaScope) => string;
		label?: string;
		/** A filter of the page the viewer is on: keep the scroll position and focus. */
		stay?: boolean;
		/** Off where a page shows one kind at a time. */
		all?: boolean;
	} = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<nav aria-label={label} class="flex w-fit rounded-full bg-ink/8 ring-1 ring-ink/8 ring-inset">
	{#each SCOPES.filter((s) => all || s.scope !== 'all') as s (s.scope)}
		<a
			href={href(s.scope)}
			aria-current={s.scope === scope ? (stay ? 'true' : 'page') : undefined}
			data-sveltekit-reset={stay ? 'false' : undefined}
			data-sveltekit-keepfocus={stay ? '' : undefined}
			class="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap text-ink-soft no-underline transition-colors duration-(--duration-fast) hover:bg-ink/10 hover:text-ink aria-[current]:bg-ink aria-[current]:text-canvas"
		>
			{s.label}
		</a>
	{/each}
</nav>
