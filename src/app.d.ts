import type { User, Session } from 'better-auth';

// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		interface Locals {
			user?: User;
			session?: Session;
		}

		// interface Error {}
		interface PageData {
			/** From the root layout: a one-way tag of the signed-in account ('anon' when signed out). */
			chatOwner?: string;
		}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
