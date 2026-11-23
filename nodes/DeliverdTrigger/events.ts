/*
 * What the Deliverd Trigger does on each poll, with no n8n in it, so the
 * tests run it with plain node.
 *
 * Deliverd speaks MCP Events (SEP-3415). The REST mirror, POST
 * /api/v1/events/poll, answers with the events since a cursor and a new
 * cursor. The trigger keeps the cursor in the workflow's static data: the
 * first poll starts "from now" and returns nothing, and every poll after
 * returns what happened since the one before.
 */

export const EVENTS = [
	{ name: 'Approval Decided', value: 'approval.decided', description: 'An approval was approved, rejected, sent back or expired' },
	{ name: 'Approval Question', value: 'approval.question', description: 'An approver asked something before deciding' },
	{ name: 'Approval Requested', value: 'approval.requested', description: 'Someone asked for an approval' },
	{ name: 'Collection Completed', value: 'collection.completed', description: 'Enough people answered a request for information' },
	{ name: 'Context Changed', value: 'context.changed', description: 'Knowledge, a playbook or an approved prompt went into force or was retired' },
	{ name: 'Drift Detected', value: 'drift.detected', description: "An agent's week differs from its usual month" },
	{ name: 'Gate Decided', value: 'gate.decided', description: 'A gate that needed a person settled' },
	{ name: 'Gate Denied', value: 'gate.denied', description: 'Policy refused an action outright' },
	{ name: 'Review Settled', value: 'review.settled', description: 'A review was approved or sent back' },
	{ name: 'Risk Indicator Breached', value: 'risk_indicator.breached', description: 'An AI key risk indicator went red' },
	{ name: 'Screening Held', value: 'screen.held', description: 'Data screening held text for a person to review' },
	{ name: 'Task Updated', value: 'task.updated', description: 'A task finished or became blocked' },
] as const;

export interface PollPage {
	events: { eventId: string; name: string; timestamp: string; data: Record<string, unknown> }[];
	cursor: string;
	truncated: boolean;
	hasMore: boolean;
	nextPollMs: number;
}

export interface TriggerState {
	key?: string;
	cursor?: string | null;
}

export interface Filters {
	id?: string;
	externalId?: string;
	agentId?: string;
}

/** The arguments sent: only the filters that were set. */
export function argumentsOf(filters: Filters): Filters {
	const out: Filters = {};
	for (const key of ['id', 'externalId', 'agentId'] as const) {
		const value = filters[key]?.trim();
		if (value) out[key] = value;
	}
	return out;
}

/** A changed event or filter starts again from now rather than replaying another subscription's cursor. */
export function cursorFor(state: TriggerState, name: string, args: Filters): string | null {
	const key = JSON.stringify([name, args]);
	if (state.key !== key) {
		state.key = key;
		state.cursor = null;
	}
	return state.cursor ?? null;
}

/**
 * Poll until there is no more, at most `maxPages`, and keep the cursor.
 * Returns the events in order, each as an n8n item's JSON.
 */
export async function drain(
	fetchPage: (cursor: string | null) => Promise<PollPage>,
	state: TriggerState,
	name: string,
	args: Filters,
	maxPages = 10,
): Promise<Record<string, unknown>[]> {
	let cursor = cursorFor(state, name, args);
	const starting = cursor === null;
	const out: Record<string, unknown>[] = [];
	for (let page = 0; page < maxPages; page++) {
		const answer = await fetchPage(cursor);
		cursor = answer.cursor;
		state.cursor = cursor;
		if (!starting) {
			for (const event of answer.events) {
				out.push({ event: event.name, eventId: event.eventId, timestamp: event.timestamp, ...event.data, truncated: answer.truncated || undefined });
			}
		}
		if (!answer.hasMore || starting) break;
	}
	return out;
}
