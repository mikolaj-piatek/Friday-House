// Helpers shared by check-boundaries.ts and generate-map.ts.
import { readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';

const SKIP_DIRS = new Set(['node_modules', 'dist', 'data', '.git']);

export function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

export function moduleIds(root: string): string[] {
  const dir = path.join(root, 'modules');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => statSync(path.join(dir, n)).isDirectory())
    .sort();
}

// Removes block comments and whole-line // comments (keeps URLs inside strings).
export function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

export function importSpecifiers(src: string): string[] {
  const code = stripComments(src);
  const out: string[] = [];
  const patterns = [
    /\b(?:import|export)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const re of patterns) for (const m of code.matchAll(re)) out.push(m[1]!);
  return out;
}

// Names of tables created by SQL text (CREATE TABLE / VIEW / INDEX / TRIGGER).
export function createdObjects(sql: string): { kind: string; name: string }[] {
  const re = /\bCREATE\s+(?:UNIQUE\s+)?(?:TEMP\s+|TEMPORARY\s+)?(TABLE|VIEW|INDEX|TRIGGER)\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?(\w+)/gi;
  return [...stripSqlComments(sql).matchAll(re)].map((m) => ({ kind: m[1]!.toUpperCase(), name: m[2]! }));
}

// Identifiers that follow SQL keywords referring to tables.
// In TypeScript only UPPERCASE keywords count, so English prose ("from") is ignored.
export function referencedTables(sql: string, anyCase = false): string[] {
  const re = new RegExp(
    '\\b(?:FROM|JOIN|INTO|UPDATE|TABLE|REFERENCES|ON)\\s+(?:IF\\s+(?:NOT\\s+)?EXISTS\\s+)?["`]?([A-Za-z_]\\w*)',
    anyCase ? 'gi' : 'g',
  );
  return [...sql.matchAll(re)].map((m) => m[1]!);
}

export function stripSqlComments(sql: string): string {
  return sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

export function lineCount(text: string): number {
  if (text.length === 0) return 0;
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}
