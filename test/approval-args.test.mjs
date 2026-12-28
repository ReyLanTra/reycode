import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvalKey, approvalText } from '../src/approval.mjs';
import { parseArgs } from '../src/cli/args.mjs';

test('"selalu" hanya untuk perintah yang sama persis', () => {
  assert.equal(approvalKey('run_command', { command: 'npm test' }), approvalKey('run_command', { command: 'npm test' }));
  assert.notEqual(approvalKey('run_command', { command: 'npm test' }), approvalKey('run_command', { command: 'npm test && rm -rf .' }));
  assert.notEqual(approvalKey('run_command', { command: 'ls' }), approvalKey('run_command', { command: 'ls -la' }));
});

test('kunci argumen stabil terhadap urutan kunci', () => {
  assert.equal(approvalKey('write_file', { path: 'a', content: 'x' }), approvalKey('write_file', { content: 'x', path: 'a' }));
  assert.notEqual(approvalKey('write_file', { path: 'a', content: 'x' }), approvalKey('write_file', { path: 'a', content: 'y' }));
});

test('teks approval tidak dipotong', () => {
  const long = 'echo ' + 'x'.repeat(500);
  assert.equal(approvalText('run_command', { command: long }), long);
});

test('parseArgs mode dasar', () => {
  assert.equal(parseArgs([]).mode, 'choose');
  assert.equal(parseArgs(['cli']).mode, 'cli');
  assert.deepEqual(parseArgs(['web', '--port', '5000']), { mode: 'web', port: 5000, profile: null });
  assert.deepEqual(parseArgs(['--port=5001', 'web']), { mode: 'web', port: 5001, profile: null });
  assert.equal(parseArgs(['jelaskan', 'proyek', 'ini']).prompt, 'jelaskan proyek ini');
  assert.equal(parseArgs(['--help']).mode, 'help');
  assert.equal(parseArgs(['--version']).mode, 'version');
});

test('parseArgs menolak flag ngawur dan argumen berlebih', () => {
  assert.throws(() => parseArgs(['--ngawur']), /tidak dikenal/);
  assert.throws(() => parseArgs(['cli', 'ekstra']), /berlebih/);
  assert.throws(() => parseArgs(['web', '--port', 'abc']), /--port/);
  assert.throws(() => parseArgs(['web', '--port', '99999']), /--port/);
});
