<script lang="ts">
	import Icon from '../ui/Icon.svelte';
	import type { IconName } from '../ui/icons.ts';
	import type { Tier } from '../types';

	// Status is a shape plus words, never colour alone.
	let { kind, tier }: { kind: 'mature' | 'tier' | 'official-trailer' | 'not-rated'; tier?: Tier } =
		$props();

	const spec = $derived.by((): { icon: IconName; text: string } => {
		switch (kind) {
			case 'mature':
				return { icon: 'warning', text: 'Mature' };
			case 'tier':
				return { icon: 'tier', text: `Tier ${tier ?? 'C'}` };
			case 'official-trailer':
				return { icon: 'play', text: 'Official trailer' };
			default:
				return { icon: 'star', text: 'Not yet rated' };
		}
	});
</script>

<span
	class="border-line-strong bg-canvas/85 text-ink inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs font-semibold"
>
	<Icon name={spec.icon} size={13} filled={kind === 'official-trailer'} />
	{spec.text}
</span>
