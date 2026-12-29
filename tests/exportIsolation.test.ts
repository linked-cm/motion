/**
 * The size and load guard. Importing the core pulls in nothing from
 * `./runtime` or `./adapters/*`, so a page that only needs the contract or
 * the vocabulary ships no player; and no source file imports anything but
 * the package's own files and its declared dependencies.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(__dirname, '..', 'src');
const manifest = JSON.parse(readFileSync(resolve(__dirname, '..', 'package.json'), 'utf8'));
const DECLARED = new Set([...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.peerDependencies ?? {})]);

const filesIn = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });
const sources = filesIn(SRC).filter((f) => /\.ts$/.test(f));

export const specifiersOf = (text: string): string[] => {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const out: string[] = [];
  for (const m of code.matchAll(/(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]/g)) out.push(m[1]!);
  for (const m of code.matchAll(/import\s*['"]([^'"]+)['"]/g)) out.push(m[1]!);
  for (const m of code.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push(m[1]!);
  return out;
};
const resolveRelative = (from: string, specifier: string): string => {
  const base = resolve(dirname(from), specifier);
  for (const candidate of [base.replace(/\.js$/, '.ts'), `${base}.ts`, join(base, 'index.ts'), base])
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      /* not this one */
    }
  return base;
};
const packageOf = (specifier: string) => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/');

const reached = (entry: string): string[] => {
  const seen = new Set<string>();
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const s of specifiersOf(readFileSync(file, 'utf8'))) if (s.startsWith('.')) walk(resolveRelative(file, s));
  };
  walk(entry);
  return [...seen];
};

describe('the package imports only itself and what it declares', () => {
  it.each(sources.map((f) => [relative(SRC, f), f] as const))('%s', (_name, file) => {
    const outside = specifiersOf(readFileSync(file, 'utf8')).filter((s) =>
      s.startsWith('.') ? !resolveRelative(file, s).startsWith(`${SRC}/`) : !DECLARED.has(packageOf(s))
    );
    expect(outside).toEqual([]);
  });
});

describe('importing the core pulls in no runtime or adapter', () => {
  it('the core entry reaches no player (static graph)', () => {
    const files = reached(join(SRC, 'index.ts')).map((f) => relative(SRC, f));
    expect(files).toContain('runtimeVocabulary.ts');
    expect(files.filter((f) => f === 'runtime.ts' || f.startsWith('adapters/'))).toEqual([]);
  });

  it('the runtime reaches only the contract', () => {
    expect(reached(join(SRC, 'runtime.ts')).map((f) => relative(SRC, f)).sort()).toEqual(['runtime.ts', 'runtimeContract.ts']);
  });

  it('the vocabulary and the migration load no Turtle and no library', () => {
    expect(reached(join(SRC, 'migration.ts')).map((f) => relative(SRC, f)).sort()).toEqual(['migration.ts', 'vocabulary.ts']);
    expect(specifiersOf(readFileSync(join(SRC, 'vocabulary.ts'), 'utf8'))).toEqual([]);
  });

  it('would catch the core importing the runtime (positive control)', () => {
    const leak = specifiersOf("export * from './runtime.js';").map((s) => relative(SRC, resolveRelative(join(SRC, 'index.ts'), s)));
    expect(leak).toEqual(['runtime.ts']);
  });

  it('the module graph agrees: loading the core loads no adapter module', async () => {
    const core = await import('../src/index');
    expect(typeof core.runtimesCovering).toBe('function');
    expect(Object.keys(core)).not.toContain('webAnimationsRuntime');
  });
});

describe('the Motion library is imported by one page script, never by the package', () => {
  const LIBRARY = ['motion', 'framer-motion', 'motion-dom'];
  const names = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  it('no package source imports the library, the adapter included', () => {
    const importing = sources.filter((f) => specifiersOf(readFileSync(f, 'utf8')).some((s) => LIBRARY.includes(packageOf(s))));
    expect(importing.map((f) => relative(SRC, f))).toEqual([]);
  });

  it('only the Motion adapter names the library in code (the page script it writes imports it)', () => {
    const naming = sources.filter((f) => !f.endsWith('turtle.ts') && /['"`](motion|framer-motion\/dom)['"`]/.test(names(readFileSync(f, 'utf8'))));
    expect(naming.map((f) => relative(SRC, f))).toEqual(['adapters/motion.ts']);
  });

  it('the adapter reaches only the contract', () => {
    expect(reached(join(SRC, 'adapters', 'motion.ts')).map((f) => relative(SRC, f)).sort()).toEqual(['adapters/motion.ts', 'runtimeContract.ts']);
  });

  it('the library is an optional peer, never a dependency, so the core needs none', () => {
    for (const library of ['motion', 'framer-motion']) {
      expect(manifest.dependencies?.[library]).toBeUndefined();
      expect(manifest.peerDependencies?.[library]).toBeDefined();
      expect(manifest.peerDependenciesMeta?.[library]).toEqual({ optional: true });
    }
  });

  it('loading the core or the runtime loads no adapter (module graph)', async () => {
    const runtime = await import('../src/runtime');
    expect(Object.keys(runtime)).toEqual(['webAnimationsRuntime']);
    const core = await import('../src/index');
    expect(Object.keys(core)).not.toContain('motionAdapter');
    expect(Object.keys(core)).not.toContain('createAdapter');
  });

  it('would catch a source importing the library (positive control)', () => {
    expect(specifiersOf("import { animate } from 'framer-motion/dom';").map(packageOf)).toEqual(['framer-motion']);
  });
});
