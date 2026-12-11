import { INestApplication, Logger } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Request, Response } from 'express';
import { type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { fieldOf } from '../platform/input/body.js';
import { guideDocument, loadGuides } from './docs-guides.js';
import { createDocsUi, PARAMETERS_TITLE } from './docs-ui.js';
import { moduleParameters, PARAMETERS_SLUG } from './module-parameters.js';

/** Where the page lives; the raw spec is served at `<path>-json`, the guides at `<path>-guides`. */
const DOCS_PATH = 'api/docs';
/** The Markdown index listing the guides (see docs/README.md). */
const GUIDES_INDEX = 'docs/README.md';

const HTTP_METHODS = [
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
] as const;

/**
 * Sections named "Group · Section" are nested under Group in the sidebar (and in Redoc and Scalar, which read
 * `x-tagGroups`); a route tagged on its own leaves its controller's section.
 */
export function withTagGroups(document: OpenAPIObject): OpenAPIObject {
  for (const path of Object.values(document.paths))
    for (const method of HTTP_METHODS) {
      const operation = path[method];
      if (operation?.tags && operation.tags.length > 1)
        operation.tags = operation.tags.slice(-1);
    }
  const groups = new Map<string, { module: string; tags: string[] }>();
  for (const tag of document.tags ?? []) {
    const name = tag.name.split(' · ')[0];
    const group = groups.get(name) ?? { module: moduleOf(tag), tags: [] };
    groups.set(name, { ...group, tags: [...group.tags, tag.name] });
  }
  return Object.assign(document, {
    'x-tagGroups': [...groups].map(([name, { module, tags }]) => ({
      name,
      tags,
      'x-module': module,
    })),
  });
}

/** A tag's module key (`x-module`, e.g. `hr`): the stable, Latin name of its sidebar group and download file. */
function moduleOf(tag: { name: string }): string {
  const module = fieldOf(tag, 'x-module');
  return typeof module === 'string' ? module : tag.name.split(' · ')[0];
}

/**
 * The part of the contract one module documents: the operations tagged with any of its tags (those whose
 * `x-module` is `module`), those tags, and only the components they reach through `$ref`. Null for an unknown module.
 */
export function moduleSpec(
  document: OpenAPIObject,
  module: string,
): OpenAPIObject | null {
  const tagNames = new Set(
    (document.tags ?? [])
      .filter((tag) => moduleOf(tag) === module)
      .map((tag) => tag.name),
  );
  const inGroup = (tag: string) => tagNames.has(tag);
  const paths: OpenAPIObject['paths'] = {};
  for (const [route, item] of Object.entries(document.paths)) {
    const kept = Object.fromEntries(
      Object.entries(item).filter(([key, value]) => {
        if (!(HTTP_METHODS as readonly string[]).includes(key)) return true;
        const tags = fieldOf(value, 'tags');
        return (
          Array.isArray(tags) &&
          tags.some((tag) => typeof tag === 'string' && inGroup(tag))
        );
      }),
    );
    if (HTTP_METHODS.some((method) => method in kept)) paths[route] = kept;
  }
  if (!Object.keys(paths).length) return null;
  // Follow $ref from the kept operations until no new component turns up.
  const all = new Map(
    Object.entries(document.components ?? {}).map(
      ([section, entries]: [string, unknown]) => [
        section,
        new Map<string, unknown>(
          isObject(entries) ? Object.entries(entries) : [],
        ),
      ],
    ),
  );
  const reached = new Set<string>();
  const queue = [JSON.stringify(paths)];
  for (let text = queue.pop(); text !== undefined; text = queue.pop())
    for (const [, section, name] of text.matchAll(
      /"#\/components\/(\w+)\/([^"]+)"/g,
    )) {
      const value = all.get(section)?.get(name);
      if (value === undefined || reached.has(`${section}/${name}`)) continue;
      reached.add(`${section}/${name}`);
      queue.push(JSON.stringify(value));
    }
  const components = structuredClone(document.components ?? {});
  for (const [section, entries] of Object.entries(components) as [
    string,
    unknown,
  ][])
    if (section !== 'securitySchemes' && isObject(entries))
      for (const name of Object.keys(entries))
        if (!reached.has(`${section}/${name}`))
          Reflect.deleteProperty(entries, name);
  return {
    ...document,
    tags: (document.tags ?? []).filter(({ name }) => inGroup(name)),
    paths,
    components,
  };
}

const isObject = (value: unknown): value is object =>
  typeof value === 'object' && value !== null;

/** Swagger UI at `/<path>`, the raw spec at `/<path>-json`, the guides at `/<path>-guides`. */
export function setupDocs(app: INestApplication, document: OpenAPIObject) {
  const base = `/${DOCS_PATH}`;
  serveModuleSpecs(app, `${base}-json`, document);
  const mermaidUrl = serveMermaid(app, `${base}-assets`)
    ? `${base}-assets/mermaid.min.js`
    : null;
  serveGuides(
    app,
    `${base}-guides`,
    `${base}-json`,
    process.env.NODE_ENV === 'production',
    document,
  );
  SwaggerModule.setup(
    DOCS_PATH,
    app,
    withTagGroups(document),
    createDocsUi({
      specUrl: `${base}-json`,
      guidesUrl: `${base}-guides`,
      mermaidUrl,
      storageKey: 'api-docs',
    }),
  );
}

/** The guides the index lists; an app without the index still serves the reference, only without guides. */
function readGuides(index: string, publicOnly: boolean, specUrl: string) {
  try {
    return loadGuides(resolve(index), publicOnly, specUrl);
  } catch (error) {
    if (fieldOf(error, 'code') !== 'ENOENT') throw error;
    new Logger('Docs').warn(
      `No guides: ${error instanceof Error ? error.message : String(error)}`,
    );
    return [];
  }
}

/** `/<path>-json/<group>`: one sidebar group's contract as a JSON file to download. */
function serveModuleSpecs(
  app: INestApplication,
  route: string,
  document: OpenAPIObject,
) {
  app
    .getHttpAdapter()
    .get(
      `${route}/:module`,
      (request: Request<{ module: string }>, response: Response) => {
        const { module } = request.params;
        const spec = moduleSpec(document, module);
        if (!spec)
          return response.status(404).json({ message: 'No such module' });
        response.attachment(`an-ticket-api-${module}.json`);
        response.json(spec);
      },
    );
}

function serveGuides(
  app: INestApplication,
  route: string,
  specUrl: string,
  publicOnly: boolean,
  document: OpenAPIObject,
) {
  const guides = readGuides(GUIDES_INDEX, publicOnly, specUrl);
  const http = app.getHttpAdapter();
  http.get(route, (_request: Request, response: Response) => {
    response.json(
      guides.map(({ slug, title, group }) => ({ slug, title, group })),
    );
  });
  http.get(
    `${route}/:slug`,
    (request: Request<{ slug: string }>, response: Response) => {
      const { slug } = request.params;
      // A module's parameter page is built from the contract, not read from docs/.
      const parameters = slug.startsWith(PARAMETERS_SLUG)
        ? moduleParameters(
            document,
            slug.slice(PARAMETERS_SLUG.length),
            PARAMETERS_TITLE,
          )
        : null;
      if (parameters) return response.json(guideDocument(parameters));
      const guide = guides.find((g) => g.slug === slug);
      if (!guide)
        return response.status(404).json({ message: 'No such guide' });
      response.json(guideDocument(guide));
    },
  );
}

/** The Mermaid bundle from the installed package, no CDN; false when the package is not installed. */
function serveMermaid(app: INestApplication, route: string): boolean {
  const dist = resolve('node_modules', 'mermaid', 'dist');
  if (!existsSync(resolve(dist, 'mermaid.min.js'))) return false;
  app
    .getHttpAdapter()
    .get(`${route}/mermaid.min.js`, (_request: Request, response: Response) => {
      response.setHeader('Cache-Control', 'public, max-age=86400');
      response.sendFile('mermaid.min.js', { root: dist });
    });
  return true;
}
