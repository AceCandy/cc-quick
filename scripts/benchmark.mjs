import { deepStrictEqual } from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readMaps } from './transform-content.mjs';

const snapshot = existsSync('data/upstream/storyfox.html') ? 'data/upstream/storyfox.html' : 'scripts/fixtures/storyfox.html';
const html = readFileSync(snapshot, 'utf8');
const template = readFileSync('templates/index.template.html', 'utf8');
const maps = await readMaps();
const items = Array.from({ length: 5000 }, (_, i) => ({
  key: 'NEW_SETTING_' + i, desc: `Set timeout for new service ${i} (milliseconds)`
}));
const additions = { sections: [{ title: 'New', groups: [{ title: 'Settings', items }] }] };

async function workloads(root) {
  const load = name => import(pathToFileURL(resolve(root, 'scripts', name + '.mjs')));
  const { parsePage } = await load('parse-upstream');
  const { transformUpstream } = await load('transform-content');
  const { renderPage } = await load('build-page');
  const parsed = parsePage(html);
  const convert = input => transformUpstream(input, maps);
  const { localized } = convert(parsed);
  return {
    '解析、转换和生成': () => renderPage(template, convert(parsePage(html)).localized),
    '解析页面': () => parsePage(html),
    '转换内容': () => convert(parsed),
    '生成页面': () => renderPage(template, localized),
    '停用精确词表': () => transformUpstream(parsed, { terms: maps.terms }),
    '新增 5000 条未命中描述': () => convert(additions)
  };
}

const current = await workloads('.');
const baseline = process.argv[2] && await workloads(process.argv[2]);
console.log(`${process.version}，样本 ${snapshot}，预热 3 轮后取 9 轮中位数，不含网络和文件读写`);
for (const [name, run] of Object.entries(current)) {
  const tasks = baseline ? [baseline[name], run] : [run];
  if (baseline) deepStrictEqual(run(), baseline[name](), name + '输出有差异');
  const probe = performance.now();
  tasks[0]();
  const repeats = Math.min(100, Math.ceil(10 / (performance.now() - probe)));
  const samples = tasks.map(() => []);
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < tasks.length; i++) {
      const index = (i + round) % tasks.length;
      const start = performance.now();
      for (let j = 0; j < repeats; j++) tasks[index]();
      if (round >= 3) samples[index].push((performance.now() - start) / repeats);
    }
  }
  const times = samples.map(values => values.sort((a, b) => a - b)[4]);
  const ratio = baseline ? `，提速比 ${(times[0] / times[1]).toFixed(2)} 倍` : '';
  console.log(`${name}  ${times.map(ms => ms.toFixed(3) + ' ms').join(' → ')}${ratio}`);
}
