import assert from 'node:assert/strict';
import { test } from 'node:test';
import { argumentsOf, cursorFor, drain, type PollPage, type TriggerState } from '../nodes/DeliverdTrigger/events.ts';

const page = (over: Partial<PollPage> = {}): PollPage => ({ events: [], cursor: 'c1', truncated: false, hasMore: false, nextPollMs: 1000, ...over });
const ev = (n: number) => ({ eventId: `evt_${n}`, name: 'approval.decided', timestamp: '2026-11-21T12:00:00Z', data: { approvalId: `a${n}`, status: 'approved' } });

test('only the filters that were set are sent', () => {
	assert.deepEqual(argumentsOf({ id: ' a1 ', externalId: '', agentId: undefined }), { id: 'a1' });
});

test('the first poll starts from now and returns nothing', async () => {
	const state: TriggerState = {};
	const seen: (string | null)[] = [];
	const out = await drain(async (c) => (seen.push(c), page({ events: [ev(1)], cursor: 'c5' })), state, 'approval.decided', {});
	assert.deepEqual(out, []);
	assert.deepEqual(seen, [null]);
	assert.equal(state.cursor, 'c5');
});

test('later polls return what happened since, across pages, and keep the cursor', async () => {
	const state: TriggerState = {};
	await drain(async () => page({ cursor: 'c1' }), state, 'approval.decided', {});
	const pages = [page({ events: [ev(1)], cursor: 'c2', hasMore: true }), page({ events: [ev(2)], cursor: 'c3' })];
	const seen: (string | null)[] = [];
	const out = await drain(async (c) => (seen.push(c), pages.shift()!), state, 'approval.decided', {});
	assert.deepEqual(seen, ['c1', 'c2']);
	assert.deepEqual(out.map((o) => o.approvalId), ['a1', 'a2']);
	assert.equal(out[0]!.event, 'approval.decided');
	assert.equal(state.cursor, 'c3');
});

test('changing the event or a filter starts again rather than reusing another cursor', () => {
	const state: TriggerState = { key: JSON.stringify(['approval.decided', {}]), cursor: 'c9' };
	assert.equal(cursorFor(state, 'approval.decided', {}), 'c9');
	assert.equal(cursorFor(state, 'gate.denied', {}), null);
	assert.equal(state.cursor, null);
});
