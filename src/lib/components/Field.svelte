<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import Icon from '../ui/Icon.svelte';

	// A labelled text field. Passwords get a show/hide control; an error is tied to the input and read out with it.
	let {
		label,
		value = $bindable(''),
		type = 'text',
		error = '',
		hint = '',
		...rest
	}: {
		label: string;
		value?: string;
		type?: 'text' | 'email' | 'password';
		error?: string;
		hint?: string;
	} & Omit<HTMLInputAttributes, 'type' | 'value' | 'class'> = $props();

	const id = $props.id();
	let shown = $state(false);
</script>

<div class="grid gap-1.5">
	<label for={id} class="text-sm font-semibold text-ink-soft">{label}</label>
	<div class="relative">
		<input
			{id}
			bind:value
			type={type === 'password' && shown ? 'text' : type}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={error || hint ? `${id}-note` : undefined}
			class={['field', type === 'password' && 'reveal']}
			{...rest}
		/>
		{#if type === 'password'}
			<button
				type="button"
				aria-label="Show {label.toLowerCase()}"
				aria-pressed={shown}
				onclick={() => (shown = !shown)}
				class="absolute inset-y-0.5 right-0.5 grid w-11 place-items-center rounded-md text-ink-muted hover:text-ink"
			>
				<Icon name={shown ? 'eye-off' : 'eye'} />
			</button>
		{/if}
	</div>
	{#if error || hint}
		<p id="{id}-note" class={['text-sm', error ? 'text-danger' : 'text-ink-muted']}>
			{error || hint}
		</p>
	{/if}
</div>

<style>
	.field {
		width: 100%;
		min-height: var(--control, 3rem);
		padding-inline: 0.95rem;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-line-strong);
		background: rgb(255 255 255 / 0.05);
		color: var(--color-ink);
		font-size: 1rem; /* 16px: below this iPhones zoom the page on focus */
		transition:
			border-color var(--duration-fast),
			background-color var(--duration-fast);
	}
	.reveal {
		padding-right: 3rem;
	}
	.field::placeholder {
		color: color-mix(in srgb, var(--color-ink-muted) 80%, transparent);
		opacity: 1;
	}
	.field:hover {
		border-color: var(--color-ink-muted);
	}
	.field:focus-visible {
		border-color: var(--color-accent-strong);
		background: rgb(255 255 255 / 0.08);
	}
	.field[aria-invalid='true'] {
		border-color: var(--color-danger);
	}
	/* Browsers paint saved details pale blue: keep the dark field. */
	.field:autofill {
		-webkit-text-fill-color: var(--color-ink);
		caret-color: var(--color-ink);
		box-shadow: inset 0 0 0 4rem var(--color-raised);
	}
	/* Edge draws its own reveal button beside ours. */
	.field::-ms-reveal {
		display: none;
	}
</style>
