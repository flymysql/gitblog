import test from 'node:test';
import assert from 'node:assert/strict';
import { readmeIntro } from '../src/readme-intro.js';

test('README intro skips badges and navigation but keeps descriptive links and wrapped text', () => {
  const source = [
    '**English** · [简体中文](README.zh.md)', '# Project',
    '[![build](https://badges.test/ci)](https://example.org/actions)',
    'Maintained by [@someone](https://example.org) · [Docs](docs/)',
    'A **storage backend** for [SGLang](https://example.org),', 'with fast reads.',
    '', 'It uses `rdma_read`.', '', 'This third paragraph is omitted.'
  ];
  assert.equal(readmeIntro(source.join('\r\n')),
    'A storage backend for SGLang, with fast reads.\n\nIt uses rdma_read.');
});

test('Chinese intros retain quotations, discard credits and stop before later sections', () => {
  const source = [
    '---', 'title: Demo', '---', '视频工具', '=====',
    '[English](README.md) · **中文**', '由 [@someone](https://example.org) 维护 · [主页](/)',
    'Powered by Example', '![演示](sample.jpg)',
    '> 支持**修改角色**和制作分镜。', '', '## 安装', '在电脑上执行下面的命令。'
  ];
  assert.equal(readmeIntro(source.join('\n')), '支持修改角色和制作分镜。');
});

test('metadata, executable HTML and code-only files give no introduction', () => {
  assert.equal(readmeIntro(null), '');
  assert.equal(readmeIntro([
    '<h1>Example title</h1>', '<!-- private note -->', '<img src="x" onerror="alert(1)">',
    '<script>alert(123)</script>', '<style>body{color:red}</style>',
    '~~~bash', 'echo "ignored"', '~~~', '```', 'something else', '```',
    '    ./install.sh', '$ make install', 'npm install example'
  ].join('\n')), '');
});

test('long introductions prefer sentence boundaries and never cut an emoji in half', () => {
  const first = '存储'.repeat(90) + '。';
  assert.equal(readmeIntro(first + 'ab'.repeat(100)), first);
  const excerpt = readmeIntro('ab' + '🐔'.repeat(550));
  assert.equal(Array.from(excerpt).length, 350);
  assert.ok(excerpt.endsWith('🐔…'));
});
