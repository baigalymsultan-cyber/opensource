import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIceConfig, iceParamFromSearch } from '../lib/ice.js';

test('absent or empty ice parameter yields an empty server list (feature off)', () => {
  assert.deepEqual(parseIceConfig(null), []);
  assert.deepEqual(parseIceConfig(undefined), []);
  assert.deepEqual(parseIceConfig(''), []);
});

test('parses a TURN server with credentials', () => {
  const json = JSON.stringify([{
    urls: 'turn:turn.example.com:3478',
    username: 'alice',
    credential: 'secret-pw',
  }]);
  const servers = parseIceConfig(encodeURIComponent(json));
  assert.deepEqual(servers, [{
    urls: ['turn:turn.example.com:3478'],
    username: 'alice',
    credential: 'secret-pw',
  }]);
});

test('parses multiple urls per server and STUN shorthand strings', () => {
  const json = JSON.stringify([
    { urls: ['stun:stun.example.com:3478', 'turns:turn.example.com:5349'] },
    'stun:global.stun.example.com',
  ]);
  const servers = parseIceConfig(encodeURIComponent(json));
  assert.equal(servers.length, 2);
  assert.deepEqual(servers[0].urls, ['stun:stun.example.com:3478', 'turns:turn.example.com:5349']);
  assert.deepEqual(servers[1], { urls: ['stun:global.stun.example.com'] });
});

test('rejects malformed configs with clear errors', () => {
  assert.throws(() => parseIceConfig('not json'), /not valid JSON/);
  assert.throws(() => parseIceConfig(encodeURIComponent('"just a string"')), /must be a JSON array/);
  assert.deepEqual(parseIceConfig(encodeURIComponent('[]')), []); // empty list = feature off
  assert.throws(() => parseIceConfig(encodeURIComponent('[{}]')), /invalid urls/);
  assert.throws(() => parseIceConfig(encodeURIComponent('[{"urls":"http://evil.example.com"}]')), /invalid urls/);
  assert.throws(() => parseIceConfig(encodeURIComponent('[{"urls":"ftp://x.example.com"}]')), /invalid urls/);
  assert.throws(() => parseIceConfig(encodeURIComponent('[{"urls":"turn:"}]')), /invalid urls/);
  assert.throws(() => parseIceConfig(encodeURIComponent('[{"urls":"turn:host","username":5}]')), /username must be a string/);
  assert.throws(() => parseIceConfig(encodeURIComponent('[{"urls":"turn:host","credential":null}]')), /credential must be a string/);
  assert.throws(() => parseIceConfig(encodeURIComponent('[42]')), /invalid urls/);
});

test('rejects oversized or excessive configs', () => {
  const nine = JSON.stringify(Array.from({ length: 9 }, () => 'stun:stun.example.com'));
  assert.throws(() => parseIceConfig(encodeURIComponent(nine)), /too many servers/);
  assert.throws(() => parseIceConfig(encodeURIComponent(`[${'x'.repeat(5000)}]`)), /too large/);
  assert.throws(() => parseIceConfig(encodeURIComponent('[{"urls":[' + Array.from({ length: 5 }, () => '"stun:s.example.com"').join(',') + ']}]')), /invalid urls/);
});

test('accepts realistic TURN forms and rejects wrong schemes', () => {
  assert.throws(() => parseIceConfig(encodeURIComponent('[{"urls":"http://evil.example.com"}]')), /invalid urls/);
  const tcp = JSON.stringify([{ urls: 'turn:turn.example.com:3478?transport=tcp', username: 'u', credential: 'p' }]);
  assert.equal(parseIceConfig(encodeURIComponent(tcp))[0].urls[0], 'turn:turn.example.com:3478?transport=tcp');
  const tls = JSON.stringify(['turns:turn.example.com:5349?transport=tcp']);
  assert.equal(parseIceConfig(encodeURIComponent(tls))[0].urls[0], 'turns:turn.example.com:5349?transport=tcp');
});

test('too many urls per server is rejected but four pass', () => {
  const four = JSON.stringify([{ urls: Array.from({ length: 4 }, (_, i) => `stun:s${i}.example.com`) }]);
  assert.equal(parseIceConfig(encodeURIComponent(four)).length, 1);
});

test('iceParamFromSearch reads the parameter (URLSearchParams decodes %xx)', () => {
  assert.deepEqual(parseIceConfig(iceParamFromSearch('?ice=%5B%5D')), []);
  assert.deepEqual(parseIceConfig(iceParamFromSearch('?ice=' + encodeURIComponent(JSON.stringify(['stun:stun.example.com'])))), [{ urls: ['stun:stun.example.com'] }]);
  assert.equal(iceParamFromSearch(''), null);
  assert.equal(iceParamFromSearch('?other=1'), null);
});
