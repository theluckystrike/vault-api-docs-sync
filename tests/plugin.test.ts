import { describe, expect, it, vi } from 'vitest';
import { App, type PluginManifest } from 'obsidian';
import VaultApiDocsSyncPlugin from '../src/main';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/settings';
import { MONTHLY_SPONSOR_URL, ONE_TIME_SPONSOR_URL, PRO_UI } from '../src/pro';
import { renderApiDocsReport } from '../src/modal';
import { buildApiDocsSyncReport } from '../src/engine';

const MANIFEST: PluginManifest = {
	id: 'vault-api-docs-sync',
	name: 'Vault API Docs Sync',
	version: '1.0.0',
	minAppVersion: '1.13.4',
	description: 'API docs sync',
	author: 'Michael Lip',
	isDesktopOnly: false,
};

describe('vault-api-docs-sync plugin lifecycle and settings', () => {
	it('normalizes settings and preserves defaults', () => {
		const norm = normalizeSettings({ specPath: ' Specs/v2.json ', generateBasesCatalog: false });
		expect(norm.specPath).toBe('Specs/v2.json');
		expect(norm.outputFolder).toBe(DEFAULT_SETTINGS.outputFolder);
		expect(norm.generateBasesCatalog).toBe(false);
	});

	it('exposes the live native GitHub Sponsors tier URLs and pricing copy', () => {
		expect(ONE_TIME_SPONSOR_URL).toBe(
			'https://github.com/sponsors/theluckystrike/sponsorships?tier_id=690565',
		);
		expect(MONTHLY_SPONSOR_URL).toBe(
			'https://github.com/sponsors/theluckystrike/sponsorships?tier_id=690564',
		);
		expect(PRO_UI.priceText).toContain('$29 once (Tier 2, next $49, final $79) or $9 a month');
	});

	it('loads and unloads cleanly with commands and code block processor registered', async () => {
		const app = new App();
		const plugin = new VaultApiDocsSyncPlugin(app, MANIFEST);
		const cmdSpy = vi.spyOn(plugin, 'addCommand');
		const cbSpy = vi.spyOn(plugin, 'registerMarkdownCodeBlockProcessor');
		await plugin.onload();
		expect(cmdSpy).toHaveBeenCalled();
		expect(cbSpy).toHaveBeenCalledWith('vault-api-docs-sync', expect.any(Function));
		plugin.onunload();
		expect(plugin.pro).toBeNull();
	});

	it('renders KPI cards and HTTP endpoint rows into the DOM', () => {
		const spec = JSON.stringify({
			openapi: '3.0.3',
			info: { title: 'Demo API', version: '1.0.0' },
			paths: {
				'/users': {
					get: { operationId: 'listUsers', summary: 'List users', responses: { '200': {} } },
					post: { operationId: 'createUser', summary: 'Create user', responses: { '201': {} } },
				},
			},
		});
		const report = buildApiDocsSyncReport({ specText: spec });
		const host = document.createElement('div');
		renderApiDocsReport(host, report);
		expect(host.querySelectorAll('.vads-kpi-card').length).toBe(4);
		expect(host.querySelectorAll('.vads-endpoint-row').length).toBe(2);
	});
});
