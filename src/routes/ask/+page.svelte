<script lang="ts">
	import { page } from '$app/state';
	import CompanionChat from '#lib/components/CompanionChat.svelte';
</script>

<svelte:head>
	<title>Ask MovieLoom</title>
	<meta
		name="description"
		content="Ask for a movie or TV show in your own words. Answers come only from the MovieLoom catalog."
	/>
</svelte:head>

<!-- A different account (signed out or in elsewhere) remounts the chat empty, so no turn is ever saved under the wrong owner. -->
{#key page.data.chatOwner}
	<CompanionChat />
{/key}
