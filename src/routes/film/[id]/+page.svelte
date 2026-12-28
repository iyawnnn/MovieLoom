<script lang="ts">
	import TitlePage from '#lib/components/TitlePage.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<TitlePage {data} />
