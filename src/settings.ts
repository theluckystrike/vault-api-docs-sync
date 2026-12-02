import { PluginSettingTab, type App, type Setting, type SettingDefinitionItem } from 'obsidian';
import { helloSettingItems } from './hello/settings';
import {
	proNoticeKind,
	renderProValueCard,
	sponsorsSettingItemsWithWhatPro,
} from './license/github-obsidian';
import type VaultApiDocsSyncPlugin from './main';
import { PLUGIN_ID, PRO_UI } from './pro';

export interface VaultApiDocsSyncSettings {
	specPath: string;
	previousSpecPath: string;
	outputFolder: string;
	tagFilter: string;
	generateBasesCatalog: boolean;
}

export const DEFAULT_SETTINGS: VaultApiDocsSyncSettings = {
	specPath: 'Specs/openapi.json',
	previousSpecPath: '',
	outputFolder: 'API-Docs',
	tagFilter: '',
	generateBasesCatalog: true,
};

export function normalizeSettings(
	raw: Partial<VaultApiDocsSyncSettings> | null | undefined,
): VaultApiDocsSyncSettings {
	const pick = (v: unknown, fallback: string): string =>
		typeof v === 'string' && v.trim() ? v.trim() : fallback;

	return {
		specPath: pick(raw?.specPath, DEFAULT_SETTINGS.specPath),
		previousSpecPath: typeof raw?.previousSpecPath === 'string' ? raw.previousSpecPath.trim() : '',
		outputFolder: pick(raw?.outputFolder, DEFAULT_SETTINGS.outputFolder),
		tagFilter: typeof raw?.tagFilter === 'string' ? raw.tagFilter.trim() : '',
		generateBasesCatalog:
			typeof raw?.generateBasesCatalog === 'boolean'
				? raw.generateBasesCatalog
				: DEFAULT_SETTINGS.generateBasesCatalog,
	};
}

export class VaultApiDocsSyncSettingTab extends PluginSettingTab {
	private plugin: VaultApiDocsSyncPlugin;

	constructor(app: App, plugin: VaultApiDocsSyncPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			...(this.plugin.hello ? helloSettingItems(this.plugin.hello) : []),
			{
				name: 'API spec sync defaults',
				items: [
					{
						name: 'Primary OpenAPI or JSON Schema path',
						desc: 'Vault path to the OpenAPI JSON, YAML, or JSON Schema file to parse.',
						control: { type: 'text', key: 'specPath', placeholder: 'Specs/openapi.json' },
					},
					{
						name: 'Previous spec path (Pro diff)',
						desc: 'Optional older spec path in your vault used to detect breaking changes.',
						control: { type: 'text', key: 'previousSpecPath', placeholder: 'Specs/openapi-v1.json' },
					},
					{
						name: 'Output docs folder',
						desc: 'Vault folder where generated Markdown endpoint notes and Bases catalogs are written.',
						control: { type: 'text', key: 'outputFolder', placeholder: 'API-Docs' },
					},
					{
						name: 'Tag filter',
						desc: 'Optional OpenAPI tag name to restrict parsed endpoints.',
						control: { type: 'text', key: 'tagFilter', placeholder: 'Billing' },
					},
					{
						name: 'Generate Obsidian Bases catalog',
						desc: 'Write an API-Catalog.base file alongside generated endpoint notes.',
						control: { type: 'toggle', key: 'generateBasesCatalog' },
					},
				],
			},
			{
				name: 'Pro catalog value',
				visible: () => !this.plugin.pro || proNoticeKind(this.plugin.pro) === 'pitch',
				render: (setting: Setting) => {
					setting.settingEl.empty();
					renderProValueCard(setting.settingEl, {
						pluginId: PLUGIN_ID,
						surface: 'settings',
						detail: PRO_UI.proSummary,
					});
				},
			},
			...(this.plugin.pro
				? sponsorsSettingItemsWithWhatPro(this.plugin.pro, PRO_UI, () => this.plugin.openWhatPro())
				: []),
		];
	}

	getControlValue(key: string): unknown {
		return (this.plugin.settings as unknown as Record<string, unknown>)[key];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const next: Record<string, unknown> = { ...this.plugin.settings, [key]: value };
		this.plugin.settings = normalizeSettings(next);
		await this.plugin.saveSettings();
	}
}
