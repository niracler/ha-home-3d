import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatUniqueSubtitle,
  isRedundantBrand,
  isRedundantModelOrNote,
  MUSEUM_CANONICAL_CATEGORIES,
  normalizeMuseumCategory,
  pickUniqueComment,
} from '../src/state/copy-dedupe.ts';

test('brand alias deduplication suppresses redundant bilingual prefixes', () => {
  assert.equal(isRedundantBrand('宜家大鲨鱼 BLÅHAJ 100cm', 'IKEA'), true);
  assert.equal(isRedundantBrand('米家扫地机 5', 'Xiaomi'), true);
  assert.equal(isRedundantBrand('Nintendo Switch 2', 'Nintendo'), true);
  assert.equal(isRedundantBrand('Switch 底座主机', 'Nintendo'), false);
});

test('model deduplication preserves numeric versions and symbol-only notes', () => {
  assert.equal(isRedundantModelOrNote('小米空气净化器 5', '小米空气净化器 6'), false);
  assert.equal(isRedundantModelOrNote('空气净化器 15', '空气净化器 5'), false);
  assert.equal(isRedundantModelOrNote('智能插座 v12', '智能插座 v2'), false);
  assert.equal(isRedundantModelOrNote('树莓派 4B', '🍓'), false);
  assert.equal(isRedundantModelOrNote('小米空净 5', '空气净化器 5'), true);
  assert.equal(isRedundantModelOrNote('宜家大鲨鱼 BLÅHAJ 100cm', '100cm 宜家大鲨鱼'), true);
  assert.equal(formatUniqueSubtitle('小米空气净化器 15', '小米', '空气净化器 5'), '空气净化器 5');
});

test('formatUniqueSubtitle eliminates brand/model/room repetition cleanly', () => {
  assert.equal(
    formatUniqueSubtitle('Switch 底座主机', 'Nintendo', 'Nintendo Switch 2', '客厅'),
    'Nintendo Switch 2 · 客厅',
  );
  assert.equal(formatUniqueSubtitle('小米空净 5', '小米', '空气净化器 5', '卧室'), '卧室');
  assert.equal(formatUniqueSubtitle('宜家大鲨鱼 BLÅHAJ 100cm', 'IKEA', 'BLÅHAJ 大鲨鱼 100cm', '卧室'), '卧室');
  assert.equal(formatUniqueSubtitle('卧室甜甜圈壁灯', 'IKEA', 'VARMBLIXT', '卧室'), 'IKEA · VARMBLIXT');
});

test('pickUniqueComment prefers rich museum comment and drops exact title echoes', () => {
  assert.equal(pickUniqueComment('大鲨鱼', '陪睡担当', '大鲨鱼'), '陪睡担当');
  assert.equal(pickUniqueComment('米家扫地机 5 基站', undefined, '米家扫地机 5 基站'), undefined);
  assert.equal(pickUniqueComment('树莓派 4B', undefined, '🍓'), '🍓');
});

test('normalizeMuseumCategory maps legacy labels into the 4 canonical buckets', () => {
  assert.deepEqual([...MUSEUM_CANONICAL_CATEGORIES], ['藏品', '数码', '家电', '家居']);
  assert.equal(normalizeMuseumCategory('二次元收藏', '家居'), '藏品');
  assert.equal(normalizeMuseumCategory('桌搭外设', '家居'), '数码');
  assert.equal(normalizeMuseumCategory('空气清洁', '家居'), '家电');
  assert.equal(normalizeMuseumCategory('睡眠家居', '藏品'), '家居');
});
