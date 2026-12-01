import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const text = (path) => readFile(new URL(path, root), 'utf8');
const json = async (path) => JSON.parse(await text(path));

test('a checkout contains application source, migrations, docs and real workflows', async () => {
  for (const path of [
    'package.json', 'package-lock.json', 'next.config.ts', 'tsconfig.json',
    'postcss.config.mjs', 'vercel.json', '.env.example', '.nvmrc', '.gitignore',
    'src/app/page.tsx', 'src/app/layout.tsx', 'src/middleware.ts',
    'supabase/seed.sql', 'README.md', 'DEPLOYMENT.md', 'SECURITY.md',
    '.github/workflows/ci.yml', '.github/workflows/database-security.yml',
    '.github/workflows/repository-layout.yml',
  ]) {
    assert.ok((await stat(new URL(path, root))).isFile(), path);
  }
  const files = await readdir(root);
  assert.deepEqual(files.filter((name) => /\.(?:zip|tgz|tar|tar\.gz)$/i.test(name)), [],
    'Do not replace maintained source with a root archive');
  const migrations = (await readdir(new URL('supabase/migrations/', root)))
    .filter((name) => name.endsWith('.sql')).sort();
  assert.ok(migrations.length >= 8);
  const readme = await text('README.md');
  for (const migration of migrations) assert.ok(readme.includes(migration), migration);
});

test('root and isolated database lockfiles match their manifests', async () => {
  for (const prefix of ['', 'tests/database/']) {
    const manifest = await json(`${prefix}package.json`);
    const lock = await json(`${prefix}package-lock.json`);
    assert.equal(lock.lockfileVersion, 3);
    assert.equal(lock.name, manifest.name);
    for (const field of ['dependencies', 'devDependencies', 'engines']) {
      assert.deepEqual(lock.packages[''][field] ?? {}, manifest[field] ?? {}, `${prefix}${field}`);
    }
  }
});

test('Node version and CI agree with the root package', async () => {
  const version = (await text('.nvmrc')).trim();
  const manifest = await json('package.json');
  assert.equal(manifest.engines.node, `${version}.x`);
  assert.match(manifest.packageManager, /^npm@\d+\.\d+\.\d+$/);
  for (const file of ['ci.yml', 'database-security.yml', 'repository-layout.yml']) {
    const workflow = await text(`.github/workflows/${file}`);
    assert.match(workflow, /node-version-file: \.nvmrc/, file);
  }
});

test('secrets, dependencies and generated files are ignored but source is not', () => {
  const ignored = [
    '.env', '.env.local', '.env.production', 'tests/database/.env.local',
    'node_modules/example/index.js', 'tests/database/node_modules/example/index.js',
    '.next/server/app.js', '.vercel/project.json', '.netlify/state.json',
    '.cache/cache.json', 'coverage/index.html', 'playwright-report/index.html',
    'test-results/example.png', 'next-env.d.ts', 'tsconfig.tsbuildinfo',
    'npm-debug.log', 'zelvo-production-ready.zip',
  ];
  const maintained = [
    '.env.example', '.nvmrc', 'package-lock.json', 'src/app/page.tsx',
    'tests/database/package-lock.json', 'tests/repository/layout.check.mjs',
    'supabase/migrations/0008_restrict_sensitive_row_updates.sql',
    '.github/workflows/repository-layout.yml',
  ];
  for (const [paths, expected] of [[ignored, true], [maintained, false]]) {
    for (const path of paths) {
      const result = spawnSync('git', ['check-ignore', '--no-index', '--quiet', '--', path], {
        cwd: fileURLToPath(root), encoding: 'utf8',
      });
      assert.ifError(result.error);
      assert.ok(result.status === 0 || result.status === 1, result.stderr);
      assert.equal(result.status === 0, expected, path);
    }
  }
});
