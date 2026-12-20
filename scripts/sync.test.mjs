import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('完整同步从抓取开始，异常页面不能覆盖上次生成的结果', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'cc-quick-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const path of ['data/config', 'templates']) {
    cpSync(new URL('../' + path, import.meta.url), join(cwd, path), { recursive: true });
  }
  const snapshot = readFileSync(new URL('./fixtures/storyfox.html', import.meta.url), 'utf8');
  const run = (html) => {
    writeFileSync(join(cwd, 'mock.mjs'), `
      globalThis.fetch = async url => new Response(url.includes('storyfox') ? ${JSON.stringify(html)} : 'log');
    `);
    execFileSync(process.execPath, ['--import', './mock.mjs', fileURLToPath(new URL('./sync.mjs', import.meta.url))],
      { cwd, stdio: 'pipe' });
  };
  run(snapshot);
  const read = (file) => readFileSync(join(cwd, file), 'utf8');
  const page = read('index.html');
  assert.match(page, /取消当前输入或生成/);
  assert.match(page, /v1\.2\.3/);
  assert.equal(read('data/upstream/changelog.html'), 'log');
  assert.equal(JSON.parse(read('data/parsed/upstream.json')).sections.length, 8);
  assert.equal(JSON.parse(read('data/generated/localized.json')).footer.length, 2);
  assert.ok(JSON.parse(read('data/parsed/unmapped-items.json')).some(item => item.key === 'example'));
  assert.throws(() => run(snapshot.replace(/<main[^>]*>[^]*?<\/main>/, '<main class="main-grid"></main>')), /main-grid/);
  assert.equal(read('index.html'), page);
  const template = 'templates/index.template.html';
  writeFileSync(join(cwd, template), read(template).replace('{{SECTIONS_HTML}}', ''));
  assert.throws(() => run(snapshot), /SECTIONS_HTML/);
  assert.equal(read('index.html'), page);
});
