import type { INestApplication } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';
import { load } from 'js-yaml';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setupDocs } from './setup-docs.js';

/** The hand-written contract (D-14): the docs show it as is, nothing is generated from code. */
export const API_SPEC_FILE = 'openapi/openapi.yaml';

export function loadApiSpec(file = API_SPEC_FILE): OpenAPIObject {
  const spec = load(readFileSync(resolve(file), 'utf8'));
  if (!isOpenApiDocument(spec))
    throw new Error(`${file} is not an OpenAPI document`);
  return spec;
}

function isOpenApiDocument(spec: unknown): spec is OpenAPIObject {
  return typeof spec === 'object' && spec !== null && 'paths' in spec;
}

/**
 * API_DOCS=on|off. On by default except in production, where the page would publish the whole
 * contract without sign-in. Any other value stops the boot (src/app.env.ts) instead of silently meaning off.
 */
export function apiDocsEnabled(env: NodeJS.ProcessEnv = process.env) {
  const setting =
    env.API_DOCS ?? (env.NODE_ENV === 'production' ? 'off' : 'on');
  if (setting !== 'on' && setting !== 'off')
    throw new Error(`API_DOCS must be on or off, got "${setting}"`);
  return setting === 'on';
}

/** The docs site at /api/docs, the spec as JSON at /api/docs-json. */
export function setupApiDocs(app: INestApplication) {
  setupDocs(app, loadApiSpec());
}
