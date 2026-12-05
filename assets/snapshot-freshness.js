/* The market snapshot workflow runs at :17 and :47 UTC.
 * Warn after two expected runs + a 10-minute publication buffer.
 * This checks age only; a recent snapshot is not a live price.
 */
const snapshotFreshness = (() => {
  const staleAfterMinutes = 70;
  const futureToleranceMs = 5 * 60_000;

  function parseTime(value) {
    if (typeof value !== 'string') return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
    if (!m || m[0] !== value) return null;
    const [, year, month, day] = m.map(Number);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]) return null;
    const timestamp = Date.parse(value);
    // Date.parse normalizes some impossible ISO times, e.g. 24:00.
    if (!Number.isFinite(timestamp) || Number(value.slice(11, 13)) > 23) return null;
    return timestamp;
  }

  function classify(value, now = Date.now()) {
    const time = parseTime(value);
    if (time === null || time - now > futureToleranceMs) return 'unknown';
    return now - time >= staleAfterMinutes * 60_000 ? 'stale' : 'within_window';
  }

  function watch(notice) {
    let value = notice.dataset.snapshotTimestamp;
    let failed = false;
    function render() {
      const state = classify(value);
      const failure = failed ? '暂未能刷新行情。' : '';
      let message;
      if (state === 'stale') {
        message = `${failure}快照已过期（至少 ${staleAfterMinutes} 分钟未更新），仅供参考，并非实时行情。`;
      } else if (state === 'unknown') {
        message = `${failure}快照时间缺失、无效或异常，无法确认数据时效。`;
      } else {
        message = failed ? '暂未能刷新行情；显示上次快照，并非实时行情。' : '';
      }
      if (notice.textContent !== message) notice.textContent = message;
      notice.hidden = !message;
    }
    let ready = Object.hasOwn(notice.dataset, 'snapshotTimestamp');
    if (ready) render();
    // Recheck the age of the displayed snapshot, without making network requests.
    setInterval(() => { if (ready) render(); }, 30_000);
    return {
      update(timestamp) {
        ready = true;
        value = timestamp;
        failed = false;
        render();
      },
      onFailure() {
        ready = true;
        failed = true;
        render();
      },
    };
  }

  return { parseTime, classify, watch };
})();
