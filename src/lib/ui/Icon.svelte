<script lang="ts">
	import type { IconName } from './icons.ts';
	// Small inline icon set (24px grid, stroke icons). Decorative: pair with visible text or an aria-label on the control.
	let {
		name,
		size = 20,
		filled = false
	}: { name: IconName; size?: number; filled?: boolean } = $props();

	const paths: Record<IconName, string> = {
		search: 'M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15Zm6-1.5L21 21',
		bookmark: 'M6 3h12v18l-6-4.5L6 21V3Z',
		check: 'm4 12.5 5 5L20 6.5',
		heart:
			'M12 20.5S3.5 15 3.5 8.9A4.6 4.6 0 0 1 12 6.6a4.6 4.6 0 0 1 8.5 2.3C20.5 15 12 20.5 12 20.5Z',
		play: 'M7 4.5v15l12.5-7.5L7 4.5Z',
		alert: 'M12 3 2.5 20h19L12 3Zm0 6.5v5m0 2.5v.01',
		'chevron-left': 'm15 5-7 7 7 7',
		'chevron-right': 'm9 5 7 7-7 7',
		star: 'm12 2.8 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.7 6.1 20.8l1.2-6.5L2.5 9.7l6.6-.9L12 2.8Z',
		user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm-8 9c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5',
		film: 'M4 4h16v16H4V4Zm4 0v16m8-16v16M4 9h4m8 0h4M4 15h4m8 0h4',
		tv: 'M3 8h18v12H3V8Zm5-5 4 5 4-5',
		close: 'M6 6l12 12M18 6 6 18',
		plus: 'M12 5v14M5 12h14',
		info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-9.5V16m0-7.5v.01',
		home: 'm3.5 11 8.5-7.5 8.5 7.5M6 9v11h4.5v-6h3v6H18V9',
		grid: 'M4 4h6.5v6.5H4V4Zm9.5 0H20v6.5h-6.5V4ZM4 13.5h6.5V20H4v-6.5Zm9.5 0H20V20h-6.5v-6.5Z',
		layers: 'm12 3 9 5-9 5-9-5 9-5Zm-9 9.5 9 5 9-5M3 16.5l9 5 9-5',
		// A speech bubble left open at the corner where a glint of projector light sits.
		ask: 'M12 4.5H6.3A2.8 2.8 0 0 0 3.5 7.3v7.4a2.8 2.8 0 0 0 2.8 2.8h.9V21l4.3-3.5h6.2a2.8 2.8 0 0 0 2.8-2.8v-1.9M17.8 2.2c.4 2.4 1.3 3.3 3.7 3.7-2.4.4-3.3 1.3-3.7 3.7-.4-2.4-1.3-3.3-3.7-3.7 2.4-.4 3.3-1.3 3.7-3.7Z',
		more: 'M5 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6Zm7 0a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6Zm7 0a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6Z',
		menu: 'M4 7h16M4 12h16M4 17h16',
		sliders:
			'M4 8h9m5 0h2M4 16h2m5 0h9M15.5 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm-7 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
		pause: 'M8 5v14M16 5v14',
		'thumb-up':
			'M7 10.5v10M14.5 5.9 13.6 10h5.6a1.9 1.9 0 0 1 1.8 2.4l-2.1 7a1.9 1.9 0 0 1-1.8 1.4H5a2 2 0 0 1-2-2v-6.3a2 2 0 0 1 2-2h2.3a1.9 1.9 0 0 0 1.7-1L12 3.2a2.7 2.7 0 0 1 2.5 2.7Z',
		'thumb-down':
			'M17 13.5v-10M9.5 18.1l.9-4.1H4.8A1.9 1.9 0 0 1 3 11.6l2.1-7a1.9 1.9 0 0 1 1.8-1.4H19a2 2 0 0 1 2 2v6.3a2 2 0 0 1-2 2h-2.3a1.9 1.9 0 0 0-1.7 1l-3 6.3a2.7 2.7 0 0 1-2.5-2.7Z',
		shuffle:
			'M3 7h3.2l9.3 10H21m-3.5-3.5L21 17l-3.5 3.5M3 17h3.2l2.6-2.8m4-4.4L15.5 7H21m-3.5-3.5L21 7l-3.5 3.5',
		'arrow-up': 'M12 20V4m-7 7 7-7 7 7',
		mail: 'M3 5.5h18v13H3v-13Zm.5.5 8.5 7 8.5-7',
		eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
		'eye-off':
			'M9.9 5.8A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.7 3.4M6.4 7.3A16.5 16.5 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.7-1.3M10 10a3 3 0 0 0 4.1 4.1M3.5 3.5l17 17',
		lock: 'M5 10.5h14V21H5V10.5Zm3 0V7.5a4 4 0 0 1 8 0v3M12 14.5v2.5',
		shield:
			'M12 2.8 20 6v5.5c0 4.7-3.3 8.2-8 9.7-4.7-1.5-8-5-8-9.7V6l8-3.2Zm-3.5 9 2.5 2.5 4.5-4.5',
		sparkle:
			'M10.5 4.5 12.6 10l5.4 2-5.4 2-2.1 5.5L8.4 14 3 12l5.4-2 2.1-5.5ZM18.5 3v4m-2-2h4M19 17v3m-1.5-1.5h3',
		'sign-out': 'M14 4H5v16h9M10 12h11m-4-4 4 4-4 4',
		refresh: 'M20 12a8 8 0 1 1-2.4-5.7L20 8.5M20 3.5v5h-5'
	};
	// Open strokes have no inside: filling one draws a wedge across it. "Filled" makes them bolder instead.
	const OPEN = new Set<IconName>([
		'check',
		'close',
		'plus',
		'pause',
		'search',
		'chevron-left',
		'chevron-right',
		'arrow-up',
		'refresh',
		'ask'
	]);
	const solid = $derived(filled && !OPEN.has(name));
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill={solid ? 'currentColor' : 'none'}
	stroke="currentColor"
	stroke-width={filled && !solid ? 2.6 : 1.8}
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
	class="shrink-0"
>
	<path d={paths[name]} />
</svg>
