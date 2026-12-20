import { readFile, mkdir } from 'node:fs/promises';
import * as cheerio from 'cheerio';
import { isMain, writeJson } from './files.mjs';

export function normalizeText(text = '') {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

function parseSectionId(className, title = '') {
  const name = className.split(' ').find(token => token.startsWith('section-'));
  return name?.slice('section-'.length) || title.toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-').replace(/^-+|-+$/g, '');
}

function nodeLabel(node) {
  return normalizeText(node.attr('class') || node[0].tagName);
}

function parseRowItem($, row) {
  // 常见行的字段都是直接子节点。嵌套或带多个类名时仍按原选择器查找。
  function field(parent, name) {
    const direct = parent[0]?.children.find(child => child.attribs?.class === name);
    return direct ? $(direct) : parent.find('.' + name).first();
  }
  const key = normalizeText(field(row, 'key').text());
  const description = field(row, 'desc');
  const badgeNode = field(description, 'badge-new');
  const badge = badgeNode.length ? normalizeText(badgeNode.text()) : null;
  const added = badgeNode.attr('data-added') || null;
  badgeNode.remove();
  const desc = normalizeText(description.text());
  if (!key && !desc) throw new Error('row 缺少 key 和 desc');
  if ((!key || !desc) && normalizeText(row.text()) !== (key || desc)) {
    throw new Error('row 包含无法识别的键或说明');
  }
  return { key, desc, badge, added };
}

function parseSection($, section) {
  const className = normalizeText(section.attr('class'));
  const header = section.children('.section-header').first();
  const content = section.children('.section-content').first();
  const title = normalizeText(header.text());
  if (!title) throw new Error(`section 缺少 section-header: ${className}`);
  if (!content.length) throw new Error(`section 缺少 section-content: ${className}`);
  const id = parseSectionId(className, title);
  if (!id) throw new Error(`section 缺少有效 id: ${title}`);

  const groups = [];
  for (const child of content.children()) {
    const node = $(child);
    if (node.hasClass('sub-header')) {
      groups.push({ title: normalizeText(node.text()), items: [] });
      continue;
    }
    if (!node.hasClass('row')) {
      throw new Error(`section-content 包含不受支持的子节点: ${nodeLabel(node)}`);
    }
    if (!groups.length) groups.push({ title: '', items: [] });
    const { items } = groups.at(-1);
    const last = items.at(-1);
    const item = parseRowItem($, node);
    // 仅合并同一分组内相邻的 key 行和说明行。
    if (last?.key && !last.desc && !item.key && item.desc) {
      items[items.length - 1] = { ...item, key: last.key };
    } else {
      items.push(item);
    }
  }
  return { id, className, title, groups };
}

function parseFooter($) {
  const rows = [];
  for (const element of $('.footer').first().children('.footer-row')) {
    const row = $(element);
    const label = row.children('.footer-label').first();
    if (!label.length) continue;
    const items = row.children('.footer-item').toArray().map(element => {
      const item = $(element);
      const codeEl = item.find('code').first();
      const code = normalizeText(codeEl.text());
      if (!code) throw new Error('footer-item 缺少 code');
      codeEl.remove();
      return { code, desc: normalizeText(item.text()) };
    });
    rows.push({ label: normalizeText(label.text()).replace(/:$/, '').trim(), items });
  }
  return rows;
}

export function parsePage(html) {
  const $ = cheerio.load(html);
  function required(name) {
    const node = $('.' + name).first();
    if (!node.length) throw new Error(`缺少必需节点: ${name}`);
    return node;
  }
  function requiredText(name) {
    const text = normalizeText(required(name).text());
    if (!text) throw new Error(`缺少必需文本: ${name}`);
    return text;
  }

  const version = requiredText('version-info');
  const lastUpdated = requiredText('last-updated');
  const changelog = required('changelog-list').children('li').toArray().map(el => normalizeText($(el).text()));
  const sections = [];
  const layout = [];
  const ids = new Set();
  function addSection(element) {
    const section = parseSection($, $(element));
    if (ids.has(section.id)) throw new Error(`section id 重复: ${section.id}`);
    ids.add(section.id);
    sections.push(section);
    return section.id;
  }

  for (const child of required('main-grid').children()) {
    const node = $(child);
    if (node.is('section')) {
      const id = addSection(child);
      const { className, title } = sections.at(-1);
      layout.push({ type: 'section', id, className, title });
      continue;
    }
    const children = node.children('section.section');
    if (!children.length) throw new Error(`main-grid 包含不受支持的子节点: ${nodeLabel(node)}`);
    const unsupported = node.children().not('section.section');
    if (unsupported.length) {
      const labels = unsupported.toArray().map(el => nodeLabel($(el))).join(', ');
      throw new Error(`wrapper 包含不受支持的子节点: ${nodeLabel(node)} -> ${labels}`);
    }
    const className = normalizeText(node.attr('class'));
    layout.push({
      type: 'wrapper', id: parseSectionId(className) || null,
      className: className || null, children: children.toArray().map(addSection)
    });
  }
  return { version, lastUpdated, changelog, layout, sections, footer: parseFooter($) };
}

export async function main() {
  const parsed = parsePage(await readFile('data/upstream/storyfox.html', 'utf8'));
  if (!parsed.sections.length || parsed.sections.some(s => !s.groups.some(g => g.items.length))) {
    throw new Error('main-grid 存在空分区或缺少正文，停止生成');
  }
  await mkdir('data/parsed', { recursive: true });
  await writeJson('data/parsed/upstream.json', parsed);
  console.log('已解析上游页面');
}

if (isMain(import.meta.url)) await main();
