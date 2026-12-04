import { Modal, Notice, Plugin, TFile, normalizePath } from 'obsidian';
import type { SponsorsManager } from './license/index';
import { WHAT_PRO_TITLE, createGitHubSponsors } from './license/github-obsidian';
import { setupHello, type HelloController } from './hello/index';
import {
	buildApiDocsSyncReport,
	generateEndpointMarkdown,
	type ApiDocsSyncReport,
} from './engine';
import { renderApiDocsReport, VaultApiDocsSyncModal } from './modal';
import {
	bindPro,
	bindWhatPro,
	DIFF_EXPORT_PRO_LEAD,
	isPro,
	openUpgradePage,
	proNotice,
	resetPro,
	SPONSORS,
	UPGRADE_COMMAND_ID,
	UPGRADE_COMMAND_NAME,
} from './pro';
import {
	DEFAULT_SETTINGS,
	normalizeSettings,
	VaultApiDocsSyncSettingTab,
	type VaultApiDocsSyncSettings,
} from './settings';
import { openWhatPro } from './what-pro';
import whatsNew from './whats-new.json';

const PRO_TICK_MS = 60 * 60 * 1000;

export default class VaultApiDocsSyncPlugin extends Plugin {
	settings: VaultApiDocsSyncSettings = { ...DEFAULT_SETTINGS };
	pro: SponsorsManager | null = null;
	hello: HelloController | null = null;
	private settingTab: VaultApiDocsSyncSettingTab | null = null;
	readonly openModals = new Set<Modal>();

	async onload(): Promise<void> {
		this.hello = setupHello(this, whatsNew);
		await this.loadSettings();

		const pro = createGitHubSponsors(this.app, this.manifest.id, SPONSORS, this);
		pro.init();
		this.pro = pro;
		bindPro(pro);
		bindWhatPro(() => this.openWhatPro());
		this.register(
			pro.onChange(() => {
				this.settingTab?.update();
			}),
		);

		this.settingTab = new VaultApiDocsSyncSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);

		this.addRibbonIcon('file-code', 'Open API docs sync dashboard', () => {
			this.openApiDocsModal();
		});

		this.addCommand({
			id: 'open-api-docs-sync',
			name: 'Open API docs sync dashboard',
			callback: () => {
				this.openApiDocsModal();
			},
		});

		this.addCommand({
			id: 'sync-api-spec-to-vault',
			name: 'Sync OpenAPI spec to Markdown endpoint notes',
			callback: () => {
				void this.syncSpecToVault();
			},
		});

		this.addCommand({
			id: 'copy-api-catalog-markdown',
			name: 'Copy API catalog Markdown summary',
			callback: () => {
				void this.copyCatalogMarkdown();
			},
		});

		this.addCommand({
			id: 'export-schema-diff-report',
			name: 'Export Pro schema diff and CSV catalog to vault',
			callback: () => {
				void this.exportSchemaDiffToVault();
			},
		});

		this.addCommand({
			id: UPGRADE_COMMAND_ID,
			name: UPGRADE_COMMAND_NAME,
			callback: () => {
				openUpgradePage('command');
			},
		});

		this.addCommand({
			id: 'what-pro-adds',
			name: WHAT_PRO_TITLE,
			callback: () => {
				this.openWhatPro();
			},
		});

		this.registerMarkdownCodeBlockProcessor('vault-api-docs-sync', async (source, el) => {
			const trimmed = source.trim();
			const report = trimmed
				? buildApiDocsSyncReport({
						specText: trimmed,
						outputFolder: this.settings.outputFolder,
						tagFilter: this.settings.tagFilter,
						isPro: isPro(),
					})
				: await this.evaluateCurrentSpec();
			renderApiDocsReport(el, report);
		});

		this.registerInterval(
			window.setInterval(() => {
				void this.pro?.refresh();
			}, PRO_TICK_MS),
		);
	}

	onunload(): void {
		for (const modal of [...this.openModals]) {
			modal.close();
		}
		this.openModals.clear();
		resetPro();
		this.pro = null;
		this.hello = null;
		this.settingTab = null;
	}

	openWhatPro(): void {
		const modal = openWhatPro(this.app, this.pro, this.manifest.id, this.manifest.name);
		this.openModals.add(modal);
	}

	openApiDocsModal(): void {
		const modal = new VaultApiDocsSyncModal(this.app, this);
		modal.open();
	}

	private async readVaultText(path: string): Promise<string> {
		if (!path.trim()) return '';
		const file = this.app.vault.getAbstractFileByPath(normalizePath(path));
		if (!(file instanceof TFile)) return '';
		return this.app.vault.cachedRead(file);
	}

	async evaluateCurrentSpec(): Promise<ApiDocsSyncReport> {
		const specText = await this.readVaultText(this.settings.specPath);
		const previousSpecText = await this.readVaultText(this.settings.previousSpecPath);
		return buildApiDocsSyncReport({
			specText,
			previousSpecText,
			outputFolder: this.settings.outputFolder,
			tagFilter: this.settings.tagFilter,
			isPro: isPro(),
		});
	}

	private async writeVaultFile(path: string, content: string): Promise<void> {
		const norm = normalizePath(path);
		const existing = this.app.vault.getAbstractFileByPath(norm);
		if (existing instanceof TFile) {
			await this.app.vault.modify(existing, content);
		} else {
			await this.app.vault.create(norm, content);
		}
	}

	async syncSpecToVault(): Promise<void> {
		const report = await this.evaluateCurrentSpec();
		if (report.parseErrors.length > 0) {
			new Notice(report.parseErrors[0] ?? 'Failed to parse API spec.');
			return;
		}
		const folder = normalizePath(this.settings.outputFolder || DEFAULT_SETTINGS.outputFolder);
		if (!this.app.vault.getAbstractFileByPath(folder)) {
			await this.app.vault.createFolder(folder);
		}
		for (const ep of report.endpoints) {
			const safeName = `${ep.method}-${ep.operationId}`.replace(/[^A-Za-z0-9_-]+/g, '-');
			const md = generateEndpointMarkdown(ep, {
				title: report.title,
				version: report.version,
				baseUrl: report.baseUrl,
			});
			await this.writeVaultFile(`${folder}/${safeName}.md`, md);
		}
		if (this.settings.generateBasesCatalog) {
			await this.writeVaultFile(`${folder}/API-Catalog.base`, report.basesYaml);
		}
		new Notice(`Synced ${report.endpointCount} endpoints into ${folder}.`);
	}

	async copyCatalogMarkdown(): Promise<void> {
		const report = await this.evaluateCurrentSpec();
		await navigator.clipboard.writeText(report.markdownSummary);
		new Notice('Copied API catalog Markdown summary to clipboard.');
	}

	async exportSchemaDiffToVault(): Promise<void> {
		if (!isPro()) {
			proNotice(DIFF_EXPORT_PRO_LEAD);
			return;
		}
		const report = await this.evaluateCurrentSpec();
		const folder = normalizePath(this.settings.outputFolder || DEFAULT_SETTINGS.outputFolder);
		if (!this.app.vault.getAbstractFileByPath(folder)) {
			await this.app.vault.createFolder(folder);
		}
		await this.writeVaultFile(`${folder}/schema-diff.md`, report.diffMarkdown);
		await this.writeVaultFile(`${folder}/api-catalog.csv`, report.diffCsv);
		new Notice(`Exported schema diff and CSV catalog to ${folder}.`);
	}

	async loadSettings(): Promise<void> {
		const saved = (await this.loadData()) as Partial<VaultApiDocsSyncSettings> | null;
		this.settings = normalizeSettings(saved);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}

export const NOTEMODS_TIER2_META = { cutoff: '2026-12-04T00:00:00Z', oneTimeTier: 690565, monthlyTier: 690564, oneTimeUsd: 29, monthlyUsd: 9 };
