import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

/** One Markdown document of the docs folder as the API reference lists it. */
export interface Guide {
  slug: string;
  title: string;
  group: string;
  file: string;
  isPublic: boolean;
}

const HEADING = /^##\s+(.+?)\s*$/;
const VISIBILITY = /^<!--\s*guides:\s*(public|internal)\s*-->$/;
const ROW = /^\|\s*\[([^\]]+)\]\(([^)#\s]+\.md)\)\s*\|/;

const slugOf = (file: string) => basename(file, '.md').toLowerCase();

/**
 * Reads the guide list from the docs index: each `## Group` heading under a `<!-- guides: public -->` or
 * `<!-- guides: internal -->` marker, and each `| [Title](file.md) | ... |` row below it.
 */
export function parseGuideIndex(index: string): Guide[] {
  const guides: Guide[] = [];
  let group: string | undefined;
  let visibility: string | undefined;
  for (const line of index.split('\n')) {
    const trimmed = line.trim();
    visibility = VISIBILITY.exec(trimmed)?.[1] ?? visibility;
    group = HEADING.exec(trimmed)?.[1] ?? group;
    const row = ROW.exec(trimmed);
    if (row && group && visibility)
      guides.push({
        slug: slugOf(row[2]),
        title: row[1],
        group,
        file: row[2],
        isPublic: visibility === 'public',
      });
  }
  return guides;
}

/**
 * Points links between and within documents at the page that shows them (`#guide/<slug>[/<heading>]`).
 * A link to a document not shown here keeps only its text; the OpenAPI file links to the live spec.
 */
export function linkGuides(
  markdown: string,
  self: string,
  shown: ReadonlySet<string>,
  specUrl: string,
) {
  return markdown.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (link, text: string, target: string) => {
      const [path, heading] = target.split('#');
      if (path.endsWith('openapi.json')) return `[${text}](${specUrl})`;
      if (path && (!path.endsWith('.md') || /^[a-z]+:/i.test(path)))
        return link;
      const slug = path ? slugOf(path) : self;
      if (!shown.has(slug)) return text;
      return `[${text}](#guide/${slug}${heading ? `/${heading}` : ''})`;
    },
  );
}

/** The guides the index lists that this deployment shows: with `publicOnly`, only the public ones. */
export function loadGuides(
  indexFile: string,
  publicOnly: boolean,
  specUrl: string,
) {
  const shown = parseGuideIndex(readFileSync(indexFile, 'utf8')).filter(
    (guide) => guide.isPublic || !publicOnly,
  );
  const slugs = new Set(shown.map((guide) => guide.slug));
  return shown.map((guide) => ({
    ...guide,
    markdown: linkGuides(
      readFileSync(join(dirname(indexFile), guide.file), 'utf8'),
      guide.slug,
      slugs,
      specUrl,
    ),
  }));
}

/** A guide as an OpenAPI document with no routes, so Swagger UI renders its text with its own Markdown. */
export function guideDocument(guide: { title: string; markdown: string }) {
  return {
    openapi: '3.0.3',
    info: { title: guide.title, version: '', description: guide.markdown },
    paths: {},
  };
}
