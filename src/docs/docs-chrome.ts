/** The parts of Swagger UI's `window.ui` the page chrome reads. */
interface SwaggerUi {
  specSelectors: { specJson(): { toJS(): DocsSpec } };
  specActions: { download(url: string): void };
  layoutActions: { show(key: string[], shown: boolean): void };
}

/** A guide as the guides route lists it. */
interface GuideEntry {
  slug: string;
  title: string;
  group: string;
}

/** The part of the Mermaid bundle (`window.mermaid`) the guides use. */
interface MermaidApi {
  initialize(config: {
    startOnLoad: boolean;
    theme: string;
    fontFamily: string;
  }): void;
  run(options: { nodes: HTMLElement[] }): Promise<void>;
}

/** The globals Swagger UI and the Mermaid bundle leave on `window`. */
declare global {
  interface Window {
    ui?: SwaggerUi;
    mermaid?: MermaidApi;
  }
}

interface DocsSpec {
  info?: { title?: string; version?: string };
  tags?: { name: string }[];
  'x-tagGroups'?: { name: string; tags: string[]; 'x-module'?: string }[];
}

/** Everything the page chrome needs from the server side; passed in as JSON, since the function runs from its source text. */
export interface DocsChromeConfig {
  /** The raw OpenAPI document, e.g. `/api/docs-json`. */
  specUrl: string;
  /** The guide list route; its `/<slug>` serves one guide as a route-less spec. */
  guidesUrl: string;
  /** The Mermaid bundle, or null to show diagram sources as text. */
  mermaidUrl: string | null;
  /** Prefix of the localStorage keys for the theme and the folded sidebar. */
  storageKey: string;
  labels: DocsLabels;
  /** Swagger UI's own English texts (buttons, headings) and what to show instead. */
  uiText: Record<string, string>;
}

/** Every text the chrome shows or reads out; see DEFAULT_LABELS in docs-ui.ts. */
export interface DocsLabels {
  menu: string;
  sidebar: string;
  overview: string;
  sections: string;
  filter: string;
  noMatch: string;
  skip: string;
  rawSpec: string;
  /** The per-group download link's accessible name. */
  downloadGroup: string;
  /** The first item of each API group: every parameter of its routes on one page. */
  parameters: string;
  /** The button that saves a response's example as a .json file. */
  downloadExample: string;
  toLight: string;
  toDark: string;
}

/**
 * Docs-site chrome around Swagger UI, after Docusaurus: a top bar with a theme switch, a sidebar of the
 * guides from docs/ and of the sections grouped as in `x-tagGroups`, and the item in view marked. A guide
 * is shown by loading it as a route-less spec, so Swagger UI renders its Markdown. Runs in the browser
 * from its own source text (`toString`), so it must not reach anything outside its body.
 */
export function installDocsChrome(config: DocsChromeConfig): void {
  const { labels } = config;
  const THEME_KEY = `${config.storageKey}-theme`;
  const FOLDED_KEY = `${config.storageKey}-sidebar-folded`;
  // Matches the CSS breakpoint: below it the sidebar is a drawer, above it a column that can be folded away.
  const narrow = matchMedia('(max-width: 996px)');
  const NAVBAR_OFFSET = 76;
  const ICON = {
    menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>',
    sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    chevron:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    download:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
  };

  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  // The reader's pick, else the system's. Storage can be blocked (private windows): the pick then lasts the visit.
  let picked: string | null = null;
  try {
    picked = localStorage.getItem(THEME_KEY);
  } catch {
    picked = null;
  }
  const isDark = () => (picked ? picked === 'dark' : system.matches);
  const applyTheme = () => root.classList.toggle('dark-mode', isDark());
  applyTheme();
  system.addEventListener('change', applyTheme);

  const make = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    attributes: Record<string, string> = {},
  ) => {
    const node = document.createElement(tag);
    node.className = className;
    for (const [name, value] of Object.entries(attributes))
      node.setAttribute(name, value);
    return node;
  };
  const API_SPEC = config.specUrl;
  // Swagger UI's deep linking rewrites `#guide/...` to `#/guide/...` on load: keep the link as it came.
  const arrivedAt = location.hash;
  const GUIDES = config.guidesUrl;
  const deepLink = (tag: string) => `#/${tag.replace(/\s/g, '%20')}`;
  // GitHub's heading anchors, which the links inside docs/ were written against.
  const anchorOf = (text: string) =>
    text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
  const idHeadings = () => {
    const seen = new Map<string, number>();
    for (const heading of document.querySelectorAll(
      '.swagger-ui .info .description :is(h1, h2, h3, h4)',
    )) {
      const base = anchorOf(heading.textContent);
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      heading.id = count ? `${base}-${String(count)}` : base;
    }
  };
  /** Runs `then` once `ready` holds, checking every 50 ms for at most five seconds. */
  const when = (ready: () => boolean, then: () => void) => {
    const started = Date.now();
    const poll = () => {
      if (ready()) then();
      else if (Date.now() - started < 5_000) setTimeout(poll, 50);
    };
    poll();
  };

  // Mermaid blocks in docs/ (```mermaid) become diagrams; the bundle loads once, on the first page that has one.
  // '' when the server has no Mermaid bundle: diagram blocks then stay as their source.
  const MERMAID_SRC = config.mermaidUrl ?? '';
  const MERMAID_START =
    /^\s*(%%\{.*\}%%\s*)?(erDiagram|flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(-v2)?|gantt|pie|journey|mindmap|timeline)\b/;
  let mermaidLoaded: Promise<MermaidApi> | null = null;
  const loadMermaid = () =>
    (mermaidLoaded ??= new Promise<MermaidApi>((done, fail) => {
      const script = make('script', '', { src: MERMAID_SRC });
      script.addEventListener('load', () => {
        const api = window.mermaid;
        if (!api) {
          fail(new Error(`${MERMAID_SRC} did not define mermaid`));
          return;
        }
        // Diagrams in the page's typeface (`--dk-font`).
        api.initialize({
          startOnLoad: false,
          theme: 'neutral',
          fontFamily: getComputedStyle(document.body).fontFamily,
        });
        done(api);
      });
      script.addEventListener('error', () => {
        mermaidLoaded = null;
        fail(new Error(`${MERMAID_SRC} did not load`));
      });
      document.head.append(script);
    }));
  const drawDiagrams = () => {
    // Swagger UI's sanitizer drops the fence's language class, so a block is known by its first statement.
    const blocks = [
      ...document.querySelectorAll('.swagger-ui .info .description pre > code'),
    ].filter((code) => MERMAID_START.test(code.textContent));
    if (!blocks.length || !MERMAID_SRC) return;
    // Swagger UI writes the description as HTML in one piece, so nodes swapped here go with the next page.
    const nodes = blocks.map((code) => {
      const diagram = make('div', 'dk-diagram');
      const chart = make('div', 'mermaid');
      chart.textContent = code.textContent;
      diagram.append(chart);
      code.parentElement?.replaceWith(diagram);
      return chart;
    });
    loadMermaid()
      .then((api) => api.run({ nodes }))
      .then(() => {
        // A wide diagram opens at its middle, where the tables are, not at an empty corner.
        for (const chart of nodes) {
          const box = chart.parentElement;
          if (!box) continue;
          box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
        }
      })
      .catch((error: unknown) => {
        // The source stays readable when drawing fails.
        console.warn('docs: diagrams not drawn', error);
        for (const chart of nodes) chart.classList.add('dk-diagram-source');
      });
  };

  const build = (ui: SwaggerUi, guides: GuideEntry[]) => {
    const spec = ui.specSelectors.specJson().toJS();
    const body = document.body;
    // The guide on screen, or '' while the API reference is.
    let shownGuide = '';

    let folded = false;
    try {
      folded = localStorage.getItem(FOLDED_KEY) === '1';
    } catch {
      folded = false;
    }
    body.classList.toggle('dk-sidebar-folded', folded);
    /** Whether the sidebar is on screen: the drawer when narrow, the column otherwise. */
    const sidebarShown = () =>
      narrow.matches ? body.classList.contains('dk-drawer-open') : !folded;
    const paintMenuButton = () => {
      menuButton.setAttribute('aria-expanded', String(sidebarShown()));
    };
    const closeDrawer = () => {
      body.classList.remove('dk-drawer-open');
      paintMenuButton();
    };

    // Top bar: brand, version, raw spec, theme.
    const navbar = make('header', 'dk-navbar');
    const menuButton = make('button', 'dk-icon-button dk-menu', {
      type: 'button',
      'aria-label': labels.menu,
      'aria-expanded': 'false',
      'aria-controls': 'dk-sidebar',
    });
    menuButton.innerHTML = ICON.menu;
    menuButton.addEventListener('click', () => {
      if (narrow.matches) body.classList.toggle('dk-drawer-open');
      else {
        folded = !folded;
        body.classList.toggle('dk-sidebar-folded', folded);
        try {
          localStorage.setItem(FOLDED_KEY, folded ? '1' : '0');
        } catch {
          // Kept for this visit only, as with the theme.
        }
      }
      paintMenuButton();
    });
    narrow.addEventListener('change', paintMenuButton);
    paintMenuButton();
    const brand = make('a', 'dk-brand', { href: '#' });
    brand.append(make('span', 'dk-logo', { 'aria-hidden': 'true' }));
    brand.append(spec.info?.title ?? 'API');
    brand.addEventListener('click', (event) => {
      event.preventDefault();
      // Back at the top nothing is picked: the mark follows the scroll again.
      pinned = undefined;
      showApi(() => {
        scrollTo({ top: 0 });
        markActive();
      });
    });
    const version = make('span', 'dk-badge');
    version.textContent = `v${spec.info?.version ?? ''}`;
    const spacer = make('span', 'dk-spacer');
    const rawSpec = make('a', 'dk-navlink', {
      href: API_SPEC,
      target: '_blank',
      rel: 'noopener',
    });
    rawSpec.textContent = labels.rawSpec;
    const themeButton = make('button', 'dk-icon-button', { type: 'button' });
    const paintThemeButton = () => {
      const dark = isDark();
      themeButton.innerHTML = dark ? ICON.sun : ICON.moon;
      themeButton.setAttribute(
        'aria-label',
        dark ? labels.toLight : labels.toDark,
      );
    };
    themeButton.addEventListener('click', () => {
      picked = isDark() ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_KEY, picked);
      } catch {
        // Kept in memory only; see `picked`.
      }
      applyTheme();
      paintThemeButton();
    });
    system.addEventListener('change', paintThemeButton);
    paintThemeButton();
    navbar.append(menuButton, brand, version, spacer, rawSpec, themeButton);

    // Sidebar: the opening page's headings, then each group's sections.
    const sidebar = make('nav', 'dk-sidebar', {
      id: 'dk-sidebar',
      'aria-label': labels.sidebar,
    });
    const links = new Map<string, HTMLAnchorElement>();
    const groupsShown: { group: HTMLElement; list: HTMLElement }[] = [];
    let pinned: string | undefined;
    const addGroup = (
      title: string,
      items: { label: string; key: string; href: string; go: () => void }[],
      /** A link to the group's own spec file, for API groups. */
      download?: string,
    ) => {
      if (!items.length) return;
      const group = make('div', 'dk-group');
      // A module of one section is a single link, not a group holding one item of the same name.
      const flat = items.length === 1 && items[0].label === title;
      const toggle = make('button', 'dk-group-title', {
        type: 'button',
        'aria-expanded': 'true',
      });
      toggle.innerHTML = ICON.chevron;
      toggle.append(title);
      const list = make(
        'ul',
        flat ? 'dk-group-items dk-flat' : 'dk-group-items',
      );
      toggle.addEventListener('click', () => {
        const open = toggle.getAttribute('aria-expanded') !== 'true';
        toggle.setAttribute('aria-expanded', String(open));
        list.hidden = !open;
      });
      const file = download
        ? make('a', 'dk-group-download', {
            href: download,
            download: '',
            'aria-label': `${labels.downloadGroup}: ${title}`,
            title: labels.downloadGroup,
          })
        : undefined;
      if (file) {
        file.innerHTML = ICON.download;
        file.append('JSON');
      }
      for (const item of items) {
        const link = make('a', flat ? 'dk-link dk-module-link' : 'dk-link', {
          href: item.href,
        });
        link.textContent = item.label;
        link.addEventListener('click', (event) => {
          event.preventDefault();
          closeDrawer();
          pinned = item.key;
          item.go();
          requestAnimationFrame(markActive);
        });
        links.set(item.key, link);
        const entry = make('li', '');
        // The full section name is searched too: the link shows only its last part.
        entry.dataset.search = `${item.label} ${item.key}`.toLowerCase();
        entry.append(link);
        if (flat && file) entry.append(file);
        list.append(entry);
      }
      if (flat) group.append(list);
      else if (file) {
        const head = make('div', 'dk-group-head');
        head.append(toggle, file);
        group.append(head, list);
      } else group.append(toggle, list);
      sidebar.append(group);
      groupsShown.push({ group, list });
    };

    // A box at the top of the sidebar narrows the links to those whose name holds the typed text.
    const search = make('input', 'dk-search', {
      type: 'search',
      placeholder: labels.filter,
      'aria-label': labels.filter,
      autocomplete: 'off',
    });
    const noMatch = make('p', 'dk-search-empty', { role: 'status' });
    noMatch.hidden = true;
    noMatch.textContent = labels.noMatch;
    search.addEventListener('input', () => {
      const query = search.value.trim().toLowerCase();
      let anyShown = false;
      for (const { group, list } of groupsShown) {
        let shown = 0;
        for (const entry of list.children) {
          if (!(entry instanceof HTMLElement)) continue;
          entry.hidden = !!query && !entry.dataset.search?.includes(query);
          if (!entry.hidden) shown++;
        }
        group.hidden = !shown;
        // A folded group opens while a filter is typed, else its matches stay hidden.
        if (query && shown) list.hidden = false;
        anyShown ||= shown > 0;
      }
      noMatch.hidden = anyShown;
    });
    sidebar.append(search, noMatch);

    const reveal = (target: Element | null) => {
      if (!(target instanceof HTMLElement)) return;
      target.scrollIntoView({ block: 'start' });
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    };
    /** Brings the API reference back if a guide is on screen, then runs `then`. */
    const showApi = (then: () => void) => {
      if (!shownGuide) {
        then();
        return;
      }
      shownGuide = '';
      body.classList.remove('dk-guide', 'dk-wide');
      history.replaceState(null, '', location.pathname + location.search);
      ui.specActions.download(API_SPEC);
      when(
        () => !!document.querySelector('.swagger-ui .opblock-tag'),
        () => {
          idHeadings();
          then();
        },
      );
    };
    /** Shows a guide in place of the reference, at one of its headings when given. */
    const showGuide = (guide: GuideEntry, heading?: string) => {
      const scroll = () => {
        history.replaceState(
          null,
          '',
          `#guide/${guide.slug}${heading ? `/${heading}` : ''}`,
        );
        const target = heading && document.getElementById(heading);
        if (target) reveal(target);
        else scrollTo({ top: 0 });
      };
      pinned = `guide:${guide.slug}`;
      if (shownGuide === guide.slug) {
        scroll();
        return;
      }
      shownGuide = guide.slug;
      body.classList.add('dk-guide');
      // A parameter page is one wide table: it takes the full width, not the prose measure.
      body.classList.toggle('dk-wide', guide.slug.startsWith('parameters-'));
      ui.specActions.download(`${GUIDES}/${encodeURIComponent(guide.slug)}`);
      when(
        () =>
          !document.querySelector('.swagger-ui .opblock-tag') &&
          (
            document.querySelector('.swagger-ui .info .title')?.textContent ??
            ''
          ).startsWith(guide.title),
        () => {
          idHeadings();
          drawDiagrams();
          scroll();
          markActive();
        },
      );
    };
    const openGuideLink = (hash: string) => {
      const [slug, heading] = decodeURIComponent(hash)
        .replace(/^#guide\//, '')
        .split('/');
      const guide = guides.find((g) => g.slug === slug);
      if (guide) showGuide(guide, heading);
      return !!guide;
    };

    idHeadings();
    const intro = [
      ...document.querySelectorAll('.swagger-ui .info .description h2'),
    ];
    addGroup(
      labels.overview,
      intro.map(({ id, textContent }) => ({
        label: textContent,
        key: `#${id}`,
        href: `#${id}`,
        go: () => {
          showApi(() => {
            reveal(document.getElementById(id));
          });
        },
      })),
    );
    for (const group of new Set(guides.map((g) => g.group)))
      addGroup(
        group,
        guides
          .filter((g) => g.group === group)
          .map((guide) => ({
            label: guide.title,
            key: `guide:${guide.slug}`,
            href: `#guide/${guide.slug}`,
            go: () => {
              showGuide(guide);
            },
          })),
      );
    /** Opens and scrolls to a section; `rewriteHash` false keeps a shared link's route part. */
    const openSection = (tag: string, rewriteHash = true) => {
      ui.layoutActions.show(['operations-tag', tag], true);
      if (rewriteHash) history.replaceState(null, '', deepLink(tag));
      requestAnimationFrame(() => {
        reveal(
          document.querySelector(`.opblock-tag[data-tag="${CSS.escape(tag)}"]`),
        );
      });
    };
    const groups = spec['x-tagGroups'] ?? [
      { name: labels.sections, tags: (spec.tags ?? []).map((t) => t.name) },
    ];
    for (const group of groups) {
      const module = group['x-module'] ?? group.name;
      // Served by the guides route, built from the contract (module-parameters.ts); its title must match.
      const parameters: GuideEntry = {
        slug: `parameters-${module}`,
        title: `${group.name} · ${labels.parameters}`,
        group: group.name,
      };
      guides.push(parameters);
      addGroup(
        group.name,
        [
          {
            label: labels.parameters,
            key: `guide:${parameters.slug}`,
            href: `#guide/${parameters.slug}`,
            go: () => {
              showGuide(parameters);
            },
          },
          ...group.tags.map((tag) => ({
            label: tag.split(' · ').at(-1) ?? tag,
            key: tag,
            href: deepLink(tag),
            go: () => {
              showApi(() => {
                openSection(tag);
              });
            },
          })),
        ],
        `${API_SPEC}/${encodeURIComponent(module)}`,
      );
    }

    const backdrop = make('div', 'dk-backdrop', { 'aria-hidden': 'true' });
    backdrop.addEventListener('click', closeDrawer);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeDrawer();
    });
    // First stop for the Tab key: past the top bar and the sidebar's links, straight to the reference.
    const skip = make('a', 'dk-skip', { href: '#swagger-ui' });
    skip.textContent = labels.skip;
    skip.addEventListener('click', (event) => {
      event.preventDefault();
      reveal(document.getElementById('swagger-ui'));
    });
    body.prepend(skip, navbar, sidebar, backdrop);

    // Mark the section whose heading last passed under the top bar. A section picked in the sidebar stays
    // marked until the reader scrolls: near the page end its heading cannot reach the top bar.
    let active: HTMLAnchorElement | undefined;
    let queued = false;
    const markActive = () => {
      queued = false;
      let current = shownGuide ? `guide:${shownGuide}` : pinned;
      if (!current)
        for (const heading of document.querySelectorAll<HTMLElement>(
          '.swagger-ui .info .description h2, .swagger-ui .opblock-tag',
        ))
          if (heading.getBoundingClientRect().top <= NAVBAR_OFFSET + 8)
            current = heading.dataset.tag ?? `#${heading.id}`;
      const next = current ? links.get(current) : undefined;
      if (next === active) return;
      active?.removeAttribute('aria-current');
      next?.setAttribute('aria-current', 'location');
      next?.scrollIntoView({ block: 'nearest' });
      active = next;
    };
    for (const input of ['wheel', 'touchmove', 'keydown'])
      addEventListener(input, () => (pinned = undefined), { passive: true });
    addEventListener(
      'scroll',
      () => {
        if (!queued) requestAnimationFrame(markActive);
        queued = true;
      },
      { passive: true },
    );
    markActive();

    // Links between guides (`#guide/<slug>[/<heading>]`) stay on this page.
    document.addEventListener('click', (event) => {
      const link =
        event.target instanceof Element &&
        event.target.closest<HTMLAnchorElement>(
          '.swagger-ui a[href^="#guide/"]',
        );
      if (link && openGuideLink(link.getAttribute('href') ?? '')) {
        event.preventDefault();
        closeDrawer();
      }
    });
    // Swagger UI opens Markdown links in a new tab; a route link on a parameter page stays on this one.
    document.addEventListener('click', (event) => {
      const link =
        event.target instanceof Element &&
        event.target.closest<HTMLAnchorElement>(
          '.swagger-ui .info .description a[href^="#/"]',
        );
      if (!link) return;
      event.preventDefault();
      location.hash = link.getAttribute('href') ?? '';
    });
    // A section link (`#/Section[/route]`) opens that section: Swagger UI neither scrolls there on load nor follows a
    // later hash change. A route in the link stays in the address bar on load; from a guide the section link replaces it.
    const openLinkedSection = (hash: string, keepHash: boolean) => {
      const linked = decodeURIComponent(hash.slice(2)).split('/')[0];
      if (!linked || !links.has(linked)) return;
      pinned = linked;
      showApi(() => {
        openSection(linked, !keepHash);
      });
      markActive();
    };
    addEventListener('hashchange', () => {
      if (location.hash.startsWith('#guide/')) openGuideLink(location.hash);
      else if (location.hash.startsWith('#/'))
        openLinkedSection(location.hash, !shownGuide);
    });

    if (arrivedAt.startsWith('#guide/') && openGuideLink(arrivedAt)) return;
    openLinkedSection(arrivedAt, true);
  };

  // Swagger UI has no translations: swap its own texts as it renders them, never inside code or examples.
  const translate = (root: Node) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue?.trim();
      const local = text ? config.uiText[text] : undefined;
      if (
        local &&
        !node.parentElement?.closest('pre, code, textarea, .microlight')
      )
        node.nodeValue = node.nodeValue?.replace(text ?? '', local) ?? local;
    }
  };
  // A response opens on its example, not its schema: the fields are described where they are sent (the request
  // body) and on the module's parameter page.
  const openExamples = (root: Element) => {
    for (const tab of root.querySelectorAll<HTMLButtonElement>(
      '.responses-wrapper .model-example button.tablinks[data-name="example"]',
    )) {
      const box = tab.closest<HTMLElement>('.model-example');
      // Once per box, so a reader who picks the schema keeps it.
      if (!box || box.dataset.dkExample) continue;
      box.dataset.dkExample = '1';
      if (tab.getAttribute('aria-selected') !== 'true') tab.click();
    }
  };
  // Each documented JSON example can be saved as `<operationId>-<code>.json`. `data-code` leaves out the live
  // "Try it out" response, which has Swagger's own download button.
  const addExampleDownloads = (root: Element) => {
    for (const row of root.querySelectorAll<HTMLElement>(
      '.responses-wrapper tr.response[data-code]',
    )) {
      const code = row.querySelector<HTMLElement>(
        '.model-example .highlight-code',
      );
      const media =
        row.querySelector<HTMLSelectElement>(
          '.response-control-media-type select',
        )?.value ?? '';
      if (!code || !/[/+]json$/.test(media)) continue;
      if (code.querySelector('.dk-example-download')) continue;
      const operation =
        code.closest('.opblock')?.id.split('-').at(-1) ?? 'response';
      const name = `${operation}-${row.dataset.code ?? ''}.json`;
      const button = make('button', 'dk-example-download', {
        type: 'button',
        'aria-label': `${labels.downloadExample}: ${name}`,
      });
      button.innerHTML = ICON.download;
      button.append(labels.downloadExample);
      button.addEventListener('click', () => {
        const text = code.querySelector('code')?.textContent ?? '';
        const file = URL.createObjectURL(
          new Blob([text], { type: 'application/json' }),
        );
        make('a', '', { href: file, download: name }).click();
        // Revoked on the next task: revoking at once can cancel the download in some browsers.
        setTimeout(() => {
          URL.revokeObjectURL(file);
        });
      });
      code.append(button);
    }
  };
  new MutationObserver((changes) => {
    for (const change of changes)
      for (const added of change.addedNodes) {
        translate(added);
        // From the enclosing responses, so a box rendered after its row (or a re-rendered one) is found too.
        const parent = added.parentElement;
        if (!parent) continue;
        const root = parent.closest('.responses-wrapper') ?? parent;
        openExamples(root);
        addExampleDownloads(root);
      }
  }).observe(document.body, { childList: true, subtree: true });
  translate(document.body);

  // Swagger UI renders after load; wait for its first section heading, at most ten seconds.
  addEventListener('load', () => {
    const started = Date.now();
    const poll = () => {
      const ui = window.ui;
      if (ui && document.querySelector('.swagger-ui .opblock-tag'))
        // Without the guide list the reference still works, only without the guides.
        void fetch(GUIDES)
          .then((response) => (response.ok ? response.json() : []))
          .catch(() => [])
          .then((guides: GuideEntry[]) => {
            build(ui, guides);
          });
      else if (Date.now() - started < 10_000) setTimeout(poll, 100);
    };
    poll();
  });
}
