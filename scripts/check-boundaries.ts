// Enforces the architecture rules from CLAUDE.md. Exits with code 1 on any violation.
//  - rule 1: a module imports only its own files and the two core api.ts files
//  - rule 3: a module creates and touches only tables with its own prefix
//  - rule 4: core code never imports modules
//  - rule 5: source files have at most 300 lines
//  - CLAUDE.md limits: root 120 lines, any other 60 lines
//  - node:sqlite is imported only in server/core/db.ts
//  - modules/<id>/contract.ts has no imports
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { walk, moduleIds, importSpecifiers, createdObjects, referencedTables, stripSqlComments, stripComments, lineCount } from './lib/source.ts';

export type Violation = { file: string; rule: string; message: string };

const MAX_LINES = 300;
const MAX_ROOT_CLAUDE = 120;
const MAX_NESTED_CLAUDE = 60;
const CODE_EXT = new Set(['.ts', '.tsx', '.js', '.mjs', '.css', '.sql', '.html']);
const SOURCE_DIRS = ['server', 'web', 'modules', 'scripts'];
const APP_DIRS = ['server', 'web', 'modules'];
const CORE_APIS = ['server/core/api.ts', 'web/core/api.ts'];
const TEST_API = 'server/core/test/api.ts'; // only for modules/<id>/test/
const REQUIRED_MODULE_FILES = ['CLAUDE.md', 'manifest.ts', 'contract.ts', 'server.ts'];

function rel(root: string, file: string): string {
  return path.relative(root, file).split(path.sep).join('/');
}

function allowedPackages(root: string): Set<string> {
  const pkgFile = path.join(root, 'package.json');
  if (!existsSync(pkgFile)) return new Set();
  const pkg = JSON.parse(readFileSync(pkgFile, 'utf8')) as { dependencies?: Record<string, string> };
  return new Set(Object.keys(pkg.dependencies ?? {}));
}

function packageName(spec: string): string {
  const parts = spec.split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]!;
}

// Table name belongs to `owner` when it is `owner` or starts with `owner_`.
function ownerOf(name: string, owners: string[]): string | null {
  const lower = name.toLowerCase();
  return owners.find((o) => lower === o || lower.startsWith(o + '_')) ?? null;
}

export function checkBoundaries(root: string): Violation[] {
  const out: Violation[] = [];
  const ids = moduleIds(root);
  const owners = ['core', ...ids];
  const packages = allowedPackages(root);

  // Line limits for all source files.
  for (const dir of SOURCE_DIRS) {
    for (const file of walk(path.join(root, dir))) {
      const ext = path.extname(file);
      const r = rel(root, file);
      if (CODE_EXT.has(ext)) {
        const n = lineCount(readFileSync(file, 'utf8'));
        if (n > MAX_LINES) out.push({ file: r, rule: '5', message: `${n} lines (max ${MAX_LINES}); split by responsibility` });
      }
      if (path.basename(file) === 'CLAUDE.md') {
        const n = lineCount(readFileSync(file, 'utf8'));
        if (n > MAX_NESTED_CLAUDE) out.push({ file: r, rule: 'claude-md', message: `${n} lines (max ${MAX_NESTED_CLAUDE})` });
      }
    }
  }
  const rootClaude = path.join(root, 'CLAUDE.md');
  if (!existsSync(rootClaude)) out.push({ file: 'CLAUDE.md', rule: 'claude-md', message: 'missing' });
  else {
    const n = lineCount(readFileSync(rootClaude, 'utf8'));
    if (n > MAX_ROOT_CLAUDE) out.push({ file: 'CLAUDE.md', rule: 'claude-md', message: `${n} lines (max ${MAX_ROOT_CLAUDE})` });
  }

  // Imports in app code: node:sqlite only in db.ts; core never imports modules.
  for (const dir of APP_DIRS) {
    for (const file of walk(path.join(root, dir))) {
      if (!/\.(ts|tsx)$/.test(file)) continue;
      const r = rel(root, file);
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (spec === 'node:sqlite' && r !== 'server/core/db.ts') {
          out.push({ file: r, rule: 'db', message: 'node:sqlite may be imported only in server/core/db.ts' });
        }
        const isCore = r.startsWith('server/core/') || r.startsWith('web/core/');
        if (isCore && spec.startsWith('.')) {
          const target = rel(root, path.resolve(path.dirname(file), spec));
          if (target.startsWith('modules/')) {
            out.push({ file: r, rule: '4', message: `core must not import a module (${spec})` });
          }
        }
      }
    }
  }

  // Per-module rules.
  for (const id of ids) {
    const modDir = path.join(root, 'modules', id);
    for (const f of REQUIRED_MODULE_FILES) {
      if (!existsSync(path.join(modDir, f))) out.push({ file: `modules/${id}/${f}`, rule: 'structure', message: 'missing' });
    }
    const foreign = (name: string) => {
      const owner = ownerOf(name, owners);
      return owner !== null && owner !== id;
    };

    for (const file of walk(modDir)) {
      const r = rel(root, file);
      if (/\.(ts|tsx)$/.test(file)) {
        const src = readFileSync(file, 'utf8');
        if (r === `modules/${id}/contract.ts` && importSpecifiers(src).length > 0) {
          out.push({ file: r, rule: 'contract', message: 'contract.ts must not import anything (shared by server and browser)' });
        }
        for (const spec of importSpecifiers(src)) {
          if (spec.startsWith('.')) {
            const target = rel(root, path.resolve(path.dirname(file), spec));
            const testApi = target === TEST_API && r.startsWith(`modules/${id}/test/`);
            if (!target.startsWith(`modules/${id}/`) && !CORE_APIS.includes(target) && !testApi) {
              out.push({ file: r, rule: '1', message: `imports ${spec}; allowed: own files, server/core/api.ts, web/core/api.ts` });
            }
          } else if (spec.startsWith('/')) {
            out.push({ file: r, rule: '1', message: `absolute import ${spec}` });
          } else if (!spec.startsWith('node:') && !packages.has(packageName(spec))) {
            out.push({ file: r, rule: '1', message: `imports package ${spec} that is not a production dependency` });
          }
        }
        for (const t of referencedTables(stripComments(src))) {
          if (foreign(t)) out.push({ file: r, rule: '3', message: `uses table ${t} of another owner` });
        }
      }
      if (file.endsWith('.sql')) {
        const sql = stripSqlComments(readFileSync(file, 'utf8'));
        for (const o of createdObjects(sql)) {
          if (!o.name.toLowerCase().startsWith(`${id}_`)) {
            out.push({ file: r, rule: '3', message: `${o.kind} ${o.name} must start with "${id}_"` });
          }
        }
        for (const t of referencedTables(sql, true)) {
          if (foreign(t)) out.push({ file: r, rule: '3', message: `uses table ${t} of another owner` });
        }
      }
    }
  }

  // Core migrations create only core_ objects.
  for (const file of walk(path.join(root, 'server', 'core', 'migrations'))) {
    if (!file.endsWith('.sql')) continue;
    for (const o of createdObjects(readFileSync(file, 'utf8'))) {
      if (!o.name.toLowerCase().startsWith('core_')) {
        out.push({ file: rel(root, file), rule: '3', message: `${o.kind} ${o.name} must start with "core_"` });
      }
    }
  }
  return out;
}

if (import.meta.main) {
  const root = path.resolve(import.meta.dirname, '..');
  const violations = checkBoundaries(root);
  if (violations.length > 0) {
    console.error(`Boundary check failed (${violations.length}):`);
    for (const v of violations) console.error(`  [rule ${v.rule}] ${v.file}: ${v.message}`);
    process.exit(1);
  }
  console.log('Boundary check passed.');
}
