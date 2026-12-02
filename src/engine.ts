export const FREE_MAX_ENDPOINTS = 25;
export const PRO_MAX_ENDPOINTS = 500;

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'HEAD';
export type DiffSeverity = 'breaking' | 'warning' | 'non-breaking';

export interface ApiParameter {
	name: string;
	location: string;
	required: boolean;
	type: string;
	description: string;
}

export interface ApiEndpoint {
	id: string;
	method: HttpMethod;
	path: string;
	operationId: string;
	summary: string;
	tags: string[];
	deprecated: boolean;
	authRequired: boolean;
	parameters: ApiParameter[];
	requestBodyFields: string[];
	responseCodes: string[];
}

export interface ApiSchemaModel {
	name: string;
	requiredFields: string[];
	properties: Record<string, string>;
}

export interface ParsedApiSpec {
	format: 'openapi-3' | 'swagger-2' | 'json-schema' | 'unknown';
	title: string;
	version: string;
	baseUrl: string;
	endpoints: ApiEndpoint[];
	schemas: ApiSchemaModel[];
	parseErrors: string[];
}

export interface SchemaDiffItem {
	severity: DiffSeverity;
	category: 'endpoint' | 'parameter' | 'schema';
	target: string;
	message: string;
}

export interface ApiDocsSyncInput {
	specText: string;
	previousSpecText?: string;
	outputFolder?: string;
	tagFilter?: string;
	isPro?: boolean;
}

export interface ApiDocsSyncReport {
	format: ParsedApiSpec['format'];
	title: string;
	version: string;
	baseUrl: string;
	isPro: boolean;
	truncated: boolean;
	truncatedReason: string;
	totalEndpointsScanned: number;
	endpointCount: number;
	schemaCount: number;
	deprecatedCount: number;
	authCoveragePercent: number;
	methodCounts: Record<string, number>;
	tagCounts: Record<string, number>;
	endpoints: ApiEndpoint[];
	schemas: ApiSchemaModel[];
	parseErrors: string[];
	basesYaml: string;
	markdownSummary: string;
	schemaDiff: SchemaDiffItem[];
	breakingChangeCount: number;
	diffMarkdown: string;
	diffCsv: string;
}

const HTTP_METHODS = new Set<string>(['get', 'post', 'put', 'patch', 'delete', 'options', 'head']);

function asRecord(v: unknown): Record<string, unknown> | null {
	return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function asStr(v: unknown, fallback = ''): string {
	return typeof v === 'string' && v.trim() ? v.trim() : fallback;
}

function slugify(s: string): string {
	return s
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '') || 'endpoint';
}

function escapeCsv(v: string | number | boolean): string {
	const s = String(v);
	if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
		return `"${s.replace(/"/g, '""')}"`;
	}
	return s;
}

function extractSchemaType(schemaObj: Record<string, unknown> | null): string {
	if (!schemaObj) return 'any';
	if (typeof schemaObj.$ref === 'string') {
		return schemaObj.$ref.split('/').pop() ?? 'ref';
	}
	if (typeof schemaObj.type === 'string') {
		if (schemaObj.type === 'array') {
			const items = asRecord(schemaObj.items);
			return `${extractSchemaType(items)}[]`;
		}
		return schemaObj.type;
	}
	return 'object';
}

function parseLightweightOpenApiYaml(yamlText: string): Record<string, unknown> | null {
	const lines = yamlText.split(/\r?\n/);
	let title = 'Untitled API';
	let version = '1.0.0';
	let openapi = '';
	const paths: Record<string, Record<string, unknown>> = {};
	let currentPath = '';
	let currentMethod = '';

	for (const rawLine of lines) {
		const line = rawLine.replace(/\t/g, '  ');
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;
		const indent = line.length - line.trimStart().length;

		if (indent === 0 && trimmed.startsWith('openapi:')) {
			openapi = trimmed.slice('openapi:'.length).trim().replace(/^["']|["']$/g, '');
		} else if (trimmed.startsWith('title:') && indent <= 4) {
			title = trimmed.slice('title:'.length).trim().replace(/^["']|["']$/g, '');
		} else if (trimmed.startsWith('version:') && indent <= 4) {
			version = trimmed.slice('version:'.length).trim().replace(/^["']|["']$/g, '');
		} else if (indent === 2 && trimmed.startsWith('/') && trimmed.endsWith(':')) {
			currentPath = trimmed.slice(0, -1).replace(/^["']|["']$/g, '');
			paths[currentPath] = paths[currentPath] ?? {};
			currentMethod = '';
		} else if (indent === 4 && currentPath && trimmed.endsWith(':')) {
			const m = trimmed.slice(0, -1).toLowerCase();
			if (HTTP_METHODS.has(m)) {
				currentMethod = m;
				const pathObj = paths[currentPath];
				if (pathObj) pathObj[currentMethod] = { summary: '', tags: [], responses: { '200': { description: 'OK' } } };
			}
		} else if (indent >= 6 && currentPath && currentMethod) {
			const op = paths[currentPath]?.[currentMethod] as Record<string, unknown> | undefined;
			if (!op) continue;
			if (trimmed.startsWith('summary:')) {
				op.summary = trimmed.slice('summary:'.length).trim().replace(/^["']|["']$/g, '');
			} else if (trimmed.startsWith('operationId:')) {
				op.operationId = trimmed.slice('operationId:'.length).trim().replace(/^["']|["']$/g, '');
			} else if (trimmed.startsWith('deprecated:')) {
				op.deprecated = trimmed.slice('deprecated:'.length).trim().toLowerCase() === 'true';
			}
		}
	}

	if (!openapi && Object.keys(paths).length === 0) return null;
	return {
		openapi: openapi || '3.0.0',
		info: { title, version },
		paths,
	};
}

export function parseApiSpec(specText: string): ParsedApiSpec {
	const empty: ParsedApiSpec = {
		format: 'unknown',
		title: 'Untitled API',
		version: '1.0.0',
		baseUrl: '',
		endpoints: [],
		schemas: [],
		parseErrors: [],
	};
	const trimmed = (specText ?? '').trim();
	if (!trimmed) {
		empty.parseErrors.push('Spec input is empty.');
		return empty;
	}

	let doc: Record<string, unknown> | null = null;
	if (trimmed.startsWith('{')) {
		try {
			doc = asRecord(JSON.parse(trimmed));
		} catch (err) {
			empty.parseErrors.push(`Invalid JSON spec: ${err instanceof Error ? err.message : String(err)}`);
			return empty;
		}
	} else {
		doc = parseLightweightOpenApiYaml(trimmed);
		if (!doc) {
			empty.parseErrors.push('Unsupported spec format. Supply OpenAPI JSON, JSON Schema, or OpenAPI YAML.');
			return empty;
		}
	}

	if (!doc) {
		empty.parseErrors.push('Spec root must be a JSON object.');
		return empty;
	}

	const isOpenApi3 = typeof doc.openapi === 'string';
	const isSwagger2 = typeof doc.swagger === 'string';
	const isJsonSchema = !isOpenApi3 && !isSwagger2 && (typeof doc.$schema === 'string' || doc.properties !== undefined || doc.$defs !== undefined || doc.definitions !== undefined);

	const info = asRecord(doc.info);
	const title = asStr(info?.title ?? doc.title, 'Untitled API');
	const version = asStr(info?.version, '1.0.0');

	let baseUrl = '';
	if (isOpenApi3 && Array.isArray(doc.servers) && doc.servers.length > 0) {
		baseUrl = asStr(asRecord(doc.servers[0])?.url);
	} else if (isSwagger2) {
		const host = asStr(doc.host);
		const bp = asStr(doc.basePath);
		if (host) baseUrl = `https://${host}${bp}`;
	}

	const globalAuth = Array.isArray(doc.security) && doc.security.length > 0;
	const endpoints: ApiEndpoint[] = [];
	const pathsObj = asRecord(doc.paths);

	if (pathsObj) {
		for (const [pathKey, rawItem] of Object.entries(pathsObj)) {
			const pathItem = asRecord(rawItem);
			if (!pathItem) continue;
			const pathParams: unknown[] = Array.isArray(pathItem.parameters) ? (pathItem.parameters as unknown[]) : [];

			for (const [methodKey, rawOp] of Object.entries(pathItem)) {
				const lowerMethod = methodKey.toLowerCase();
				if (!HTTP_METHODS.has(lowerMethod)) continue;
				const op = asRecord(rawOp);
				if (!op) continue;

				const method = lowerMethod.toUpperCase() as HttpMethod;
				const operationId = asStr(op.operationId, `${lowerMethod}_${slugify(pathKey)}`);
				const summary = asStr(op.summary ?? op.description, `${method} ${pathKey}`);
				const tags = Array.isArray(op.tags)
					? op.tags.map((t) => String(t).trim()).filter(Boolean)
					: ['untagged'];
				const deprecated = Boolean(op.deprecated);
				const opSecurity = op.security;
				const authRequired = Array.isArray(opSecurity) ? opSecurity.length > 0 : globalAuth;

				const opParams: unknown[] = Array.isArray(op.parameters) ? (op.parameters as unknown[]) : [];
				const combinedParams: unknown[] = [...pathParams, ...opParams];
				const parameters: ApiParameter[] = [];
				for (const rawParam of combinedParams) {
					const p = asRecord(rawParam);
					if (!p) continue;
					const name = asStr(p.name);
					if (!name) continue;
					parameters.push({
						name,
						location: asStr(p.in, 'query'),
						required: Boolean(p.required),
						type: extractSchemaType(asRecord(p.schema) ?? p),
						description: asStr(p.description),
					});
				}

				const requestBodyFields: string[] = [];
				const reqBody = asRecord(op.requestBody);
				const reqContent = asRecord(reqBody?.content);
				const jsonMedia = asRecord(reqContent?.['application/json']);
				const reqSchema = asRecord(jsonMedia?.schema);
				const reqProps = asRecord(reqSchema?.properties);
				if (reqProps) {
					requestBodyFields.push(...Object.keys(reqProps).sort());
				}

				const responsesObj = asRecord(op.responses);
				const responseCodes = responsesObj ? Object.keys(responsesObj).sort() : ['200'];

				endpoints.push({
					id: `${method} ${pathKey}`,
					method,
					path: pathKey,
					operationId,
					summary,
					tags,
					deprecated,
					authRequired,
					parameters,
					requestBodyFields,
					responseCodes,
				});
			}
		}
	}

	endpoints.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));

	const schemas: ApiSchemaModel[] = [];
	const extractSchemaMap = (rawSchemas: Record<string, unknown> | null): void => {
		if (!rawSchemas) return;
		for (const [name, rawDef] of Object.entries(rawSchemas)) {
			const def = asRecord(rawDef);
			if (!def) continue;
			const propsObj = asRecord(def.properties);
			const properties: Record<string, string> = {};
			if (propsObj) {
				for (const [pk, pv] of Object.entries(propsObj)) {
					properties[pk] = extractSchemaType(asRecord(pv));
				}
			}
			const requiredFields = Array.isArray(def.required)
				? def.required.map((r) => String(r)).sort()
				: [];
			schemas.push({ name, requiredFields, properties });
		}
	};

	const components = asRecord(doc.components);
	extractSchemaMap(asRecord(components?.schemas));
	extractSchemaMap(asRecord(doc.definitions));
	extractSchemaMap(asRecord(doc.$defs));

	if (isJsonSchema && asRecord(doc.properties)) {
		extractSchemaMap({ [title]: doc });
	}

	schemas.sort((a, b) => a.name.localeCompare(b.name));

	return {
		format: isOpenApi3 ? 'openapi-3' : isSwagger2 ? 'swagger-2' : isJsonSchema ? 'json-schema' : 'unknown',
		title,
		version,
		baseUrl,
		endpoints,
		schemas,
		parseErrors: [],
	};
}

export function generateEndpointMarkdown(
	endpoint: ApiEndpoint,
	meta: { title: string; version: string; baseUrl: string },
): string {
	const tagsYaml = endpoint.tags.map((t) => `"${t}"`).join(', ');
	const codesYaml = endpoint.responseCodes.map((c) => `"${c}"`).join(', ');
	const lines: string[] = [
		'---',
		'type: api-endpoint',
		`api_title: "${meta.title.replace(/"/g, '')}"`,
		`api_version: "${meta.version}"`,
		`method: ${endpoint.method}`,
		`path: "${endpoint.path}"`,
		`operation_id: "${endpoint.operationId}"`,
		`deprecated: ${endpoint.deprecated}`,
		`auth_required: ${endpoint.authRequired}`,
		`tags: [${tagsYaml}]`,
		`response_codes: [${codesYaml}]`,
		'---',
		'',
		`# ${endpoint.method} ${endpoint.path}`,
		'',
		endpoint.summary,
		'',
		`- Operation ID: \`${endpoint.operationId}\``,
		`- Auth required: ${endpoint.authRequired ? 'Yes' : 'No'}`,
		`- Deprecated: ${endpoint.deprecated ? 'Yes' : 'No'}`,
	];

	if (meta.baseUrl) {
		lines.push(`- Base URL: \`${meta.baseUrl}\``);
	}

	if (endpoint.parameters.length > 0) {
		lines.push('', '## Parameters', '', '| Name | In | Type | Required | Description |', '| --- | --- | --- | --- | --- |');
		for (const p of endpoint.parameters) {
			lines.push(`| ${p.name} | ${p.location} | ${p.type} | ${p.required ? 'Yes' : 'No'} | ${p.description} |`);
		}
	}

	if (endpoint.requestBodyFields.length > 0) {
		lines.push('', '## Request body fields', '');
		for (const field of endpoint.requestBodyFields) {
			lines.push(`- \`${field}\``);
		}
	}

	lines.push('', '## Responses', '');
	for (const code of endpoint.responseCodes) {
		lines.push(`- \`${code}\``);
	}

	return lines.join('\n');
}

export function generateBasesCatalogYaml(outputFolder: string, apiTitle: string): string {
	const cleanFolder = (outputFolder || 'API-Docs').replace(/^\/+|\/+$/g, '');
	return [
		'filters:',
		'  and:',
		`    - file.inFolder("${cleanFolder}")`,
		'    - type == "api-endpoint"',
		'views:',
		'  - type: table',
		`    name: "${apiTitle.replace(/"/g, '')} Catalog"`,
		'    order:',
		'      - method',
		'      - path',
		'      - operation_id',
		'      - auth_required',
		'      - deprecated',
		'      - api_version',
	].join('\n');
}

export function computeSchemaDiff(previous: ParsedApiSpec, current: ParsedApiSpec): SchemaDiffItem[] {
	const diffs: SchemaDiffItem[] = [];
	const prevEpMap = new Map(previous.endpoints.map((e) => [e.id, e]));
	const currEpMap = new Map(current.endpoints.map((e) => [e.id, e]));

	for (const [id, prevEp] of prevEpMap.entries()) {
		const currEp = currEpMap.get(id);
		if (!currEp) {
			diffs.push({
				severity: 'breaking',
				category: 'endpoint',
				target: id,
				message: `Removed endpoint ${id}.`,
			});
			continue;
		}
		if (!prevEp.deprecated && currEp.deprecated) {
			diffs.push({
				severity: 'warning',
				category: 'endpoint',
				target: id,
				message: `Deprecated endpoint ${id}.`,
			});
		}
		if (!prevEp.authRequired && currEp.authRequired) {
			diffs.push({
				severity: 'breaking',
				category: 'endpoint',
				target: id,
				message: `Endpoint ${id} now requires authentication.`,
			});
		}
		const prevParamMap = new Map(prevEp.parameters.map((p) => [p.name, p]));
		for (const currP of currEp.parameters) {
			const prevP = prevParamMap.get(currP.name);
			if (!prevP && currP.required) {
				diffs.push({
					severity: 'breaking',
					category: 'parameter',
					target: `${id} (${currP.name})`,
					message: `Added required parameter ${currP.name} in ${currP.location}.`,
				});
			} else if (prevP && !prevP.required && currP.required) {
				diffs.push({
					severity: 'breaking',
					category: 'parameter',
					target: `${id} (${currP.name})`,
					message: `Parameter ${currP.name} changed from optional to required.`,
				});
			}
		}
	}

	for (const [id] of currEpMap.entries()) {
		if (!prevEpMap.has(id)) {
			diffs.push({
				severity: 'non-breaking',
				category: 'endpoint',
				target: id,
				message: `Added endpoint ${id}.`,
			});
		}
	}

	const prevSchemaMap = new Map(previous.schemas.map((s) => [s.name, s]));
	const currSchemaMap = new Map(current.schemas.map((s) => [s.name, s]));

	for (const [name, prevS] of prevSchemaMap.entries()) {
		const currS = currSchemaMap.get(name);
		if (!currS) {
			diffs.push({
				severity: 'breaking',
				category: 'schema',
				target: name,
				message: `Removed schema ${name}.`,
			});
			continue;
		}
		for (const [prop, prevType] of Object.entries(prevS.properties)) {
			const currType = currS.properties[prop];
			if (!currType) {
				diffs.push({
					severity: 'breaking',
					category: 'schema',
					target: `${name}.${prop}`,
					message: `Removed property ${prop} from schema ${name}.`,
				});
			} else if (currType !== prevType) {
				diffs.push({
					severity: 'breaking',
					category: 'schema',
					target: `${name}.${prop}`,
					message: `Changed property ${prop} type from ${prevType} to ${currType}.`,
				});
			}
		}
		for (const prop of Object.keys(currS.properties)) {
			if (!(prop in prevS.properties)) {
				const isReq = currS.requiredFields.includes(prop);
				diffs.push({
					severity: isReq ? 'breaking' : 'non-breaking',
					category: 'schema',
					target: `${name}.${prop}`,
					message: `Added ${isReq ? 'required' : 'optional'} property ${prop} to schema ${name}.`,
				});
			}
		}
	}

	const order: Record<DiffSeverity, number> = { breaking: 0, warning: 1, 'non-breaking': 2 };
	return diffs.sort((a, b) => order[a.severity] - order[b.severity] || a.target.localeCompare(b.target));
}

export function buildApiDocsSyncReport(input: ApiDocsSyncInput): ApiDocsSyncReport {
	const isPro = Boolean(input.isPro);
	const outputFolder = input.outputFolder?.trim() || 'API-Docs';
	const parsed = parseApiSpec(input.specText);

	const tagFilter = input.tagFilter?.trim().toLowerCase() || '';
	const filteredByTag = tagFilter
		? parsed.endpoints.filter((e) => e.tags.some((t) => t.toLowerCase() === tagFilter))
		: parsed.endpoints;

	const totalEndpointsScanned = filteredByTag.length;
	const maxEndpoints = isPro ? PRO_MAX_ENDPOINTS : FREE_MAX_ENDPOINTS;
	let truncated = false;
	const reasons: string[] = [];

	let endpoints = filteredByTag;
	if (endpoints.length > maxEndpoints) {
		truncated = true;
		reasons.push(`limited to ${maxEndpoints} endpoints (${endpoints.length} found)`);
		endpoints = endpoints.slice(0, maxEndpoints);
	}

	const methodCounts: Record<string, number> = {};
	const tagCounts: Record<string, number> = {};
	let deprecatedCount = 0;
	let authCount = 0;

	for (const ep of endpoints) {
		methodCounts[ep.method] = (methodCounts[ep.method] ?? 0) + 1;
		if (ep.deprecated) deprecatedCount += 1;
		if (ep.authRequired) authCount += 1;
		for (const t of ep.tags) {
			tagCounts[t] = (tagCounts[t] ?? 0) + 1;
		}
	}

	const endpointCount = endpoints.length;
	const authCoveragePercent =
		endpointCount > 0 ? Math.round((authCount / endpointCount) * 1000) / 10 : 0;
	const basesYaml = generateBasesCatalogYaml(outputFolder, parsed.title);

	const summaryLines: string[] = [
		`# ${parsed.title} (${parsed.version})`,
		'',
		`- Format: ${parsed.format}`,
		`- Endpoints: ${endpointCount} (${deprecatedCount} deprecated, ${authCoveragePercent}% auth coverage)`,
		`- Schemas: ${parsed.schemas.length}`,
		'',
		'## Endpoints',
	];
	for (const ep of endpoints) {
		summaryLines.push(`- \`${ep.method}\` \`${ep.path}\` - ${ep.summary}`);
	}
	const markdownSummary = summaryLines.join('\n');

	let schemaDiff: SchemaDiffItem[] = [];
	let breakingChangeCount = 0;
	let diffMarkdown = '';
	let diffCsv = '';

	if (isPro) {
		if (input.previousSpecText && input.previousSpecText.trim()) {
			const prevParsed = parseApiSpec(input.previousSpecText);
			schemaDiff = computeSchemaDiff(prevParsed, parsed);
			breakingChangeCount = schemaDiff.filter((d) => d.severity === 'breaking').length;
		}

		const diffLines: string[] = [
			`# Schema Diff Report for ${parsed.title} (${parsed.version})`,
			'',
			`Detected ${schemaDiff.length} total changes including ${breakingChangeCount} breaking changes.`,
			'',
			'| Severity | Category | Target | Change |',
			'| --- | --- | --- | --- |',
		];
		for (const item of schemaDiff) {
			diffLines.push(`| ${item.severity} | ${item.category} | ${item.target} | ${item.message} |`);
		}
		diffMarkdown = diffLines.join('\n');

		const csvRows: string[] = [
			'method,path,operation_id,tags,auth_required,deprecated,param_count,response_codes',
		];
		for (const ep of endpoints) {
			csvRows.push(
				[
					ep.method,
					ep.path,
					ep.operationId,
					ep.tags.join(';'),
					ep.authRequired,
					ep.deprecated,
					ep.parameters.length,
					ep.responseCodes.join(';'),
				]
					.map(escapeCsv)
					.join(','),
			);
		}
		diffCsv = csvRows.join('\n');
	}

	return {
		format: parsed.format,
		title: parsed.title,
		version: parsed.version,
		baseUrl: parsed.baseUrl,
		isPro,
		truncated,
		truncatedReason: reasons.join(' and '),
		totalEndpointsScanned,
		endpointCount,
		schemaCount: parsed.schemas.length,
		deprecatedCount,
		authCoveragePercent,
		methodCounts,
		tagCounts,
		endpoints,
		schemas: parsed.schemas,
		parseErrors: parsed.parseErrors,
		basesYaml,
		markdownSummary,
		schemaDiff,
		breakingChangeCount,
		diffMarkdown,
		diffCsv,
	};
}
