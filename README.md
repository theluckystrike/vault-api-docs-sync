# Vault API Docs Sync

Vault API Docs Sync parses OpenAPI 3.x, Swagger 2.0, and JSON Schema files locally inside Obsidian to generate structured Markdown endpoint notes, an Obsidian Bases API catalog, and Pro breaking-change schema diffs. Everything stays inside your vault with zero hosted doc portals and zero telemetry.

<img src="https://raw.githubusercontent.com/theluckystrike/vault-api-docs-sync/HEAD/docs/vault-api-docs-sync.gif" alt="Vault API Docs Sync cycling through parsed OpenAPI endpoints, Bases catalog properties, and Pro schema diffs" width="720">

## Features

### Local-first OpenAPI and JSON Schema parser inside Obsidian

<img src="https://raw.githubusercontent.com/theluckystrike/vault-api-docs-sync/HEAD/docs/api-endpoint-catalog.png" alt="Vault API Docs Sync dashboard listing parsed HTTP endpoints with method badges and auth coverage" width="720">

API specifications sit buried inside git repos while engineering decisions, incident notes, and onboarding runbooks live in Obsidian. Switching between Swagger UI tabs and your vault breaks your flow every time you check a route or response code.

Vault API Docs Sync parses OpenAPI 3.x JSON, Swagger 2.0 JSON, standalone JSON Schema drafts, and lightweight OpenAPI YAML directly inside Obsidian with zero external build tools. It extracts operation IDs, HTTP methods, path and query parameters, JSON request body fields, authentication coverage, deprecation flags, and component schemas in milliseconds.

The free MIT core parses and syncs up to 25 endpoints per specification, renders live `vault-api-docs-sync` code block embeds, generates clean Markdown endpoint notes, and copies Markdown API catalogs to your clipboard.

### Structured Markdown endpoint notes and Obsidian Bases catalog

<img src="https://raw.githubusercontent.com/theluckystrike/vault-api-docs-sync/HEAD/docs/api-bases-view.png" alt="Obsidian Bases API catalog table showing method, path, operation ID, auth status, and version columns" width="720">

Hand-maintained API wiki pages go out of date after two pull requests. Generated notes only stay useful when you can filter and link them like native Obsidian notes.

Running `Sync OpenAPI spec to Markdown endpoint notes` writes one Markdown note per endpoint into your chosen output folder with clean YAML frontmatter (`type: api-endpoint`, `method`, `path`, `operation_id`, `auth_required`, `deprecated`, `tags`, and `response_codes`) followed by parameter tables and response lists. The plugin also writes an `API-Catalog.base` file configured with `file.inFolder` and `type == "api-endpoint"` so you can sort, filter, and group every route inside Obsidian Bases immediately.

### Pro breaking-change schema diffs and CSV inventory export

<img src="https://raw.githubusercontent.com/theluckystrike/vault-api-docs-sync/HEAD/docs/api-pro-schema-diff.png" alt="Vault API Docs Sync Pro schema diff highlighting breaking endpoint removals and required parameter changes" width="720">

Large services ship dozens of routes and subtle payload changes between releases. Catching a newly required header or a changed schema property type before clients break saves hours of incident triage.

NoteMods Pro raises the cap from 25 to 500 endpoints per specification and adds local schema diffing between any two spec files in your vault. Pro flags removed endpoints, newly required parameters, newly enforced authentication, deprecated routes, and schema property type changes, then writes a `schema-diff.md` changelog and an RFC-4180 `api-catalog.csv` inventory straight into your docs folder.

## Install

Install Vault API Docs Sync in Obsidian using BRAT or a manual release download.

1. Open Settings, go to Community plugins, and install BRAT if you don't already have it.
2. Open BRAT settings, select Add Beta plugin, and enter `theluckystrike/vault-api-docs-sync`.
3. Enable Vault API Docs Sync under Community plugins and run `Open API docs sync dashboard` from the command palette.

## Usage

Drop an OpenAPI JSON file such as `Specs/openapi.json` into your vault, then run `Sync OpenAPI spec to Markdown endpoint notes` from the command palette. Vault API Docs Sync writes one Markdown note per endpoint plus `API-Catalog.base` into `API-Docs`.

You can also embed a live endpoint preview inside any architecture note with a `vault-api-docs-sync` code block.

```vault-api-docs-sync
{
  "openapi": "3.0.3",
  "info": { "title": "Orders API", "version": "1.0.0" },
  "paths": {
    "/v1/orders": {
      "get": { "operationId": "listOrders", "summary": "List recent orders", "responses": { "200": {} } }
    }
  }
}
```

## Settings

Open Settings and select Vault API Docs Sync to configure your spec paths. Primary OpenAPI or JSON Schema path points to the spec file inside your vault, and Output docs folder controls where Markdown endpoint notes and `API-Catalog.base` get written.

Previous spec path sets an optional baseline file for Pro breaking-change diffing. Tag filter restricts sync and preview views to a single OpenAPI tag, and Generate Obsidian Bases catalog toggles whether `API-Catalog.base` is refreshed on sync.

## FAQ

### Does Vault API Docs Sync send my OpenAPI specs to any server

No. Parsing OpenAPI JSON, YAML, and JSON Schema files happens locally inside Obsidian. Your specifications and generated documentation never leave your device.

### Can I link to generated endpoint notes from design docs

Yes. Every synced endpoint gets a stable filename built from its HTTP method and operation ID, like `GET-listInvoices.md`, so wikilinks stay intact when you re-sync after spec updates.

### What breaking changes does Pro schema diff catch

Pro compares your previous and current specifications to flag removed endpoints, newly required query or header parameters, optional parameters promoted to required, newly enforced authentication, removed schemas, removed properties, and property type changes.

### What is included in Free vs NoteMods Pro

The free MIT core handles local OpenAPI and JSON Schema parsing, Markdown endpoint note sync, Obsidian Bases catalog generation, and live code block previews up to 25 endpoints with no account required. NoteMods Pro costs $29 once (Tier 2, next $49, final $79) or $9 a month, and one sponsorship turns on Pro across every NoteMods plugin.

- [Sponsor $29 once on GitHub Sponsors](https://github.com/sponsors/theluckystrike/sponsorships?tier_id=690565) for lifetime Tier 2 Pro access.
- [Sponsor $9 a month on GitHub Sponsors](https://github.com/sponsors/theluckystrike/sponsorships?tier_id=690564) for monthly Pro access.

## Payment, account and network

The core features are free. Pro features need a GitHub Sponsors sponsorship of theluckystrike: $9 a month or more, or $29 once. A total payment of $29 meets the payment requirement for Pro without further payment. Sign-in and the checks below still apply. Your notes stay readable and editable with or without Pro.

[One payment turns on Pro in every NoteMods plugin](https://notemods.com/pro/).

GitHub handles the payment. Sponsor at https://notemods.com/pro/go?p=vault-api-docs-sync&s=readme. You need no account for the free features. Pro needs the GitHub account that sponsors.

Until you select "Sign in with GitHub" in the settings, Vault API Docs Sync makes no network requests. Sign in uses the GitHub device flow. Vault API Docs Sync sends its public client ID and the scope `read:user` to `https://github.com/login/device/code` and shows you a code. While you enter the code at https://github.com/login/device, it asks `https://github.com/login/oauth/access_token` every few seconds to check the sign-in status. The scope permits profile reads only. GitHub needs this access to show the sponsorship tier. It grants no repository scope and no write access.

After sign in, Vault API Docs Sync sends one query to `https://api.github.com/graphql`. It checks if the signed-in account sponsors theluckystrike. It asks for the tier and the total payment to theluckystrike. The plugin reuses a successful check for 7 days. Failed checks can retry after 6 hours. Select Refresh to request an earlier check. It sends no note content, file names or other vault data, and it has no telemetry.

After a successful check, Pro can work offline for up to 14 days. Sign out or a negative sponsorship answer turns Pro off. The plugin stores the GitHub token through the secret storage API of Obsidian. It does not put the token in its saved settings or its local sponsorship data. The local storage of this device keeps your GitHub login, the tier and the time of the last check. Sign out clears the token. You can also revoke the access in your GitHub settings, under Applications.

## Support

Report bugs or request OpenAPI features on the [Vault API Docs Sync GitHub repository](https://github.com/theluckystrike/vault-api-docs-sync/issues). You can also browse the full [NoteMods documentation](https://notemods.com/docs/vault-api-docs-sync/) and starter vault templates at [notemods.com](https://notemods.com/starter-vault/).
