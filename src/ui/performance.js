export function bindPerformancePanel(meter, i18n) {
  const el = id => document.getElementById(id);
  const tr = (ar, en) => i18n.rtl ? ar : en;
  const panel = el('perf-dialog');
  function refresh() {
    const data = meter.snapshot(__APP_VERSION__);
    for (const key of ['match', 'race']) {
      const stats = data[key], row = el('perf-' + key);
      row.replaceChildren();
      const heading = document.createElement('h3');
      heading.textContent = key === 'match' ? tr('المباراة', 'Battle') : tr('الرالي', 'Rally');
      const score = document.createElement('strong');
      const details = document.createElement('div');
      if (stats.samples < 30) {
        score.textContent = stats.samples + ' / 30';
        details.textContent = tr('العب حتى تسجّل 30 إطارًا.', 'Play to record 30 frames.');
      } else {
        score.textContent = stats.fps + ' FPS';
        details.textContent = tr(
          stats.samples + ' إطارًا خلال ' + stats.seconds + ' ث. استغرق ' + stats.over50ms +
          ' منها أكثر من 50 مللي ثانية. أنجز الجهاز 95٪ من الإطارات خلال ' + stats.p95ms + ' مللي ثانية أو أقل.',
          stats.samples + ' frames in ' + stats.seconds + ' s. ' + stats.over50ms +
          ' took over 50 ms. 95% of frames took ' + stats.p95ms + ' ms or less.'
        );
      }
      row.append(heading, score, details);
    }
    el('perf-export').disabled = !data.match.fps && !data.race.fps;
  }
  el('perf-open').onclick = () => {
    refresh();
    panel.showModal();
  };
  el('perf-close').onclick = () => panel.close();
  el('perf-reset').onclick = () => {
    meter.reset();
    refresh();
  };
  el('perf-export').onclick = async (e) => {
    const text = JSON.stringify(meter.snapshot(__APP_VERSION__), null, 2), button = e.currentTarget;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = i18n.t('perfCopied');
      setTimeout(() => { button.textContent = i18n.t('perfSave'); }, 1800);
    } catch {
      // clipboard blocked: show the text so it can be selected by hand
      const box = document.createElement('textarea');
      box.readOnly = true; box.value = text; box.className = 'perf-text';
      panel.querySelector('.perf-text')?.remove();
      button.before(box); box.select();
    }
  };
}
