import { Modal, type App } from 'obsidian';
import type { ApiDocsSyncReport } from './engine';
import type VaultApiDocsSyncPlugin from './main';
import { isPro, LARGE_SPEC_PRO_LEAD, proNotice, SCHEMA_DIFF_PRO_LEAD } from './pro';

export function renderApiDocsReport(container: HTMLElement, report: ApiDocsSyncReport): void {
	container.empty();
	const root = container.createDiv({ cls: 'vads-root' });

	const kpis = root.createDiv({ cls: 'vads-kpis' });
	const cards: Array<[string, string]> = [
		['Endpoints', String(report.endpointCount)],
		['Schemas', String(report.schemaCount)],
		['Auth coverage', `${report.authCoveragePercent}%`],
		['Deprecated', String(report.deprecatedCount)],
	];
	for (const [label, value] of cards) {
		const card = kpis.createDiv({ cls: 'vads-kpi-card' });
		card.createDiv({ cls: 'vads-kpi-label', text: label });
		card.createDiv({ cls: 'vads-kpi-value', text: value });
	}

	if (report.parseErrors.length > 0) {
		root.createDiv({ cls: 'vads-error', text: report.parseErrors.join(' ') });
		return;
	}

	if (report.truncated) {
		root.createDiv({
			cls: 'vads-banner',
			text: `Free view ${report.truncatedReason}. Upgrade to NoteMods Pro for 500 endpoints and schema-diff export.`,
		});
	}

	root.createEl('h4', {
		cls: 'vads-section-title',
		text: `${report.title} (${report.version})`,
	});

	const list = root.createDiv({ cls: 'vads-endpoint-list' });
	for (const ep of report.endpoints) {
		const row = list.createDiv({ cls: 'vads-endpoint-row' });
		row.createSpan({
			cls: `vads-method vads-method-${ep.method.toLowerCase()}`,
			text: ep.method,
		});
		row.createSpan({ cls: 'vads-path', text: ep.path });
		row.createSpan({
			cls: 'vads-meta',
			text: `${ep.operationId}${ep.deprecated ? ' [deprecated]' : ''}`,
		});
	}

	if (report.isPro && report.schemaDiff.length > 0) {
		root.createEl('h4', {
			cls: 'vads-section-title',
			text: `Schema diff (${report.breakingChangeCount} breaking)`,
		});
		const diffList = root.createDiv({ cls: 'vads-diff-list' });
		for (const item of report.schemaDiff) {
			const row = diffList.createDiv({ cls: `vads-diff-row vads-diff-${item.severity}` });
			row.createSpan({ cls: 'vads-diff-sev', text: item.severity.toUpperCase() });
			row.createSpan({ text: `${item.target} - ${item.message}` });
		}
	}
}

export class VaultApiDocsSyncModal extends Modal {
	private plugin: VaultApiDocsSyncPlugin;
	private showDiff = false;

	constructor(app: App, plugin: VaultApiDocsSyncPlugin) {
		super(app);
		this.plugin = plugin;
	}

	onOpen(): void {
		this.plugin.openModals.add(this);
		this.modalEl.addClass('vads-modal');
		void this.render();
	}

	onClose(): void {
		this.plugin.openModals.delete(this);
		this.contentEl.empty();
	}

	private async render(): Promise<void> {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h3', { text: 'Vault API Docs Sync' });

		const controls = contentEl.createDiv({ cls: 'vads-controls' });
		const syncBtn = controls.createEl('button', { text: 'Sync Markdown docs' });
		syncBtn.addEventListener('click', () => {
			void this.plugin.syncSpecToVault();
		});

		const diffBtn = controls.createEl('button', {
			text: this.showDiff ? 'Hide schema diff' : 'Schema diff (Pro)',
		});
		diffBtn.addEventListener('click', () => {
			this.showDiff = !this.showDiff;
			if (this.showDiff && !isPro()) {
				proNotice(SCHEMA_DIFF_PRO_LEAD);
				this.showDiff = false;
			}
			void this.render();
		});

		const exportBtn = controls.createEl('button', { text: 'Export diff and CSV (Pro)' });
		exportBtn.addEventListener('click', () => {
			void this.plugin.exportSchemaDiffToVault();
		});

		const report = await this.plugin.evaluateCurrentSpec();
		if (report.truncated && !isPro()) {
			proNotice(LARGE_SPEC_PRO_LEAD);
		}

		const body = contentEl.createDiv();
		renderApiDocsReport(body, report);
	}
}
