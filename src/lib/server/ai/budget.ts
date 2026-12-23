// Pure budget logic for Workers AI (SAFEGUARDS section 3). All limits are parameters; time and storage are injected.

/** `increment` must be atomic and return the new value. Keys are UTC day (YYYY-MM-DD) or UTC minute. */
export interface UsageStore {
	get(scope: string, key: string): Promise<number>;
	increment(scope: string, key: string, by: number): Promise<number>;
}

export interface BudgetLimits {
	enabled: boolean;
	dailyNeuronBudget: number;
	reserveNeurons: number;
	userTurnsPerDay: number;
	ipTurnsPerDay: number;
	callsPerMinute: number;
}

export const DEFAULT_LIMITS: BudgetLimits = {
	enabled: true,
	dailyNeuronBudget: 5000,
	// Worst case for one call under the byte caps, at one token per byte (tests/ai/companion.test.ts), not the typical ~50.
	reserveNeurons: 350,
	userTurnsPerDay: 10,
	ipTurnsPerDay: 3,
	callsPerMinute: 20
};

export type DenyReason = 'disabled' | 'breaker' | 'user_limit' | 'ip_limit' | 'rate' | 'budget';
export interface Ticket {
	day: string;
	reserved: number;
}
export type Reservation = { ok: true; ticket: Ticket } | { ok: false; reason: DenyReason };

export function createBudget(
	store: UsageStore,
	limits: BudgetLimits,
	now: () => Date = () => new Date()
) {
	const dayOf = (d: Date) => d.toISOString().slice(0, 10); // UTC
	const minuteOf = (d: Date) => d.toISOString().slice(0, 16);

	return {
		async reserve(who: { userId?: string; ipHash: string }): Promise<Reservation> {
			if (!limits.enabled) return { ok: false, reason: 'disabled' };
			const t = now();
			const day = dayOf(t);
			if ((await store.get('breaker', day)) > 0) return { ok: false, reason: 'breaker' };

			// Increment first, roll back on refusal, so concurrent requests cannot both slip under a limit.
			const taken: Array<[string, string, number]> = [];
			const take = async (scope: string, key: string, by: number, max: number) => {
				const v = await store.increment(scope, key, by);
				taken.push([scope, key, by]);
				return v <= max;
			};
			const deny = async (reason: DenyReason): Promise<Reservation> => {
				for (const [s, k, by] of taken) await store.increment(s, k, -by);
				return { ok: false, reason };
			};

			const [turnScope, turnMax, turnReason] = who.userId
				? ([`user:${who.userId}`, limits.userTurnsPerDay, 'user_limit'] as const)
				: ([`ip:${who.ipHash}`, limits.ipTurnsPerDay, 'ip_limit'] as const);
			if (!(await take(turnScope, day, 1, turnMax))) return deny(turnReason);
			if (!(await take('rate', minuteOf(t), 1, limits.callsPerMinute))) return deny('rate');
			if (!(await take('neurons', day, limits.reserveNeurons, limits.dailyNeuronBudget)))
				return deny('budget');
			return { ok: true, ticket: { day, reserved: limits.reserveNeurons } };
		},

		/**
		 * Swap the reservation for what was spent. A request with unknown cost (a timeout may still be billed) is
		 * charged one full reservation, the worst case for a single call.
		 */
		async reconcile(
			ticket: Ticket,
			usage: { spent: number; unknownAttempts: number }
		): Promise<void> {
			const total = usage.spent + usage.unknownAttempts * ticket.reserved;
			await store.increment('neurons', ticket.day, total - ticket.reserved);
		},

		/** Provider quota or auth error: AI stays off until the UTC day rolls over. */
		async tripBreaker(): Promise<void> {
			await store.increment('breaker', dayOf(now()), 1);
		}
	};
}
