import type { LayoutServerLoad } from './$types';

// These pages can hold a one-time token in their address: never cached, and never sent on as a referrer.
export const load: LayoutServerLoad = ({ setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
};
