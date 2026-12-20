import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChatCompletionRequestBody,
  buildTranslationRequestBody,
  collectAiCandidates,
  collectAiChangelogCandidates,
  extractChatCompletionText,
  mergeAiItemMap,
  parseJsonFromModelText,
  shouldRetryChatWithoutJsonMode,
  shouldFallbackToChatCompletions
} from './fill-ai-item-map.mjs';

test('collectAiCandidates 跳过已有手动或 AI 映射，并按正文与页脚去重', () => {
  const unmappedItems = [
    {
      section: 'Keyboard',
      group: 'General Controls',
      key: 'CtrlX CtrlK',
      desc: 'Kill background agents'
    },
    {
      section: 'Keyboard',
      group: 'General Controls',
      key: 'CtrlX CtrlK',
      desc: 'Kill background agents'
    },
    {
      section: 'Footer',
      group: 'Permission Modes',
      key: 'acceptEdits',
      desc: 'auto-accept edits'
    },
    {
      section: 'Footer',
      group: 'Permission Modes',
      key: 'default',
      desc: 'prompts'
    },
    {
      section: 'Config',
      group: 'Special',
      key: 'manual-key',
      desc: 'Already covered manually'
    },
    {
      section: 'Config',
      group: 'Special',
      key: 'ai-key',
      desc: 'Already covered by ai map'
    },
    {
      section: 'Config',
      group: 'Special',
      key: 'empty-desc',
      desc: ''
    }
  ];

  const { candidates, conflicts } = collectAiCandidates({
    unmappedItems,
    itemMap: {
      'manual-key': {
        desc: '手动'
      },
      default: {
        footerDesc: '每次提示'
      }
    },
    aiItemMap: {
      'ai-key': {
        desc: 'AI 已有'
      }
    }
  });

  assert.deepEqual(candidates, [
    {
      key: 'acceptEdits',
      scope: 'footer',
      section: 'Footer',
      group: 'Permission Modes',
      desc: 'auto-accept edits'
    },
    {
      key: 'CtrlX CtrlK',
      scope: 'section',
      section: 'Keyboard',
      group: 'General Controls',
      desc: 'Kill background agents'
    }
  ]);
  assert.deepEqual(conflicts, []);
});

test('collectAiCandidates 遇到同 key 同 scope 不同描述时保留首次出现并记录告警', () => {
  const { candidates, conflicts } = collectAiCandidates({
    unmappedItems: [
      {
        section: 'Slash',
        group: 'Session',
        key: '/foo',
        desc: 'First desc'
      },
      {
        section: 'Slash',
        group: 'Special',
        key: '/foo',
        desc: 'Second desc'
      }
    ],
    itemMap: {},
    aiItemMap: {}
  });

  assert.deepEqual(candidates, [
    {
      key: '/foo',
      scope: 'section',
      section: 'Slash',
      group: 'Session',
      desc: 'First desc'
    }
  ]);
  assert.deepEqual(conflicts, [
    {
      key: '/foo',
      scope: 'section',
      descs: ['First desc', 'Second desc']
    }
  ]);
});

test('collectAiChangelogCandidates 跳过已有手动或 AI 映射，并按原文去重', () => {
  const candidates = collectAiChangelogCandidates({
    changelog: [
      'Manual entry',
      'AI entry',
      'Fresh entry',
      'Fresh entry'
    ],
    changelogMap: {
      'Manual entry': '手动条目'
    },
    changelogAiMap: {
      'AI entry': 'AI 条目'
    }
  });

  assert.deepEqual(candidates, ['Fresh entry']);
});

test('parseJsonFromModelText 支持 markdown fenced json', () => {
  const parsed = parseJsonFromModelText('```json\n{\"CtrlX CtrlK\":{\"desc\":\"终止后台 agents\"}}\n```');
  assert.deepEqual(parsed, {
    'CtrlX CtrlK': {
      desc: '终止后台 agents'
    }
  });
});

test('parseJsonFromModelText 遇到空响应时抛出可读错误', () => {
  assert.throws(
    () => parseJsonFromModelText(''),
    /模型未返回可解析的 JSON/
  );
});

test('buildTranslationRequestBody 显式要求 JSON object 输出', () => {
  const body = buildTranslationRequestBody({
    model: 'gpt-5-mini',
    batch: [
      {
        key: 'CtrlX CtrlK',
        scope: 'section',
        section: 'Keyboard',
        group: 'General Controls',
        desc: 'Kill background agents'
      }
    ]
  });

  assert.equal(body.model, 'gpt-5-mini');
  assert.equal(body.text?.format?.type, 'json_object');
  assert.match(body.input, /请直接输出 JSON 对象/);
});

test('shouldFallbackToChatCompletions 在 Responses completed 但 output 为空时返回 true', () => {
  assert.equal(
    shouldFallbackToChatCompletions({
      status: 'completed',
      output: []
    }),
    true
  );
  assert.equal(
    shouldFallbackToChatCompletions({
      status: 'completed',
      output: [{ type: 'message' }]
    }),
    false
  );
});

test('buildChatCompletionRequestBody 使用 messages + response_format json_object', () => {
  const body = buildChatCompletionRequestBody({
    model: 'gpt-5.4-mini-2026-03-17',
    batch: [
      {
        key: 'acceptEdits',
        scope: 'footer',
        section: 'Footer',
        group: 'Permission Modes',
        desc: 'auto-accept edits'
      }
    ]
  });

  assert.equal(body.model, 'gpt-5.4-mini-2026-03-17');
  assert.equal(body.response_format?.type, 'json_object');
  assert.equal(body.messages?.[0]?.role, 'user');
  assert.match(body.messages?.[0]?.content, /请直接输出 JSON 对象/);
});

test('extractChatCompletionText 提取 choices[0].message.content', () => {
  const text = extractChatCompletionText({
    choices: [
      {
        message: {
          content: '{"acceptEdits":{"footerDesc":"自动接受编辑"}}'
        }
      }
    ]
  });

  assert.equal(text, '{"acceptEdits":{"footerDesc":"自动接受编辑"}}');
});

test('shouldRetryChatWithoutJsonMode 在 assistant message 为空时返回 true', () => {
  assert.equal(
    shouldRetryChatWithoutJsonMode({
      choices: [
        {
          message: {
            role: 'assistant'
          },
          finish_reason: 'stop'
        }
      ]
    }),
    true
  );
  assert.equal(
    shouldRetryChatWithoutJsonMode({
      choices: [
        {
          message: {
            role: 'assistant',
            content: '{"ok":true}'
          },
          finish_reason: 'stop'
        }
      ]
    }),
    false
  );
});

test('buildChatCompletionRequestBody 在禁用 json mode 时不带 response_format', () => {
  const body = buildChatCompletionRequestBody({
    model: 'gpt-5.4',
    jsonMode: false,
    batch: [
      {
        key: 'CtrlX CtrlK',
        scope: 'section',
        section: 'Keyboard',
        group: 'General Controls',
        desc: 'Kill background agents'
      }
    ]
  });

  assert.equal(body.model, 'gpt-5.4');
  assert.equal('response_format' in body, false);
  assert.equal(body.messages?.[0]?.role, 'user');
});

test('mergeAiItemMap 合并并按 key 排序输出', () => {
  const merged = mergeAiItemMap(
    {
      zeta: {
        desc: '最后一个'
      }
    },
    {
      alpha: {
        desc: '第一个'
      }
    }
  );

  assert.deepEqual(Object.keys(merged), ['alpha', 'zeta']);
  assert.deepEqual(merged.alpha, { desc: '第一个' });
  assert.deepEqual(merged.zeta, { desc: '最后一个' });
});

test('同一键新增正文翻译时保留页脚翻译', () => {
  const value = mergeAiItemMap({ x: { footerDesc: '页脚' } }, { x: { desc: '正文' } });
  assert.deepEqual(value.x, { desc: '正文', footerDesc: '页脚' });
});

test('冲突保留首次遇到的顺序和不重复的描述', () => {
  const unmappedItems = ['a', 'b', 'a', 'b', 'c'].map(desc => ({ key: 'x', desc }));
  const { conflicts } = collectAiCandidates({ unmappedItems });
  assert.deepEqual(conflicts, [{ key: 'x', scope: 'section', descs: ['a', 'b', 'c'] }]);
  assert.deepEqual(collectAiChangelogCandidates({ changelog: ['toString', '__proto__'] }), ['toString', '__proto__']);
});

test('解析错误不把响应内容写入日志', () => {
  assert.throws(() => parseJsonFromModelText('private-output'), error => !error.message.includes('private-output'));
});

test('分批翻译只收录指定字段，保留旧译文，失败时不写入半批结果', async (t) => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const cwd = mkdtempSync(join(tmpdir(), 'cc-quick-map-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const write = (file, value) => writeFileSync(join(cwd, file), JSON.stringify(value));
  const read = file => JSON.parse(readFileSync(join(cwd, file), 'utf8'));
  const itemFile = 'data/config/item-map.ai.json';
  const logFile = 'data/config/changelog-map.ai.json';
  mkdirSync(join(cwd, 'data/parsed'), { recursive: true });
  mkdirSync(join(cwd, 'data/config'));
  write('data/config/item-map.json', {});
  write('data/config/changelog-map.json', {});
  write('data/parsed/upstream.json', { changelog: ['entry'] });
  write('data/parsed/unmapped-items.json', [
    { section: 'Footer', key: 'x', desc: 'note' },
    { section: 'Commands', key: 'x', desc: 'command' }
  ]);
  writeFileSync(join(cwd, 'mock.mjs'), `
    import assert from 'node:assert/strict';
    const replies = [
      { status: 'completed', output: [] },
      { choices: [{ message: { role: 'assistant' }, finish_reason: 'stop' }] },
      { choices: [{ message: { content: JSON.stringify({ x: { footerDesc: '页脚' } }) } }] },
      { output: [{ content: [{ text: JSON.stringify({ x: { desc: '正文', footerDesc: '多余' }, other: {} }) }] }] },
      { output_text: process.env.INVALID ? '{}' : JSON.stringify({ entry: '变更', other: '多余' }) }
    ];
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body);
      if (replies.length === 3) assert.ok(!body.response_format);
      return Response.json(replies.shift());
    };
  `);
  const run = invalid => execFileSync(process.execPath,
    ['--import', './mock.mjs', fileURLToPath(new URL('./fill-ai-item-map.mjs', import.meta.url))],
    { cwd, stdio: 'pipe', env: { OPENAI_API_KEY: 'test', INVALID: invalid } });
  write(itemFile, { saved: { desc: '已存' } });
  assert.throws(() => run('1'), /缺少有效条目/);
  assert.deepEqual(read(itemFile), { saved: { desc: '已存' } });
  run('');
  assert.deepEqual(read(itemFile), { saved: { desc: '已存' }, x: { footerDesc: '页脚', desc: '正文' } });
  assert.deepEqual(read(logFile), { entry: '变更' });
});

test('词表继承属性及显式空页脚译文不应阻止收集候选', () => {
  const itemMap = Object.create({ x: { desc: '继承的文本' } });
  itemMap.y = { desc: '正文', footerDesc: '' };
  const { candidates } = collectAiCandidates({ itemMap, unmappedItems: [
    { section: 'CLI', key: 'x', desc: 'new' },
    { section: 'Footer', key: 'y', desc: 'footnote' }
  ] });
  assert.deepEqual(candidates.map(item => item.key), ['y', 'x']);
});
