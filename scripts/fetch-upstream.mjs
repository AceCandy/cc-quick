import { mkdir, writeFile } from 'node:fs/promises';
import { isMain, writeJson } from './files.mjs';

export const targets = [
  { url: 'https://cc.storyfox.cz/', path: 'data/upstream/storyfox.html' },
  { url: 'https://code.claude.com/docs/en/changelog', path: 'data/upstream/changelog.html' }
];

export function buildFetchUrl(url, timestamp = Date.now()) {
  const requestUrl = new URL(url);
  requestUrl.searchParams.set('__ccquick_ts', String(timestamp));
  return requestUrl.toString();
}

export async function fetchText(url, { fetchImpl = fetch, timestamp = Date.now() } = {}) {
  const response = await fetchImpl(buildFetchUrl(url, timestamp), {
    cache: 'no-store',
    headers: {
      'cache-control': 'no-cache, no-store, max-age=0',
      pragma: 'no-cache',
      'user-agent': 'cc-quick-sync/1.0'
    }
  });
  if (!response.ok) throw new Error(`抓取失败: ${url} -> ${response.status}`);
  return response.text();
}

export async function main({ fetchImpl = fetch, now = Date.now } = {}) {
  const timestamp = now();
  // 两个请求都成功后才替换本地快照。
  const pages = await Promise.all(targets.map(({ url }) => fetchText(url, { fetchImpl, timestamp })));
  await mkdir('data/upstream', { recursive: true });
  await Promise.all(targets.map(({ path }, i) => writeFile(path, pages[i])));
  await writeJson('data/upstream/fetched-at.json', { fetchedAt: new Date(timestamp).toISOString(), targets });
  console.log('已抓取上游页面');
}

if (isMain(import.meta.url)) await main();
