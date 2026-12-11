import type { OpenAPIObject } from '@nestjs/swagger';
import { fieldOf } from '../platform/input/body.js';

const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
/** A row lists this many of the routes that use it, then only how many more. */
const ROUTES_SHOWN = 3;

/** The guide slug of a module's parameter page; the sidebar asks for it under the module. */
export const PARAMETERS_SLUG = 'parameters-';

interface Row {
  name: string;
  where: string;
  type: string;
  description: string;
  routes: string[];
}

/**
 * Every path, query and header parameter of one module's routes on one page, as Markdown: a row per name,
 * place and description, with the routes that use it. Null when the module has no routes.
 */
export function moduleParameters(
  spec: OpenAPIObject,
  module: string,
  title: string,
): { title: string; markdown: string } | null {
  const tags = (spec.tags ?? []).filter(
    (tag) => (fieldOf(tag, 'x-module') ?? tag.name.split(' · ')[0]) === module,
  );
  if (!tags.length) return null;
  const tagNames = new Set(tags.map((tag) => tag.name));
  const rows = new Map<string, Row>();
  for (const [path, item] of Object.entries(spec.paths))
    for (const method of METHODS) {
      const operation = item[method];
      if (!operation?.tags?.some((tag) => tagNames.has(tag))) continue;
      const tag = operation.tags.at(-1) ?? '';
      const route = `[\`${method.toUpperCase()} ${path}\`](#/${encodeURIComponent(tag)}/${operation.operationId ?? ''})`;
      for (const parameter of [
        ...(item.parameters ?? []),
        ...(operation.parameters ?? []),
      ]) {
        const resolved = resolve(spec, parameter);
        const name = text(fieldOf(resolved, 'name'));
        const where = text(fieldOf(resolved, 'in'));
        if (!name) continue;
        const description = text(fieldOf(resolved, 'description'));
        const key = `${where}\n${name}\n${description}`;
        const row = rows.get(key) ?? {
          name,
          where,
          type: typeOf(fieldOf(resolved, 'schema')),
          description,
          routes: [],
        };
        if (!row.routes.includes(route)) row.routes.push(route);
        rows.set(key, row);
      }
    }
  const pageTitle = `${tags[0].name.split(' · ')[0]} · ${title}`;
  if (!rows.size)
    return {
      title: pageTitle,
      markdown: `# ${pageTitle}\n\nЭнэ модульд параметр алга.`,
    };
  const sorted = [...rows.values()].sort(
    (a, b) =>
      PLACES.indexOf(a.where) - PLACES.indexOf(b.where) ||
      a.name.localeCompare(b.name) ||
      b.routes.length - a.routes.length,
  );
  const lines = [
    `# ${pageTitle}`,
    '',
    'Энэ модулийн route-уудын path, query, header параметр бүр нэг дор. Ижил нэртэй параметр өөр тайлбартай бол тусдаа мөрөнд. Хүсэлтийн биеийн (body) талбарууд route бүрийн дотор.',
    '',
    '| Параметр | Хаана | Төрөл | Тайлбар | Ашигладаг route |',
    '|---|---|---|---|---|',
    ...sorted.map(({ name, where, type, description, routes }) => {
      const more = routes.length - ROUTES_SHOWN;
      const used = routes.slice(0, ROUTES_SHOWN).join('<br>');
      return `| \`${name}\` | ${where} | ${cell(type)} | ${cell(description) || '—'} | ${more > 0 ? `${used}<br>+${String(more)} бусад` : used} |`;
    }),
  ];
  return { title: pageTitle, markdown: lines.join('\n') };
}

const PLACES = ['path', 'query', 'header', 'cookie'];

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** A table cell holds one line, and a `|` inside it would end the cell. */
const cell = (value: string) =>
  value.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();

/** A parameter written in place, or the one its `$ref` names under components. */
function resolve(spec: OpenAPIObject, parameter: unknown): unknown {
  const ref = fieldOf(parameter, '$ref');
  if (typeof ref !== 'string') return parameter;
  const name = ref.replace('#/components/parameters/', '');
  return spec.components?.parameters?.[name];
}

/** `string (uuid)`, `integer`, `string[]: a, b`: enough of the schema to fill a query string. */
function typeOf(schema: unknown): string {
  const items = fieldOf(schema, 'items');
  const shown = items === undefined ? schema : items;
  const name = `${baseOf(shown)}${items === undefined ? '' : '[]'}`;
  const values = fieldOf(shown, 'enum');
  return Array.isArray(values)
    ? `${name}: ${values.filter((value) => value !== null).join(', ')}`
    : name;
}

function baseOf(schema: unknown): string {
  const type = fieldOf(schema, 'type');
  const name = Array.isArray(type)
    ? type.filter((t) => t !== 'null').join(' | ')
    : text(type);
  const format = text(fieldOf(schema, 'format'));
  return `${name || 'any'}${format ? ` (${format})` : ''}`;
}
