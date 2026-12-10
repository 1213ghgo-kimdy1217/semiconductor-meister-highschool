// Reflection feedback and withholding, using fresh synthetic camera frames and a simulated Uno only.
// Run against the development server, where window.__station is available for read-only assertions.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:5173';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => message.type() === 'error' && errors.push(message.text()));
  page.on('dialog', dialog => dialog.accept());
  page.setDefaultTimeout(15000);
  const wait = ms => page.waitForTimeout(ms);
  const until = async (fn, ms = 20000) => {
    const start = Date.now();
    for (;;) {
      const value = await fn();
      if (value) return value;
      if (Date.now() - start > ms) throw new Error('Timed out waiting for reflection scenario state');
      await wait(150);
    }
  };
  const simAction = async action => {
    const opener = page.getByRole('button', { name: '가상 장치 조작', exact: true });
    if (await opener.getAttribute('aria-expanded') !== 'true') await opener.click();
    await action();
    await page.getByRole('button', { name: '가상 장치 조작 닫기', exact: true }).click();
  };
  const tx = () => page.evaluate(() => window.__station.link.log.filter(item => item.dir === 'tx').map(item => item.text));
  const forCycle = async (cycle, kind) => (await tx()).filter(line => kind === 'RESULT'
    ? new RegExp(`^V1,RESULT,\\d+,\\d+,${cycle},\\d+,(OK|NG)$`).test(line)
    : new RegExp(`^V1,CAPTURE_FAILED,\\d+,${cycle}$`).test(line));
  const sim = () => page.evaluate(() => {
    const s = window.__station.getSnapshot().sim?.snapshot;
    return s && { phase: s.phase, step: s.plcStep, cycle: s.cycle, stop: s.stopGate, at: s.wafer?.at };
  });
  const fits = async () => page.evaluate(() => {
    const card = document.querySelector('[aria-labelledby="verdict-title"]');
    const preview = card?.querySelector('.verdict-preview');
    const box = card?.getBoundingClientRect();
    const child = preview?.getBoundingClientRect();
    return !!box && !!child && document.documentElement.scrollHeight <= innerHeight + 1
      && document.documentElement.scrollWidth <= innerWidth + 1
      && box.top >= 0 && box.bottom <= innerHeight + 1 && child.bottom <= box.bottom + 1;
  });
  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: '시험 모드', exact: true }).click();
    await page.getByRole('button', { name: '카메라 연결', exact: true }).click();
    await page.getByRole('button', { name: '장치 연결', exact: true }).click();
    await until(async () => (await sim())?.phase === 'NEED_HOME');
    const bench = page.getByRole('group', { name: '가상 작업대' });
    for (const [item, index] of [['빈 자리', 0], ['정상 시편 A', 1], ['불량 시편 A', 2]]) {
      await simAction(() => bench.getByRole('button', { name: item, exact: true }).click());
      await wait(300);
      await page.getByRole('button', { name: '기준 사진 등록', exact: true }).click();
      await page.locator('[aria-labelledby="ref-title"] li').nth(index).getByRole('button', { name: /찍기/ }).click();
      await page.waitForFunction(i => !!document.querySelectorAll('[aria-labelledby="ref-title"] li')[i]?.querySelector('canvas'), index);
      await page.locator('[aria-labelledby="ref-title"]').getByRole('button', { name: '닫기', exact: true }).click();
    }
    check('New empty/OK/NG references captured through the UI', true);
    await simAction(() => bench.getByRole('button', { name: '정상 시편 A', exact: true }).click());
    await simAction(() => page.getByRole('button', { name: '반사', exact: true }).click());
    await wait(300);
    await page.getByLabel('놓은 것').selectOption('other');
    const before = await page.evaluate(() => window.__station.getSnapshot().records.length);
    await page.getByRole('button', { name: '검사만 시험', exact: true }).click();
    await until(() => page.evaluate(n => !window.__station.getSnapshot().checking && window.__station.getSnapshot().records.length > n, before));
    const verdict = page.locator('[aria-labelledby="verdict-title"]');
    const outcome = await page.evaluate(() => {
      const last = window.__station.getSnapshot().last;
      return { verdict: last?.outcome.verdict, reason: last?.outcome.reason, glarePoints: last?.detail?.glare?.reduce((a, b) => a + b, 0), maxRaw: Math.max(...Array.from(last?.detail?.view ?? []).filter(Number.isFinite)), scores: last?.outcome.decisive?.frame.v.scores };
    });
    check('Severe synthetic reflection remains HOLD with glare reason', outcome.verdict === 'HOLD' && outcome.reason === 'glare', JSON.stringify(outcome));
    check('Main verdict explains how to restore visible pattern', (await verdict.innerText()).includes('조명·카메라 각도를 조정해'));
    check('1366x768 glare feedback and evidence fit in one viewport', await fits());
    await page.setViewportSize({ width: 899, height: 867 });
    check('899x867 glare feedback and evidence fit in one viewport', await fits());
    await page.getByRole('button', { name: /^판정 자세히/ }).click();
    const detail = page.getByRole('dialog', { name: '판정 자세히', exact: true });
    check('Details explain amber reflection candidates separately from differences', (await detail.innerText()).includes('노랑: 밝게 번진 반사 후보') && (await detail.innerText()).includes('보이지 않는 무늬는 정상으로 추측하지'));
    const amberCanvas = detail.getByRole('img', { name: /빨강: 기준 차이 · 노랑: 반사 후보/ });
    const amber = await amberCanvas.count() ? await amberCanvas.evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] === 245 && pixels[i + 1] === 179 && pixels[i + 2] === 38) count++;
      return count;
    }) : 0;
    check('Amber evidence pixels match detected raw reflection candidates', amber > 0 && amber === outcome.glarePoints, `${amber} pixels`);
    await page.keyboard.press('Escape');
    check('Inspection-only glare sends no device result or capture failure', (await tx()).every(line => !/^V1,(RESULT|CAPTURE_FAILED),/.test(line)));

    await page.setViewportSize({ width: 1366, height: 768 });
    await simAction(() => bench.getByRole('button', { name: '치우기', exact: true }).click());
    await simAction(() => page.getByRole('button', { name: '준비 · 운전 허가', exact: true }).click());
    await simAction(() => page.getByRole('button', { name: '원점 복귀 (100)', exact: true }).click());
    await until(async () => (await sim())?.phase === 'IDLE_CLOSED');
    const cycle = (await sim()).cycle + 1;
    await simAction(() => page.getByRole('group', { name: '한 장 투입 · 시작' }).getByRole('button', { name: '정상 시편 A 투입', exact: true }).click());
    await until(() => page.evaluate(c => {
      const last = window.__station.getSnapshot().last;
      return last?.source === 'device' && last.cycle === c && last.outcome.reason === 'glare';
    }, cycle));
    await wait(2500);
    check('Glare during an open device request sends neither RESULT nor CAPTURE_FAILED', (await forCycle(cycle, 'RESULT')).length === 0 && (await forCycle(cycle, 'CAPTURE_FAILED')).length === 0);
    const held = await sim();
    check('While glare persists, wafer stays at the closed gate', held.step === 'wait_result' && held.stop === 'closed' && held.at === 'gate', JSON.stringify(held));
    await simAction(() => page.getByRole('button', { name: '✓ 반사', exact: true }).click());
    await until(async () => (await sim())?.step === 'wait_collection', 25000);
    const sent = await forCycle(cycle, 'RESULT');
    check('New visible-pattern frames agree OK once after temporary reflection is removed', sent.length === 1 && sent[0].endsWith(',OK') && (await forCycle(cycle, 'CAPTURE_FAILED')).length === 0);
  } catch (error) {
    check('Reflection scenario completes', false, String(error).split('\n').slice(0, 3).join(' '));
  } finally {
    check('Reflection scenario has no browser errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    await browser.close();
    const failed = results.filter(item => !item.ok).length;
    console.log('REFLECTION_RESULT ' + (results.length - failed) + '/' + results.length);
    process.exitCode = failed ? 1 : 0;
  }
})();
