import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRINGS, detectLang, t, LANGS } from '../lib/i18n.js';

test('detectLang maps ru locales and defaults to en', () => {
  assert.equal(detectLang('ru-RU'), 'ru');
  assert.equal(detectLang('ru'), 'ru');
  assert.equal(detectLang('en-US'), 'en');
  assert.equal(detectLang('de-DE'), 'en');
  assert.equal(detectLang(''), 'en');
});

test('every EN key exists in RU and vice versa', () => {
  const en = Object.keys(STRINGS.en).sort();
  const ru = Object.keys(STRINGS.ru).sort();
  assert.deepEqual(ru, en);
  assert.ok(en.length >= 30, 'dictionary is non-trivial');
});

test('no empty strings in either dictionary', () => {
  for (const lang of LANGS) {
    for (const [k, v] of Object.entries(STRINGS[lang])) {
      assert.ok(typeof v === 'string' && v.length > 0, `${lang}.${k} is empty`);
    }
  }
});

test('t() falls back to EN then to the key itself', () => {
  assert.equal(t('ru', 'send'), STRINGS.ru.send);
  assert.equal(t('de', 'send'), STRINGS.en.send);
  assert.equal(t('ru', 'missing_key'), 'missing_key');
});

test('cancel UI strings exist in both languages', () => {
  // Sender-side abort shipped with three strings: the button label, its
  // localized aria-label, and the status shown after the abort.
  for (const key of ['cancel', 'cancelAria', 'transferCancelled']) {
    assert.ok(STRINGS.en[key], `en.${key} is present`);
    assert.ok(STRINGS.ru[key], `ru.${key} is present`);
    assert.notEqual(STRINGS.en[key], STRINGS.ru[key], `${key} is actually translated`);
  }
});

test('receiver cancel strings are honest and translated', () => {
  // The receiver learns about the abort via a 'cancelled' control message
  // (or, on a silent drop, the disconnected status) — the sender-side
  // string must not claim more than that, and both sides are localized.
  assert.equal(STRINGS.en.transferCancelled, 'Transfer cancelled.');
  assert.equal(STRINGS.ru.transferCancelled, 'Передача отменена.');
  for (const key of ['senderCancelled', 'senderDisconnected']) {
    assert.ok(STRINGS.en[key], `en.${key} is present`);
    assert.ok(STRINGS.ru[key], `ru.${key} is present`);
    assert.notEqual(STRINGS.en[key], STRINGS.ru[key], `${key} is actually translated`);
  }
});
