import type { SwaggerCustomOptions } from '@nestjs/swagger';
import {
  installDocsChrome,
  type DocsChromeConfig,
  type DocsLabels,
} from './docs-chrome.js';

const SITE_TITLE = 'AN EVENT API';
/** Drawn on the logo and the favicon. */
const LOGO_TEXT = 'AN';
/** The one accent colour, light theme; the dark theme gets ACCENT_DARK. */
const ACCENT = '#2563eb';
const ACCENT_DARK = '#60a5fa';

/** The sidebar item, and the page title after the module's name, of a module's parameter page. */
export const PARAMETERS_TITLE = 'Параметрүүд';

const LABELS: DocsLabels = {
  menu: 'Хэсгүүд',
  sidebar: 'API-ийн хэсгүүд',
  overview: 'Тойм',
  sections: 'Хэсгүүд',
  filter: 'Хэсэг хайх',
  noMatch: 'Тохирох хэсэг алга',
  skip: 'Агуулга руу алгасах',
  rawSpec: 'OpenAPI JSON',
  downloadGroup: 'Энэ модулийн OpenAPI JSON-ийг татах',
  parameters: PARAMETERS_TITLE,
  downloadExample: 'Татах',
  toLight: 'Цайвар загвар',
  toDark: 'Бараан загвар',
};

/** Swagger UI's own texts, matched whole; anything not listed stays as Swagger UI wrote it. */
const UI_TEXT: Record<string, string> = {
  'Try it out': 'Туршиж үзэх',
  Execute: 'Илгээх',
  Cancel: 'Болих',
  Clear: 'Цэвэрлэх',
  Parameters: 'Параметрүүд',
  'No parameters': 'Параметргүй',
  'Request body': 'Хүсэлтийн бие',
  Responses: 'Хариунууд',
  Response: 'Хариу',
  'Server response': 'Серверийн хариу',
  'Response body': 'Хариуны бие',
  'Response headers': 'Хариуны толгой',
  'Request URL': 'Хүсэлтийн URL',
  Code: 'Код',
  Details: 'Дэлгэрэнгүй',
  Description: 'Тайлбар',
  Links: 'Холбоос',
  'No links': 'Холбоосгүй',
  Name: 'Нэр',
  'Example Value': 'Жишээ утга',
  'Edit Value': 'Утга засах',
  Examples: 'Жишээ',
  Schema: 'Схем',
  Schemas: 'Схемүүд',
  'Media type': 'Медиа төрөл',
  'Controls Accept header.': 'Accept толгойг тодорхойлно.',
  Authorize: 'Нэвтрэх',
  'Available authorizations': 'Нэвтрэх аргууд',
  Logout: 'Гарах',
  Close: 'Хаах',
  Download: 'Татах',
  Servers: 'Серверүүд',
  'Send empty value': 'Хоосон утга илгээх',
  'Loading...': 'Ачаалж байна...',
  Undocumented: 'Баримтжаагүй',
  'Expand all': 'Бүгдийг дэлгэх',
  'Collapse all': 'Бүгдийг хураах',
  required: 'заавал',
  deprecated: 'хуучирсан',
  'Value:': 'Утга:',
};

export interface DocsUiOptions {
  specUrl: string;
  guidesUrl: string;
  mermaidUrl: string | null;
  storageKey: string;
}

/** The logo as an inline SVG, so there is no image file to serve. */
function logoOf(text: string, colour: string) {
  const escaped = text.replace(/[<&>"]/g, '');
  return (
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${colour}"/><text x="16" y="23" font-family="system-ui,sans-serif" font-size="${escaped.length > 1 ? '15' : '20'}" font-weight="700" text-anchor="middle" fill="#fff">${escaped}</text></svg>`,
    )
  );
}

/**
 * A docs-site look after Docusaurus in Swagger UI's own sans-serif, one accent colour, a fixed top bar and a sidebar.
 * Swagger UI keeps its own dark theme behind `html.dark-mode`; the tokens below follow the same class.
 */
const cssOf = (accent: string, accentDark: string, logo: string) => `
:root {
  --dk-primary: ${accent}; --dk-primary-text: ${accent};
  --dk-bg: #ffffff; --dk-surface: #f5f6f7; --dk-text: #1c1e21; --dk-muted: #525860;
  --dk-border: #dadde1; --dk-active: rgba(37, 99, 235, .1);
  --dk-navbar: 60px; --dk-sidebar: 280px;
  --dk-font: sans-serif;
  --dk-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
}
html.dark-mode {
  --dk-primary: ${accentDark}; --dk-primary-text: ${accentDark};
  --dk-bg: #1b1b1d; --dk-surface: #242526; --dk-text: #e3e3e3; --dk-muted: #a8adb4;
  --dk-border: #3a3d41; --dk-active: rgba(96, 165, 250, .15);
}
html { scroll-padding-top: calc(var(--dk-navbar) + 16px); }
body { margin: 0; padding-top: var(--dk-navbar); background: var(--dk-bg); color: var(--dk-text); font-family: var(--dk-font); }
.swagger-ui, .swagger-ui .info .title, .swagger-ui .opblock-tag, .swagger-ui .markdown p { font-family: var(--dk-font); }
.swagger-ui .topbar { display: none; }
.swagger-ui .wrapper { max-width: 1100px; padding: 0 24px; }
:focus-visible { outline: 2px solid var(--dk-primary); outline-offset: 2px; }
/* Headings take focus only so a screen reader follows a link to them; they are not controls. */
[tabindex="-1"]:focus { outline: none; }
@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; } }

/* Top bar */
.dk-navbar { position: fixed; inset: 0 0 auto 0; height: var(--dk-navbar); z-index: 30; display: flex; align-items: center; gap: 12px;
  padding: 0 16px; background: var(--dk-bg); border-bottom: 1px solid var(--dk-border); box-shadow: 0 1px 2px rgba(0,0,0,.06); }
.dk-brand { display: flex; align-items: center; gap: 10px; min-width: 0; color: var(--dk-text); font-weight: 700; font-size: 18px; text-decoration: none; white-space: nowrap; }
.dk-logo { width: 28px; height: 28px; border-radius: 7px; background: var(--dk-primary) url("${logo}") center / cover; }
.dk-badge { font: 600 12px var(--dk-mono); padding: 2px 8px; border-radius: 999px; background: var(--dk-surface); color: var(--dk-muted); border: 1px solid var(--dk-border); }
.dk-spacer { flex: 1; }
.dk-navlink { color: var(--dk-text); font-weight: 500; text-decoration: none; padding: 8px 10px; border-radius: 6px; }
.dk-navlink:hover { background: var(--dk-surface); color: var(--dk-primary-text); }
.dk-icon-button { display: inline-grid; place-items: center; width: 44px; height: 44px; border: 0; border-radius: 8px; background: none; color: var(--dk-text); cursor: pointer; }
.dk-icon-button:hover { background: var(--dk-surface); }
.dk-icon-button svg, .dk-group-title svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

/* Sidebar */
.dk-sidebar { position: fixed; top: var(--dk-navbar); bottom: 0; left: 0; width: var(--dk-sidebar); z-index: 20; overflow-y: auto;
  padding: 16px 12px 32px; box-sizing: border-box; background: var(--dk-bg); border-right: 1px solid var(--dk-border); font-size: 15px; }
.dk-group + .dk-group { margin-top: 8px; }
.dk-group-title { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 36px; padding: 6px 8px; border: 0; border-radius: 6px;
  background: none; color: var(--dk-text); font: 600 14px var(--dk-font); text-align: left; cursor: pointer; }
.dk-group-title:hover { background: var(--dk-surface); }
.dk-group-head { display: flex; align-items: center; gap: 4px; }
/* The module's own spec file: a quiet pill that turns to the accent on hover, never the only way to tell it apart. */
.dk-group-download { flex: none; display: inline-flex; align-items: center; gap: 4px; min-height: 28px; padding: 2px 8px; border: 1px solid var(--dk-border);
  border-radius: 999px; font: 600 11px var(--dk-mono); letter-spacing: .02em; color: var(--dk-muted); text-decoration: none; cursor: pointer;
  transition: color .15s, border-color .15s, background .15s; }
.dk-group-download svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.dk-group-download:hover, .dk-group-download:focus-visible { color: var(--dk-primary-text); border-color: var(--dk-primary); background: var(--dk-active); }
/* A one-section module is one row: its name reads like a group title, the download sits at its end. */
.dk-group-items.dk-flat { padding: 0; }
.dk-group-items.dk-flat li { display: flex; align-items: center; gap: 4px; }
.dk-link.dk-module-link { flex: 1; min-width: 0; color: var(--dk-text); font-weight: 600; font-size: 14px; padding-left: 30px; }
.dk-group-title svg { width: 16px; height: 16px; flex: none; transition: transform .2s; transform: rotate(90deg); }
.dk-group-title[aria-expanded="false"] svg { transform: none; }
.dk-group-items { list-style: none; margin: 2px 0 0; padding: 0 0 0 14px; }
.dk-link { display: block; padding: 6px 10px; border-radius: 6px; color: var(--dk-muted); text-decoration: none; line-height: 1.35; transition: background .15s, color .15s; }
.dk-link:hover { background: var(--dk-surface); color: var(--dk-text); }
.dk-link[aria-current] { background: var(--dk-active); color: var(--dk-primary-text); font-weight: 600; }
.dk-backdrop { display: none; }
.dk-search { display: block; width: 100%; box-sizing: border-box; margin: 0 0 12px; padding: 9px 12px; border: 1px solid var(--dk-border); border-radius: 8px;
  background: var(--dk-bg); color: var(--dk-text); font: 15px var(--dk-font); }
.dk-search-empty { padding: 6px 10px; color: var(--dk-muted); }
/* Off screen until a keyboard user tabs to it. */
.dk-skip { position: fixed; top: 8px; left: 8px; z-index: 40; padding: 10px 14px; border-radius: 8px; background: var(--dk-primary); color: #fff; font-weight: 600; text-decoration: none; transform: translateY(-200%); }
.dk-skip:focus { transform: none; }

/* Wide screens: the menu button folds the sidebar away and the reference takes the full width. */
@media (min-width: 997px) {
  #swagger-ui { margin-left: var(--dk-sidebar); transition: margin-left .25s ease; }
  .dk-sidebar { transition: transform .25s ease; }
  body.dk-sidebar-folded .dk-sidebar { transform: translateX(-100%); visibility: hidden; transition: transform .25s ease, visibility 0s .25s; }
  body.dk-sidebar-folded #swagger-ui { margin-left: 0; }
}
@media (max-width: 996px) {
  .dk-navlink { display: none; }
  .dk-sidebar { transform: translateX(-100%); transition: transform .25s ease; }
  body.dk-drawer-open .dk-sidebar { transform: none; box-shadow: 0 0 24px rgba(0,0,0,.2); }
  body.dk-drawer-open .dk-backdrop { display: block; position: fixed; inset: var(--dk-navbar) 0 0 0; z-index: 10; background: rgba(0,0,0,.4); }
  .swagger-ui .wrapper { padding: 0 16px; }
}
@media (max-width: 480px) { .dk-badge { display: none; } .dk-navbar { gap: 4px; padding: 0 8px; } }
@media (prefers-reduced-motion: reduce) { .dk-sidebar, #swagger-ui, .dk-group-title svg, .dk-link { transition: none !important; } }

/* Opening page: long prose with tables, read like a docs page */
.swagger-ui .information-container .info { margin: 32px 0 16px; }
.swagger-ui .info .title { font-size: 32px; font-weight: 700; color: var(--dk-text); }
/* Swagger UI 5 renders the description as .renderedMarkdown; #swagger-ui outranks its 14px default. */
#swagger-ui .info .description :is(.markdown, .renderedMarkdown) { max-width: 78ch; font-size: 16px; line-height: 1.65; }
#swagger-ui .info .description :is(.markdown, .renderedMarkdown) :is(p, li) { font-size: 16px; line-height: 1.65; color: var(--dk-text); }
/* The top bar already shows the version; the OAS badge means nothing to a frontend developer. */
#swagger-ui .info .title > span { display: none; }
/* The top bar already links the raw spec. */
#swagger-ui .info .main > .link { display: none; }
.swagger-ui .info .description h2 { margin: 36px 0 10px; font-size: 24px; color: var(--dk-text); border-bottom: 1px solid var(--dk-border); padding-bottom: 6px; }
.swagger-ui .info .description li { margin: 4px 0; }
.swagger-ui .info .description code { font: .875em var(--dk-mono); padding: .1em .35em; border-radius: 4px; background: var(--dk-surface); border: 1px solid var(--dk-border); color: var(--dk-text); overflow-wrap: anywhere; }
.swagger-ui .info .description pre { padding: 12px 14px; border-radius: 8px; overflow-x: auto; }
.swagger-ui .info .description td code { overflow-wrap: normal; }
.swagger-ui .info .description pre code { border: 0; padding: 0; background: none; color: inherit; }
/* Wide tables scroll inside their own box, never the page. */
.swagger-ui .info .description table { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; margin: 12px 0; font-size: 14px; }
.swagger-ui .info .description th, .swagger-ui .info .description td { border: 1px solid var(--dk-border); padding: 8px 12px; text-align: left; vertical-align: top; }
.swagger-ui .info .description th { background: var(--dk-surface); }
/* A module's parameter page: the table gets the full width, and a long route wraps inside its cell. */
body.dk-wide #swagger-ui .info .description :is(.markdown, .renderedMarkdown) { max-width: none; }
body.dk-wide .swagger-ui .info .description td code { overflow-wrap: anywhere; }
body.dk-wide .swagger-ui .info .description td:last-child { min-width: 420px; }
body.dk-wide .swagger-ui .info .description td:first-child code { overflow-wrap: normal; white-space: nowrap; }
/* A response example's download button sits in its top right corner. */
.swagger-ui .responses-wrapper .highlight-code { position: relative; }
.dk-example-download { position: absolute; top: 8px; right: 8px; display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; font: 600 12px var(--dk-font); color: #fff; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.3); border-radius: 6px; cursor: pointer; }
.dk-example-download:hover { background: rgba(255,255,255,.22); }
.dk-example-download:focus-visible { outline: 2px solid var(--dk-primary); outline-offset: 2px; }
.dk-example-download svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; }
/* A quoted paragraph reads as a Docusaurus "tip" box. */
.swagger-ui .info .description blockquote { margin: 16px 0; padding: 12px 16px; border-left: 5px solid var(--dk-primary); border-radius: 6px; background: var(--dk-active); }
.swagger-ui .info .description blockquote p { margin: 0; }

/* Sections and routes */
.swagger-ui .filter-container { position: sticky; top: var(--dk-navbar); z-index: 5; background: var(--dk-bg); padding: 8px 0; }
.swagger-ui .filter-container .operation-filter-input { border: 1px solid var(--dk-border); border-radius: 8px; padding: 10px 12px; background: var(--dk-bg); color: var(--dk-text); }
.swagger-ui .opblock-tag { font-size: 20px; padding: 12px 4px; color: var(--dk-text); border-bottom: 1px solid var(--dk-border); }
/* A section's description sits under its name across the full width, not squeezed beside it.
   The #swagger-ui rules outrank Swagger UI's own stylesheet, which loads after this one. */
#swagger-ui .opblock-tag { flex-wrap: wrap; }
/* The line width is capped inside, so a short section name cannot pull its description up beside it. */
#swagger-ui .opblock-tag small > * { max-width: 75ch; }
#swagger-ui .opblock-tag small { order: 3; flex: 1 0 100%; padding: 4px 0 0; font-size: 14px; line-height: 1.5; color: var(--dk-muted); }
.swagger-ui .opblock { border-radius: 8px; box-shadow: none; margin: 0 0 10px; }
.swagger-ui .opblock .opblock-summary { padding: 6px 8px; }
.swagger-ui .opblock .opblock-summary-method { min-width: 72px; border-radius: 6px; font-family: var(--dk-mono); }
.swagger-ui .opblock .opblock-summary-path { font-family: var(--dk-mono); font-size: 15px; }
#swagger-ui .opblock .opblock-summary-description { font-size: 15px; font-weight: 600; color: var(--dk-text); }
.swagger-ui .btn { border-radius: 6px; }
/* A route's own text reads like the opening page: larger, with room between lines. */
#swagger-ui .opblock-description-wrapper > .opblock-description > :is(.markdown, .renderedMarkdown) { max-width: 75ch; }
#swagger-ui .opblock-description-wrapper > .opblock-description > :is(.markdown, .renderedMarkdown) p, #swagger-ui .opblock-description-wrapper > .opblock-description > :is(.markdown, .renderedMarkdown) li { font-size: 16px; line-height: 1.6; color: var(--dk-text); }
/* The first line says which token the route needs: a callout, so it is found before the prose. */
#swagger-ui .opblock-description-wrapper > .opblock-description > :is(.markdown, .renderedMarkdown) > p:first-child { padding: 8px 12px; border-left: 4px solid var(--dk-primary); border-radius: 6px; background: var(--dk-active); }
.swagger-ui .opblock-description-wrapper > .opblock-description > :is(.markdown, .renderedMarkdown) code, .swagger-ui .response-col_description :is(.markdown, .renderedMarkdown) code { font: .875em var(--dk-mono); padding: .1em .35em; border-radius: 4px; background: var(--dk-surface); }
#swagger-ui .parameter__name, #swagger-ui .response-col_status { font-size: 15px; }
#swagger-ui .parameters-col_description :is(.markdown, .renderedMarkdown) p, #swagger-ui .response-col_description :is(.markdown, .renderedMarkdown) p { font-size: 14px; line-height: 1.55; }
/* Parameters: name, type and place in a column wide enough not to wrap "string($uuid)"; the description reads first, the input under it. */
#swagger-ui table.parameters { border-collapse: separate; border-spacing: 0; }
#swagger-ui table.parameters > tbody > tr > td { padding: 12px 0; border-bottom: 1px solid var(--dk-border); vertical-align: top; }
#swagger-ui table.parameters > tbody > tr:last-child > td { border-bottom: 0; }
#swagger-ui .parameters-col_name { width: 30%; min-width: 200px; padding-right: 20px !important; }
#swagger-ui .parameter__name { font: 600 14px var(--dk-mono); color: var(--dk-text); word-break: break-word; }
#swagger-ui .parameter__name.required span { color: #dc2626; }
#swagger-ui .parameter__name.required::after { content: "заавал"; color: #dc2626; font: 600 11px var(--dk-font); }
#swagger-ui :is(.parameter__type, .parameter__in, .parameter__extension) { padding-top: 2px; font: 12px var(--dk-mono); color: var(--dk-muted); }
#swagger-ui .parameter__in { font-style: normal; }
#swagger-ui .parameters-col_description { color: var(--dk-text); }
#swagger-ui .parameters-col_description :is(.markdown, .renderedMarkdown) { margin-bottom: 8px; }
#swagger-ui .parameters-col_description :is(input[type=text], input[type=file], select, textarea) { width: 100%; max-width: 520px; box-sizing: border-box; padding: 8px 10px;
  border: 1px solid var(--dk-border); border-radius: 6px; background: var(--dk-bg); color: var(--dk-text); font: 14px var(--dk-font); }
#swagger-ui .parameters-col_description select[multiple] { min-height: 84px; }
#swagger-ui .parameters-col_description :is(input, select, textarea):focus-visible { outline: 2px solid var(--dk-primary); outline-offset: 1px; border-color: var(--dk-primary); }
#swagger-ui .parameter__enum, #swagger-ui .parameter__default { font-size: 13px; color: var(--dk-muted); }
/* Request and response schemas (Swagger UI's JSON Schema 2020-12 view, as the contract is OpenAPI 3.1): one row per field,
   name and type on the first line, the description under it as plain text rather than a tinted box. */
#swagger-ui .json-schema-2020-12 { font-family: var(--dk-font); }
#swagger-ui .model-box { display: block; max-width: 860px; box-sizing: border-box; padding: 12px 16px; border-radius: 8px; background: var(--dk-surface); }
#swagger-ui .json-schema-2020-12-keyword--properties > ul { margin: 0; padding: 0; }
#swagger-ui .json-schema-2020-12-property { padding: 8px 0; border-bottom: 1px dashed var(--dk-border); }
#swagger-ui .json-schema-2020-12-property:last-child { border-bottom: 0; }
#swagger-ui .json-schema-2020-12-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
#swagger-ui .json-schema-2020-12__title { font: 600 14px var(--dk-mono); color: var(--dk-text); }
#swagger-ui .json-schema-2020-12__attribute--primary { font: 13px var(--dk-mono); color: var(--dk-primary-text); }
#swagger-ui .json-schema-2020-12__constraint { font: 11px var(--dk-mono); border-radius: 4px; }
/* One "expand all" on the schema itself is enough; one per field only repeats it. */
#swagger-ui .json-schema-2020-12--embedded .json-schema-2020-12-expand-deep-button { display: none; }
#swagger-ui .json-schema-2020-12-keyword--description, #swagger-ui .json-schema-2020-12-keyword--description .json-schema-2020-12-core-keyword__value { margin: 2px 0 0; padding: 0; background: none; }
#swagger-ui .json-schema-2020-12-keyword--description :is(p, li) { margin: 0; font: 14px/1.55 var(--dk-font); color: var(--dk-text); }
/* Examples already fill the "Жишээ утга" tab; repeated under every field they only lengthen the schema. */
#swagger-ui .json-schema-2020-12-keyword--examples { display: none; }
#swagger-ui :is(.json-schema-2020-12-keyword--default, .json-schema-2020-12-keyword--enum) { font-size: 12px; color: var(--dk-muted); }
html.dark-mode #swagger-ui :is(.json-schema-2020-12__title, .json-schema-2020-12-keyword--description p) { color: var(--dk-text); }
/* Tabs between the editable example and the schema look like tabs, the picked one underlined. */
#swagger-ui .tab li { font-size: 14px; color: var(--dk-muted); cursor: pointer; }
#swagger-ui .tab li.active { color: var(--dk-text); font-weight: 600; }
html.dark-mode .swagger-ui .opblock-tag, html.dark-mode .swagger-ui .info .title { color: var(--dk-text); }

/* Diagrams in guides keep their natural size and scroll inside their box; the light card keeps them readable in dark mode. */
.swagger-ui .info .description .dk-diagram { margin: 16px 0; padding: 16px; overflow-x: auto; border: 1px solid var(--dk-border); border-radius: 8px; background: #fff; }
.swagger-ui .info .description .dk-diagram-source { white-space: pre; font: 13px var(--dk-mono); color: #1c1e21; }
/* A guide from docs/ shows only its text: its own H1 is the title, and it has no routes to filter or try. */
body.dk-guide .swagger-ui .info .main, body.dk-guide .swagger-ui .filter-container,
body.dk-guide .swagger-ui .scheme-container, body.dk-guide .swagger-ui .wrapper > section.block > h3 { display: none; }
.swagger-ui .info .description h1 { margin: 0 0 16px; font-size: 32px; font-weight: 700; color: var(--dk-text); }
.swagger-ui .info .description h3 { margin: 24px 0 8px; font-size: 19px; color: var(--dk-text); }
`;

/** How the docs page looks and behaves: a docs site around Swagger UI, sections folded, linkable and searchable. */
export function createDocsUi(options: DocsUiOptions): SwaggerCustomOptions {
  const logo = logoOf(LOGO_TEXT, ACCENT);
  const chrome: DocsChromeConfig = {
    specUrl: options.specUrl,
    guidesUrl: options.guidesUrl,
    mermaidUrl: options.mermaidUrl,
    storageKey: options.storageKey,
    labels: LABELS,
    uiText: UI_TEXT,
  };
  return {
    customSiteTitle: SITE_TITLE,
    customfavIcon: logo,
    customCss: cssOf(ACCENT, ACCENT_DARK, logo),
    // The chrome runs in the browser from its source text, with its settings as a JSON argument.
    customJsStr: `(${installDocsChrome.toString()})(${JSON.stringify(chrome)});`,
    swaggerOptions: {
      persistAuthorization: true,
      // A route opens on what it takes, each field described; "Туршиж үзэх" turns it into a form to call it.
      tryItOutEnabled: false,
      // Start folded, with a box to find a route by name or section.
      docExpansion: 'none',
      filter: true,
      // Links to a section or a route can be shared.
      deepLinking: true,
      displayRequestDuration: true,
      showExtensions: true,
      // A curl line to copy next to every try.
      requestSnippetsEnabled: true,
      // Every schema is already shown with its route; the model list below adds only scrolling.
      defaultModelsExpandDepth: -1,
      // A body opens on its schema, so each field's description is in view, not only an example value.
      defaultModelRendering: 'model',
      defaultModelExpandDepth: 3,
    },
  };
}
