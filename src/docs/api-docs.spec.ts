import { apiDocsEnabled, loadApiSpec } from './api-docs.js';
import { moduleSpec } from './setup-docs.js';

const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

describe('loadApiSpec', () => {
  it('parses the contract, and every operation states its permission', () => {
    const spec = loadApiSpec();
    expect(spec.openapi).toBe('3.1.0');
    const operations = Object.values(spec.paths).flatMap((path) =>
      METHODS.flatMap((method) => (path[method] ? [path[method]] : [])),
    );
    expect(operations.length).toBeGreaterThan(0);
    for (const operation of operations)
      expect(operation).toHaveProperty('x-permission');
  });
});

describe('apiDocsEnabled', () => {
  it('is on outside production and off in it, unless API_DOCS says otherwise', () => {
    expect(apiDocsEnabled({})).toBe(true);
    expect(apiDocsEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(apiDocsEnabled({ NODE_ENV: 'production', API_DOCS: 'on' })).toBe(
      true,
    );
    expect(apiDocsEnabled({ API_DOCS: 'off' })).toBe(false);
    expect(() => apiDocsEnabled({ API_DOCS: 'true' })).toThrow(/on or off/);
  });
});

describe('moduleSpec', () => {
  it("keeps one group's operations and every component they reach", () => {
    const spec = loadApiSpec();
    const system = moduleSpec(spec, 'system');
    if (!system) throw new Error('no system group');
    expect(Object.keys(system.paths)).toEqual(
      expect.arrayContaining(['/health', '/version']),
    );
    const text = JSON.stringify(system);
    for (const [, section, name] of text.matchAll(
      /"#\/components\/(\w+)\/([^"]+)"/g,
    ))
      expect(
        Object.entries(system.components ?? {}).some(
          ([key, entries]) => key === section && name in entries,
        ),
      ).toBe(true);
    expect(moduleSpec(spec, 'no-such-group')).toBeNull();
  });
});
