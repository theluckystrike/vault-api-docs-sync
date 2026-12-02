import type { WhatProFeature } from './license/github-obsidian';

export const PRO_FEATURES: WhatProFeature[] = [
	{
		id: 'large-openapi-specs',
		line: 'Parse and sync up to 500 endpoints per OpenAPI spec instead of the 25-endpoint free cap.',
		gate: {
			file: 'src/modal.ts',
			text: 'if (report.truncated && !isPro()) { proNotice(LARGE_SPEC_PRO_LEAD); }',
		},
	},
	{
		id: 'breaking-schema-diff',
		line: 'Compare two OpenAPI or JSON Schema specs to flag removed endpoints, new required parameters, and type breaks.',
		gate: {
			file: 'src/modal.ts',
			text: 'if (this.showDiff && !isPro()) { proNotice(SCHEMA_DIFF_PRO_LEAD); }',
		},
	},
	{
		id: 'schema-diff-export',
		line: 'Write Markdown schema-diff changelogs and RFC-4180 CSV endpoint inventories directly into your vault.',
		gate: {
			file: 'src/main.ts',
			text: 'if (!isPro()) { proNotice(DIFF_EXPORT_PRO_LEAD); return; }',
		},
	},
];
