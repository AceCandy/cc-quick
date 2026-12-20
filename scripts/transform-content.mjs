import { mkdir } from 'node:fs/promises';
import { isMain, readJson, writeJson } from './files.mjs';

function compileTerms(terms) {
  const entries = Object.entries(terms ?? {}).filter(([key]) => key).sort(([a], [b]) => b.length - a.length);
  if (!entries.length) return text => text;

  // 正则只用于跳过完全未命中的描述，实际替换仍按长词优先、逐条生效。
  const pattern = entries.map(([key]) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const matches = new RegExp(pattern);
  return text => {
    if (!matches.test(text)) return text;
    for (const [source, target] of entries) {
      if (text.includes(source)) text = text.replaceAll(source, () => target);
    }
    return text;
  };
}

export function applyTerms(text, terms) {
  return compileTerms(terms)(text);
}

const months = 'january february march april may june july august september october november december'.split(' ');

function formatLastUpdated(value) {
  const text = String(value ?? '').trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const english = text.match(/^Last updated:\s+([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})$/i);
  if (!iso && !english) return text;
  const year = iso ? iso[1] : english[3];
  const month = iso ? Number(iso[2]) : months.indexOf(english[1].toLowerCase()) + 1;
  const day = Number(iso ? iso[3] : english[2]);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return text;
  return `最近更新：${year}年${month}月${day}日`;
}

function lookup(map, key) {
  return map && Object.hasOwn(map, key) ? map[key] : undefined;
}

export function mappedDesc(map, key, footer) {
  const entry = lookup(map, key);
  return footer ? entry?.footerDesc ?? entry?.desc : entry?.desc;
}

export function transformUpstream(upstream, maps = {}) {
  const { sectionMap, groupTitleMap, changelogMap, changelogAiMap, itemMap, aiItemMap, terms } = maps ?? {};
  const unmappedItems = [];
  let replaceTerms;

  function localize(key, desc, section, group, footer = false) {
    const mapped = mappedDesc(itemMap, key, footer) || mappedDesc(aiItemMap, key, footer);
    if (mapped) return mapped;
    unmappedItems.push({ section, group, key, desc });
    if (!desc) return desc;
    replaceTerms ??= compileTerms(terms);
    return replaceTerms(desc);
  }

  const sections = (upstream.sections ?? []).map(({ id, className, title, groups }) => ({
    id, className, title: lookup(sectionMap, title) || title,
    groups: (groups ?? []).map(group => ({
      title: lookup(groupTitleMap, group.title) || group.title,
      items: (group.items ?? []).map(({ key, desc, badge, added }) => ({
        key, desc: localize(key, desc, title, group.title), badge, added
      }))
    }))
  }));
  const footer = (upstream.footer ?? []).map(({ label, items }) => ({
    label: lookup(sectionMap, label) || label,
    items: (items ?? []).map(({ code, desc }) => ({
      code, desc: localize(code, desc, 'Footer', label, true)
    }))
  }));
  const changelog = (upstream.changelog ?? []).map(entry =>
    lookup(changelogMap, entry) || lookup(changelogAiMap, entry) || entry
  );
  const localized = {
    version: upstream.version, lastUpdated: formatLastUpdated(upstream.lastUpdated),
    changelog, layout: upstream.layout, sections, footer
  };
  return { localized, unmappedItems };
}

export async function readMaps() {
  const paths = {
    sectionMap: 'section-map', groupTitleMap: 'group-title-map', terms: 'terms',
    changelogMap: 'changelog-map', changelogAiMap: 'changelog-map.ai',
    itemMap: 'item-map', aiItemMap: 'item-map.ai'
  };
  return Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([key, name]) =>
    [key, await readJson(`data/config/${name}.json`)]
  )));
}

export async function main() {
  const [upstream, maps] = await Promise.all([readJson('data/parsed/upstream.json'), readMaps()]);
  const { localized, unmappedItems } = transformUpstream(upstream, maps);
  await mkdir('data/generated', { recursive: true });
  await Promise.all([
    writeJson('data/generated/localized.json', localized),
    writeJson('data/parsed/unmapped-items.json', unmappedItems)
  ]);
  console.log(`已转换内容，未命中条目 ${unmappedItems.length} 个`);
}

if (isMain(import.meta.url)) await main();
