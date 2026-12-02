import { describe, expect, it } from 'vitest';
import {
	buildApiDocsSyncReport,
	computeSchemaDiff,
	FREE_MAX_ENDPOINTS,
	generateBasesCatalogYaml,
	generateEndpointMarkdown,
	parseApiSpec,
} from '../src/engine';

const SAMPLE_OPENAPI_V1 = JSON.stringify({
	openapi: '3.0.3',
	info: { title: 'Billing API', version: '1.0.0' },
	servers: [{ url: 'https://api.example.com/v1' }],
	security: [{ bearerAuth: [] }],
	paths: {
		'/invoices': {
			get: {
				operationId: 'listInvoices',
				summary: 'List invoices for a workspace',
				tags: ['Billing'],
				parameters: [
					{ name: 'limit', in: 'query', required: false, schema: { type: 'integer' }, description: 'Max rows' },
				],
				responses: { '200': { description: 'OK' }, '401': { description: 'Unauthorized' } },
			},
			post: {
				operationId: 'createInvoice',
				summary: 'Create a new invoice',
				tags: ['Billing'],
				requestBody: {
					content: {
						'application/json': {
							schema: {
								type: 'object',
								properties: { customer_id: { type: 'string' }, amount_cents: { type: 'integer' } },
							},
						},
					},
				},
				responses: { '201': { description: 'Created' } },
			},
		},
		'/health': {
			get: {
				operationId: 'getHealth',
				summary: 'Public health probe',
				tags: ['System'],
				security: [],
				responses: { '200': { description: 'Healthy' } },
			},
		},
	},
	components: {
		schemas: {
			Invoice: {
				type: 'object',
				required: ['id', 'amount_cents'],
				properties: {
					id: { type: 'string' },
					amount_cents: { type: 'integer' },
					notes: { type: 'string' },
				},
			},
		},
	},
});

const SAMPLE_OPENAPI_V2 = JSON.stringify({
	openapi: '3.0.3',
	info: { title: 'Billing API', version: '2.0.0' },
	servers: [{ url: 'https://api.example.com/v2' }],
	security: [{ bearerAuth: [] }],
	paths: {
		'/invoices': {
			get: {
				operationId: 'listInvoices',
				summary: 'List invoices for a workspace',
				tags: ['Billing'],
				deprecated: true,
				parameters: [
					{ name: 'limit', in: 'query', required: true, schema: { type: 'integer' } },
					{ name: 'tenant_id', in: 'header', required: true, schema: { type: 'string' } },
				],
				responses: { '200': { description: 'OK' } },
			},
		},
		'/subscriptions': {
			get: {
				operationId: 'listSubscriptions',
				summary: 'List active subscriptions',
				tags: ['Billing'],
				responses: { '200': { description: 'OK' } },
			},
		},
	},
	components: {
		schemas: {
			Invoice: {
				type: 'object',
				required: ['id', 'amount_cents', 'currency'],
				properties: {
					id: { type: 'string' },
					amount_cents: { type: 'string' },
					currency: { type: 'string' },
				},
			},
		},
	},
});

describe('vault-api-docs-sync engine', () => {
	it('parses OpenAPI 3.x metadata, endpoints, parameters, request fields, and schemas', () => {
		const parsed = parseApiSpec(SAMPLE_OPENAPI_V1);
		expect(parsed.format).toBe('openapi-3');
		expect(parsed.title).toBe('Billing API');
		expect(parsed.version).toBe('1.0.0');
		expect(parsed.baseUrl).toBe('https://api.example.com/v1');
		expect(parsed.endpoints).toHaveLength(3);
		expect(parsed.schemas).toHaveLength(1);
		expect(parsed.schemas[0].requiredFields).toEqual(['amount_cents', 'id']);
	});

	it('respects per-operation empty security override vs global security', () => {
		const parsed = parseApiSpec(SAMPLE_OPENAPI_V1);
		const health = parsed.endpoints.find((e) => e.path === '/health');
		const list = parsed.endpoints.find((e) => e.operationId === 'listInvoices');
		expect(health?.authRequired).toBe(false);
		expect(list?.authRequired).toBe(true);
	});

	it('extracts JSON request body property names cleanly', () => {
		const parsed = parseApiSpec(SAMPLE_OPENAPI_V1);
		const create = parsed.endpoints.find((e) => e.operationId === 'createInvoice');
		expect(create?.requestBodyFields).toEqual(['amount_cents', 'customer_id']);
	});

	it('parses Swagger 2.0 JSON specs including host and basePath', () => {
		const swagger = JSON.stringify({
			swagger: '2.0',
			info: { title: 'Legacy Orders', version: '1.2.0' },
			host: 'orders.example.com',
			basePath: '/api',
			paths: { '/orders': { get: { summary: 'Get orders', responses: { '200': {} } } } },
			definitions: { Order: { type: 'object', properties: { id: { type: 'string' } } } },
		});
		const parsed = parseApiSpec(swagger);
		expect(parsed.format).toBe('swagger-2');
		expect(parsed.baseUrl).toBe('https://orders.example.com/api');
		expect(parsed.endpoints).toHaveLength(1);
		expect(parsed.schemas[0].name).toBe('Order');
	});

	it('parses standalone JSON Schema documents into schema models', () => {
		const schema = JSON.stringify({
			$schema: 'https://json-schema.org/draft/2020-12/schema',
			title: 'WebhookEvent',
			type: 'object',
			required: ['event_id', 'type'],
			properties: {
				event_id: { type: 'string' },
				type: { type: 'string' },
				tags: { type: 'array', items: { type: 'string' } },
			},
		});
		const parsed = parseApiSpec(schema);
		expect(parsed.format).toBe('json-schema');
		expect(parsed.schemas).toHaveLength(1);
		expect(parsed.schemas[0].properties.tags).toBe('string[]');
	});

	it('parses lightweight OpenAPI YAML specs without external YAML dependencies', () => {
		const yaml = `
openapi: 3.1.0
info:
  title: Notes API
  version: 0.9.0
paths:
  /notes:
    get:
      operationId: listNotes
      summary: List vault notes
      deprecated: false
`;
		const parsed = parseApiSpec(yaml);
		expect(parsed.format).toBe('openapi-3');
		expect(parsed.title).toBe('Notes API');
		expect(parsed.endpoints).toHaveLength(1);
		expect(parsed.endpoints[0].operationId).toBe('listNotes');
	});

	it('returns clean parseErrors on empty or malformed JSON input', () => {
		expect(parseApiSpec('').parseErrors.length).toBeGreaterThan(0);
		expect(parseApiSpec('{ broken json').parseErrors[0]).toContain('Invalid JSON');
	});

	it('generates structured Markdown endpoint note with YAML frontmatter and tables', () => {
		const parsed = parseApiSpec(SAMPLE_OPENAPI_V1);
		const ep = parsed.endpoints.find((e) => e.operationId === 'listInvoices');
		expect(ep).toBeDefined();
		const md = generateEndpointMarkdown(ep!, {
			title: parsed.title,
			version: parsed.version,
			baseUrl: parsed.baseUrl,
		});
		expect(md).toContain('type: api-endpoint');
		expect(md).toContain('method: GET');
		expect(md).toContain('| limit | query | integer | No | Max rows |');
		expect(md).toContain('## Responses');
	});

	it('generates a valid Obsidian Bases .base YAML catalog for the output folder', () => {
		const yaml = generateBasesCatalogYaml('Engineering/API-Docs', 'Billing API');
		expect(yaml).toContain('file.inFolder("Engineering/API-Docs")');
		expect(yaml).toContain('type == "api-endpoint"');
		expect(yaml).toContain('Billing API Catalog');
	});

	it('filters endpoints by OpenAPI tag when tagFilter is provided', () => {
		const report = buildApiDocsSyncReport({ specText: SAMPLE_OPENAPI_V1, tagFilter: 'System' });
		expect(report.endpointCount).toBe(1);
		expect(report.endpoints[0].path).toBe('/health');
	});

	it('computes HTTP method distribution and auth coverage percentage', () => {
		const report = buildApiDocsSyncReport({ specText: SAMPLE_OPENAPI_V1 });
		expect(report.methodCounts).toEqual({ GET: 2, POST: 1 });
		expect(report.authCoveragePercent).toBe(66.7);
	});

	it('enforces Free 25-endpoint cap and marks truncated true', () => {
		const paths: Record<string, unknown> = {};
		for (let i = 0; i < FREE_MAX_ENDPOINTS + 6; i += 1) {
			paths[`/items/${i}`] = { get: { operationId: `getItem${i}`, summary: `Item ${i}`, responses: { '200': {} } } };
		}
		const bigSpec = JSON.stringify({ openapi: '3.0.0', info: { title: 'Big API', version: '1.0.0' }, paths });
		const report = buildApiDocsSyncReport({ specText: bigSpec, isPro: false });
		expect(report.truncated).toBe(true);
		expect(report.endpointCount).toBe(FREE_MAX_ENDPOINTS);
		expect(report.totalEndpointsScanned).toBe(FREE_MAX_ENDPOINTS + 6);
		expect(report.diffMarkdown).toBe('');
		expect(report.diffCsv).toBe('');
	});

	it('keeps Pro schema diff empty on Free even when previousSpecText is passed', () => {
		const report = buildApiDocsSyncReport({
			specText: SAMPLE_OPENAPI_V2,
			previousSpecText: SAMPLE_OPENAPI_V1,
			isPro: false,
		});
		expect(report.schemaDiff).toHaveLength(0);
		expect(report.breakingChangeCount).toBe(0);
		expect(report.diffMarkdown).toBe('');
	});

	it('detects removed endpoints, newly required parameters, and deprecations in schema diff', () => {
		const prev = parseApiSpec(SAMPLE_OPENAPI_V1);
		const curr = parseApiSpec(SAMPLE_OPENAPI_V2);
		const diffs = computeSchemaDiff(prev, curr);
		expect(diffs.some((d) => d.severity === 'breaking' && d.target === 'POST /invoices')).toBe(true);
		expect(diffs.some((d) => d.severity === 'breaking' && d.target === 'GET /health')).toBe(true);
		expect(diffs.some((d) => d.severity === 'breaking' && d.target.includes('tenant_id'))).toBe(true);
		expect(diffs.some((d) => d.severity === 'breaking' && d.target.includes('limit'))).toBe(true);
		expect(diffs.some((d) => d.severity === 'warning' && d.target === 'GET /invoices')).toBe(true);
		expect(diffs.some((d) => d.severity === 'non-breaking' && d.target === 'GET /subscriptions')).toBe(true);
	});

	it('detects removed schema properties, type changes, and new required fields', () => {
		const prev = parseApiSpec(SAMPLE_OPENAPI_V1);
		const curr = parseApiSpec(SAMPLE_OPENAPI_V2);
		const diffs = computeSchemaDiff(prev, curr);
		expect(diffs.some((d) => d.severity === 'breaking' && d.target === 'Invoice.notes')).toBe(true);
		expect(diffs.some((d) => d.severity === 'breaking' && d.target === 'Invoice.amount_cents')).toBe(true);
		expect(diffs.some((d) => d.severity === 'breaking' && d.target === 'Invoice.currency')).toBe(true);
	});

	it('emits Pro diffMarkdown and RFC-4180 CSV endpoint catalog when isPro is true', () => {
		const report = buildApiDocsSyncReport({
			specText: SAMPLE_OPENAPI_V2,
			previousSpecText: SAMPLE_OPENAPI_V1,
			isPro: true,
		});
		expect(report.breakingChangeCount).toBeGreaterThanOrEqual(7);
		expect(report.diffMarkdown).toContain('# Schema Diff Report for Billing API');
		expect(report.diffCsv).toContain('method,path,operation_id,tags,auth_required,deprecated');
		expect(report.diffCsv).toContain('GET,/invoices,listInvoices');
	});

	it('detects newly enforced auth on an existing endpoint as breaking', () => {
		const v1 = parseApiSpec(JSON.stringify({
			openapi: '3.0.0',
			info: { title: 'A', version: '1' },
			paths: { '/ping': { get: { responses: { '200': {} } } } },
		}));
		const v2 = parseApiSpec(JSON.stringify({
			openapi: '3.0.0',
			info: { title: 'A', version: '2' },
			security: [{ apiKey: [] }],
			paths: { '/ping': { get: { responses: { '200': {} } } } },
		}));
		const diffs = computeSchemaDiff(v1, v2);
		expect(diffs.some((d) => d.severity === 'breaking' && d.message.includes('authentication'))).toBe(true);
	});

	it('detects removed top-level schema as breaking', () => {
		const v1 = parseApiSpec(JSON.stringify({
			openapi: '3.0.0',
			info: { title: 'A', version: '1' },
			components: { schemas: { User: { type: 'object', properties: { id: { type: 'string' } } } } },
		}));
		const v2 = parseApiSpec(JSON.stringify({
			openapi: '3.0.0',
			info: { title: 'A', version: '2' },
			components: { schemas: {} },
		}));
		const diffs = computeSchemaDiff(v1, v2);
		expect(diffs.some((d) => d.severity === 'breaking' && d.target === 'User')).toBe(true);
	});

	it('handles $ref parameter schema types cleanly', () => {
		const spec = JSON.stringify({
			openapi: '3.0.0',
			info: { title: 'Ref API', version: '1.0.0' },
			paths: {
				'/users/{id}': {
					parameters: [{ name: 'id', in: 'path', required: true, schema: { $ref: '#/components/schemas/UserId' } }],
					get: { operationId: 'getUser', responses: { '200': {} } },
				},
			},
		});
		const parsed = parseApiSpec(spec);
		expect(parsed.endpoints[0].parameters[0].type).toBe('UserId');
	});

	it('allows up to 500 endpoints on Pro without truncation', () => {
		const paths: Record<string, unknown> = {};
		for (let i = 0; i < 40; i += 1) {
			paths[`/r/${i}`] = { get: { operationId: `r${i}`, responses: { '200': {} } } };
		}
		const spec = JSON.stringify({ openapi: '3.0.0', info: { title: 'Large API', version: '1.0.0' }, paths });
		const report = buildApiDocsSyncReport({ specText: spec, isPro: true });
		expect(report.truncated).toBe(false);
		expect(report.endpointCount).toBe(40);
	});
});
