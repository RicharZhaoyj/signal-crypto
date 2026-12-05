const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../assets/snapshot-freshness.js'), 'utf8');
const baseline = Date.parse('2026-12-05T10:00:00Z');
function fixture(timestamp) {
  let now = baseline;
  let tick;
  class Clock extends Date { static now() { return now; } }
  const context = vm.createContext({Date: Clock, setInterval(fn) { tick = fn; }});
  const freshness = vm.runInContext(source + '\nsnapshotFreshness', context);
  const dataset = timestamp === undefined ? {} : {snapshotTimestamp: timestamp};
  const notice = {dataset, hidden: false, textContent: 'Initial static notice'};
  return {
    freshness, notice,
    watch() { return freshness.watch(notice); },
    moveTo(time) { now = Date.parse(time); tick(); },
  };
}

test('classifies the exact stale boundary and accepts an explicit zone offset', () => {
  const {classify} = fixture().freshness;
  assert.equal(classify('2026-12-05T08:50:00.001Z'), 'within_window');
  assert.equal(classify('2026-12-05T16:50:00+08:00'), 'stale');
  assert.equal(classify('2026-12-04T23:00:00.123456+00:00'), 'stale');
});

test('unknown time cannot be reported as fresh', () => {
  const {classify} = fixture().freshness;
  for (const value of [null, '', '2026-12-05T10:00:00', '2026-02-30T10:00:00Z',
    '2026-12-05T24:00:00Z', '2026-12-05T09:00:00Z\n', '2026-12-05T09:00:00 Mars',
    '2026-12-05T10:05:00.001Z']) {
    assert.equal(classify(value), 'unknown', JSON.stringify(value));
  }
  assert.equal(classify('2026-12-05T10:05:00Z'), 'within_window');
});

test('homepage ages the embedded snapshot, retains its warning on refresh failure and clears on success', () => {
  const f = fixture('2026-12-05T09:00:00Z');
  const watch = f.watch();
  assert.equal(f.notice.hidden, true);
  f.moveTo('2026-12-05T10:10:00Z');
  assert.match(f.notice.textContent, /快照已过期/);
  watch.onFailure();
  assert.match(f.notice.textContent, /暂未能刷新行情.*快照已过期/);
  watch.update('2026-12-05T10:09:00Z');
  assert.equal(f.notice.hidden, true);
  watch.update(undefined);
  assert.match(f.notice.textContent, /无法确认数据时效/);
});

test('market board waits for a response before assessing freshness', () => {
  const f = fixture();
  const watch = f.watch();
  assert.equal(f.notice.textContent, 'Initial static notice');
  watch.onFailure();
  assert.match(f.notice.textContent, /暂未能刷新行情.*无法确认数据时效/);
});
