import { readFile, writeFile } from 'node:fs/promises';
import { isMain, readJson } from './files.mjs';

export function escapeHtml(value = '') {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function badgeHtml(item = {}) {
  if (!item.badge) {
    return '';
  }
  return `<span class="badge-new" data-added="${escapeHtml(item.added || '')}">${escapeHtml(item.badge)}</span>`;
}

const CHANGELOG_URL = 'https://code.claude.com/docs/en/changelog';

function renderKey(keyText = '') {
  const plain = () => `<span class="key">${escapeHtml(keyText)}</span>`;
  const value = String(keyText ?? '').trim();
  if (/^\/\S|^--|[.:~"<]/.test(value)) return plain();

  const hold = value === 'Space (hold)';
  const separator = value.includes(' / ') ? ' / ' : ' ';
  const parts = [];
  for (let chord of hold ? ['Space'] : value.split(separator)) {
    chord = chord.trim();
    if (parts.length) parts.push(`<span class="key-joiner">${separator}</span>`);
    // 只有整个组合键都能识别时才渲染键帽。
    while (true) {
      const prefix = chord.match(/^(Ctrl|Shift|Alt|Esc|Space|⇧|⌥|\\)/)?.[0];
      if (!prefix && !/^(Tab|Enter|↑↓|←→|[A-Z/!@])$/.test(chord)) return plain();
      parts.push(`<span class="keycap">${prefix || chord}</span>`);
      if (!prefix || prefix === chord) break;
      chord = chord.slice(prefix.length);
    }
  }
  if (hold) parts.push('<span class="key-joiner"> (hold)</span>');
  return `<span class="key key-chord">${parts.join('')}</span>`;
}

function slugify(value = '') {
  const normalized = String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

  return normalized || 'item';
}

function sectionAnchorId(section) {
  return `section-${slugify(section.id || section.title || 'section')}`;
}

function renderFooterItem(item) {
  const descHtml = item.desc ? ` ${escapeHtml(item.desc)}` : '';
  return `<span class="footer-item"><code>${escapeHtml(item.code)}</code>${descHtml}</span>`;
}

function renderFooter(localized) {
  return (localized.footer ?? [])
    .map((row) => {
      const items = (row.items ?? []).map(renderFooterItem).join('\n        <span class="footer-sep">·</span>\n        ');
      if (!items) return '';
      return `<div class="footer-row">\n        <span class="footer-label">${escapeHtml(row.label)}:</span>\n        ${items}\n      </div>`;
    })
    .filter(Boolean)
    .join('\n\n      ');
}

function renderVersionInfo(versionText = '') {
  const value = String(versionText ?? '').trim();
  if (!value) return '';

  const match = value.match(/^(.*?)(v\d+(?:\.\d+)+)$/i);
  if (!match) return `<span class="version-label">${escapeHtml(value)}</span>`;

  const label = match[1].trim();
  const version = match[2].trim();
  const labelHtml = label ? `<span class="version-label">${escapeHtml(label)}</span>` : '';
  return `${labelHtml}<span class="version-badge">${escapeHtml(version)}</span>`;
}

function renderSectionSwitcher(orderedSections) {
  const items = orderedSections
    .map((section, index) => {
      const sectionId = sectionAnchorId(section);
      const isActive = index === 0;
      return `<li class="section-switcher-item"><button class="section-switcher-btn${isActive ? ' active' : ''}" type="button" data-section-target="${escapeHtml(sectionId)}" aria-pressed="${isActive ? 'true' : 'false'}">${escapeHtml(section.title)}</button></li>`;
    })
    .join('\n        ');

  return `<nav class="section-switcher" aria-label="速查主题切换"><ul class="section-switcher-list">${items}</ul></nav>`;
}

export function renderSection(section, anchors = new Set()) {
  const anchorId = sectionAnchorId(section);
  function groupAnchor(title) {
    const base = `${anchorId}-group-${slugify(title)}`;
    let id = base;
    for (let n = 2; anchors.has(id); n++) id = `${base}-${n}`;
    anchors.add(id);
    return id;
  }

  const groupsHtml = (section.groups ?? [])
    .map((group) => {
      const groupTitle = group.title
        ? `<h3 class="group-title" id="${groupAnchor(group.title)}">${escapeHtml(group.title)}</h3>`
        : '';
      const rowsHtml = (group.items ?? [])
        .map((item) => {
          const descHtml = item.desc ? ` <span class="desc">${escapeHtml(item.desc)}${badgeHtml(item)}</span>` : '';
          return `<div class="row">${renderKey(item.key)}${descHtml}</div>`;
        })
        .join('\n            ');
      return `<section class="section-group">\n              ${groupTitle}\n              <div class="group-rows">\n                ${rowsHtml}\n              </div>\n            </section>`;
    })
    .join('\n\n            ');

  const isKeyboard = anchorId === 'section-keyboard';
  const osToggleHtml = isKeyboard
    ? `\n            <div class="os-toggle" id="osToggle" aria-label="系统快捷键切换">
              <button class="os-btn active" type="button" data-os="mac" title="Mac 快捷键" aria-label="切换到 Mac 快捷键">
                <svg width="16" height="16" viewBox="0 0 814 1000" fill="currentColor" aria-hidden="true"><path d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57.8-155.5-127.4c-58.4-83-106.3-211.5-106.3-334.2 0-196.5 127.8-300.9 253.3-300.9 66.8 0 122.4 43.4 164.1 43.4 39.5 0 101.1-46 176.2-46 28.5 0 130.9 2.6 198.3 99.1zm-169.5-92.8c31.2-37 52.4-88.1 52.4-139.3 0-7.1-.6-14.3-1.9-20.1-50 1.6-109.2 33.3-145 75.1-25.8 29.3-52.4 79.8-52.4 131.6 0 7.8.6 15.6 1.3 18.2 2.6.6 6.4 1.3 10.3 1.3 44.7 0 101.1-30.5 135.3-66.8z"/></svg>
              </button>
              <button class="os-btn" type="button" data-os="win" title="Windows 快捷键" aria-label="切换到 Windows 快捷键">
                <svg width="16" height="16" viewBox="0 0 88 88" fill="currentColor" aria-hidden="true"><path d="M0 12.402l35.687-4.86.016 34.423-35.67.203zm35.67 33.529l.028 34.453L.028 71.48l-.026-25.55zm4.326-39.025L87.314 0v41.527l-47.318.376zm47.329 39.349l-.011 41.34-47.318-6.678-.066-34.739z"/></svg>
              </button>
            </div>`
    : '';

  return `<section class="${escapeHtml(section.className || 'section')}" data-section-panel="${escapeHtml(anchorId)}" aria-labelledby="${escapeHtml(anchorId)}">\n          <header class="section-header">\n            <h2 class="section-title" id="${escapeHtml(anchorId)}">${escapeHtml(section.title)}</h2>${osToggleHtml}\n          </header>\n          <div class="section-content">\n            ${groupsHtml}\n          </div>\n        </section>`;
}

export function renderPage(template, localized) {
  if (!Array.isArray(localized.layout)) throw new Error('localized.layout 必须是数组');
  const sections = localized.sections ?? [];
  const byId = new Map(sections.map(section => [section.id, section]));
  const anchors = new Set(sections.map(sectionAnchorId));
  if (byId.size !== sections.length || anchors.size !== sections.length) {
    throw new Error('section id 重复或锚点冲突');
  }

  const ordered = [];
  function renderById(id) {
    const section = byId.get(id);
    if (!section) throw new Error(`layout 引用了不存在的 section 或重复引用: ${id}`);
    byId.delete(id);
    ordered.push(section);
    return renderSection(section, anchors);
  }
  const sectionsHtml = localized.layout.map(item => {
    if (item.type === 'section') return renderById(item.id);
    if (item.type !== 'wrapper') throw new Error(`不支持的 layout 类型: ${item.type}`);
    const children = (item.children ?? []).map(renderById).join('\n        ');
    const attr = item.className ? ` class="${escapeHtml(item.className)}"` : '';
    return `<div${attr}>\n        ${children}\n      </div>`;
  }).join('\n\n      ');
  if (byId.size) throw new Error(`layout 遗漏分区: ${[...byId.keys()].join(', ')}`);

  const fields = {
    VERSION_HTML: renderVersionInfo(localized.version || 'Claude Code'),
    LAST_UPDATED: escapeHtml(localized.lastUpdated),
    CHANGELOG_ITEMS: (localized.changelog ?? [])
      .map(item => `<li><a class="changelog-link" href="${CHANGELOG_URL}" target="_blank" rel="noreferrer noopener">${escapeHtml(item)}</a></li>`)
      .join('\n        '),
    SECTION_SWITCHER_HTML: renderSectionSwitcher(ordered),
    SECTIONS_HTML: sectionsHtml,
    FOOTER_HTML: renderFooter(localized)
  };
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (token, key) => fields[key] ?? token);
}

export async function main() {
  const template = await readFile('templates/index.template.html', 'utf8');
  const localized = await readJson('data/generated/localized.json');
  if (!localized.sections?.length) throw new Error('缺少正文，停止生成');
  for (const field of ['VERSION_HTML', 'LAST_UPDATED', 'CHANGELOG_ITEMS', 'SECTION_SWITCHER_HTML', 'SECTIONS_HTML', 'FOOTER_HTML']) {
    if (template.split(`{{${field}}}`).length !== 2) throw new Error(`模板占位符缺少或重复: ${field}`);
  }
  await writeFile('index.html', renderPage(template, localized));
  console.log('已生成 index.html');
}

if (isMain(import.meta.url)) await main();
