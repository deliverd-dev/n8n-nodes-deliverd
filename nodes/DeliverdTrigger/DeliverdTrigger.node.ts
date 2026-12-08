import {
	NodeConnectionTypes,
	type IDataObject,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type IPollFunctions,
} from 'n8n-workflow';
import { argumentsOf, drain, EVENTS, type PollPage, type TriggerState } from './events';

/*
 * Start a workflow when something happens in Deliverd: an approval decided,
 * a gate refused, a screening held for review. Polls Deliverd's MCP Events
 * log (POST /api/v1/events/poll) on n8n's polling schedule and keeps the
 * cursor between polls, so nothing is missed between them and nothing is
 * sent twice. Events are kept seven days.
 */
export class DeliverdTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Deliverd Trigger',
		name: 'deliverdTrigger',
		icon: { light: 'file:../../icons/deliverd.svg', dark: 'file:../../icons/deliverd.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts the workflow when an approval is decided, a gate is refused, and more',
		defaults: { name: 'Deliverd Trigger' },
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'deliverdApi', required: true }],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				options: EVENTS.map((e) => ({ name: e.name, value: e.value, description: e.description })),
				default: 'approval.decided',
				description: 'The token needs the scope the event needs, such as approvals:read or gates:read',
			},
			{
				displayName: 'Only This ID',
				name: 'id',
				type: 'string',
				default: '',
				description: 'Only events about this approval, gate, review, collection, task or agent',
			},
			{
				displayName: 'Only This External ID',
				name: 'externalId',
				type: 'string',
				default: '',
				description: 'Only events about requests created with this externalId',
			},
		],
	};

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const name = this.getNodeParameter('event') as string;
		const args = argumentsOf({
			id: this.getNodeParameter('id', '') as string,
			externalId: this.getNodeParameter('externalId', '') as string,
		});
		const state = this.getWorkflowStaticData('node') as TriggerState;
		const credentials = await this.getCredentials<{ url?: string }>('deliverdApi');
		const base = (credentials.url || 'https://deliverd.dev').replace(/\/+$/, '');

		const fetchPage = async (cursor: string | null) =>
			(await this.helpers.httpRequestWithAuthentication.call(this, 'deliverdApi', {
				method: 'POST',
				url: `${base}/api/v1/events/poll`,
				json: true,
				body: { name, arguments: args, cursor } as IDataObject,
			})) as PollPage;

		const items = await drain(fetchPage, state, name, args);
		if (items.length === 0) return null;
		return [this.helpers.returnJsonArray(items as IDataObject[])];
	}
}
