import type { App } from 'obsidian';
import type { SponsorsManager } from './license/index';
import {
	showWhatProAdds,
	type WhatProDemoFeature,
	type WhatProModal,
} from './license/github-obsidian';
import { buildApiDocsSyncReport } from './engine';
import { PRO_UI, SPONSORS } from './pro';
import { PRO_FEATURES } from './pro-features';

const PREV_SPEC = JSON.stringify({
	openapi: '3.0.3',
	info: { title: 'Payments API', version: '1.0.0' },
	paths: {
		'/v1/charges': {
			get: { operationId: 'listCharges', summary: 'List charges', tags: ['Charges'], responses: { '200': {} } },
			delete: { operationId: 'voidCharge', summary: 'Void charge', tags: ['Charges'], responses: { '204': {} } },
		},
	},
});

const CURR_SPEC = JSON.stringify({
	openapi: '3.0.3',
	info: { title: 'Payments API', version: '2.0.0' },
	paths: {
		'/v1/charges': {
			get: {
				operationId: 'listCharges',
				summary: 'List charges',
				tags: ['Charges'],
				parameters: [{ name: 'currency', in: 'query', required: true, schema: { type: 'string' } }],
				responses: { '200': {} },
			},
		},
	},
});

function demoText(el: HTMLElement, label: string, body: string): void {
	el.createEl('p', { text: label, cls: 'setting-item-description' });
	el.createEl('pre', { text: body });
}

const DEMOS: Record<string, WhatProDemoFeature['demo']> = {
	'large-openapi-specs': (el) => {
		demoText(
			el,
			'Sync full microservice and public OpenAPI specifications up to 500 endpoints.',
			'Free cap: 25 endpoints | Pro cap: 500 endpoints per spec',
		);
	},
	'breaking-schema-diff': (el) => {
		const report = buildApiDocsSyncReport({
			specText: CURR_SPEC,
			previousSpecText: PREV_SPEC,
			isPro: true,
		});
		const lines = report.schemaDiff.map((d) => `[${d.severity}] ${d.target}: ${d.message}`);
		demoText(el, 'Automatic breaking-change detection across spec versions.', lines.join('\n'));
	},
	'schema-diff-export': (el) => {
		const report = buildApiDocsSyncReport({
			specText: CURR_SPEC,
			previousSpecText: PREV_SPEC,
			isPro: true,
		});
		demoText(el, 'RFC-4180 CSV endpoint catalog ready for vault export.', report.diffCsv);
	},
};

export function whatProFeatures(): WhatProDemoFeature[] {
	return PRO_FEATURES.map((f) => ({
		...f,
		demo: DEMOS[f.id] ?? ((el: HTMLElement) => void el.createEl('p', { text: f.line })),
	}));
}

export function openWhatPro(
	app: App,
	pro: SponsorsManager | null,
	pluginId: string,
	pluginName: string,
): WhatProModal {
	return showWhatProAdds(
		app,
		pro,
		{
			pluginId,
			pluginName,
			features: whatProFeatures(),
			priceText: PRO_UI.priceText,
		},
		SPONSORS,
	);
}
