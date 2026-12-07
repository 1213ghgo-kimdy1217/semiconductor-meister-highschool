// Geometry and interaction checks for the desktop inspection console. Synthetic camera only.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { randomUUID } = require('node:crypto');
const BASE = process.argv[2] || 'http://localhost:5173';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? ' — ' + detail : ''));
}
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  page.setDefaultTimeout(15000);
  const wait = ms => page.waitForTimeout(ms);
  const until = async (fn, ms = 20000) => {
    const start = Date.now();
    for (;;) {
      const value = await fn();
      if (value) return value;
      if (Date.now() - start > ms) throw new Error('Timed out waiting for application state');
      await wait(150);
    }
  };
  const inView = async locator => {
    const box = await locator.boundingBox();
    const size = page.viewportSize();
    return !!box && box.width > 0 && box.height > 0 && box.x >= -1 && box.y >= -1 && box.x + box.width <= size.width + 1 && box.y + box.height <= size.height + 1;
  };
  const geometry = () => page.evaluate(() => ({
    width: window.innerWidth, height: window.innerHeight,
    scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
  }));
  const panels = [
    ['camera', '[aria-label="실시간 영상"]'],
    ['verdict', '[aria-labelledby="verdict-title"]'],
    ['process', '[aria-labelledby="process-title"]'],
    ['records', '[aria-labelledby="records-title"]'],
    ['stats', '[aria-labelledby="stats-title"]'],
  ];
  const checkGeometry = async label => {
    const g = await geometry();
    check(label + ': no page scrolling', g.scrollW <= g.width + 1 && g.scrollH <= g.height + 1, JSON.stringify(g));
    for (const [name, selector] of panels) check(label + ': ' + name + ' visible in viewport', await inView(page.locator(selector)));
    const rows = page.locator('[aria-labelledby="records-title"] tbody tr');
    if (await rows.count()) {
      const boxes = await Promise.all((await rows.all()).map(row => inView(row)));
      check(label + ': all visible record rows fit',boxes.every(Boolean));
    }
    for (const name of ['카메라 연결', '기준 사진 등록', '검사만 시험']) {
      const button = page.getByRole('button', { name, exact: true });
      if (await button.count()) check(label + ': ' + name + ' in viewport', await inView(button));
    }
  };
  const simAction = async action => {
    const opener = page.getByRole('button', { name: '가상 장치 조작', exact: true });
    if (await opener.getAttribute('aria-expanded') !== 'true') await opener.click();
    await action();
    await page.getByRole('button', { name: '가상 장치 조작 닫기', exact: true }).click();
  };
  const snapshot = async label => {
    console.log('DESKTOP_JPEG_' + label + '=' + (await page.screenshot({ type: 'jpeg', quality: 62 })).toString('base64'));
  };
  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__station && window.__station.store.status.state !== 'opening');

    const fixtureRecords = Array.from({ length:12 }, (_,i) => {
      const time = new Date(Date.UTC(2026,11,7,1,0,i)).toISOString();
      return { id:randomUUID(), mode:'live', camera:'real', expected:null, deviceSession:1, cycle:i+1, capture:i+1,
        frameIds:[], verdict:i%3===0?'HOLD':i%2===0?'NG':'OK', holdReason:i%3===0?'no_object':null,
        attempts:1, trail:[], method:'layout-fixture', version:'layout-test', calibrationVersion:1, scores:null,
        requestedAt:time, firstFrameAt:null, decidedAt:time, cameraLabel:'Layout fixture camera',
        plc:'none', plcDetail:null, route:null, released:false, collectionConfirmed:false, faultCode:null,
        closedWhy:null, thumb:null, updatedAt:time };
    });
    await page.evaluate(records => { for (const record of records) window.__station.store.putRecord(record); },fixtureRecords);
    await page.waitForFunction(() => window.__station.store.status.pending === 0);
    await page.reload({ waitUntil:'networkidle' });
    await page.waitForFunction(() => window.__station.getSnapshot().records.length >= 12);

    for (const [width, height] of [[1366,768],[1440,900],[1920,1080],[1280,720],[1024,768],[899,867]]) {
      await page.setViewportSize({ width, height });
      await checkGeometry(width + 'x' + height);
      const refButton = page.getByRole('button', { name: '기준 사진 등록', exact: true });
      await refButton.click();
      const refDialog = page.getByRole('dialog', { name: '기준 사진 설정', exact: true });
      check(width + ': calibration drawer fits', await inView(refDialog));
      await page.keyboard.press('Escape');
      check(width + ': calibration Escape restores focus', !(await refDialog.count()) && await refButton.evaluate(e => e === document.activeElement));
      const accountButton = page.getByRole('button', { name: '팀 계정', exact: true });
      await accountButton.click();
      const account = page.getByRole('dialog', { name: '팀 계정', exact: true });
      check(width + ': account form accessible', await inView(account) && await account.getByTestId('cloud-email-input').isVisible());
      await page.keyboard.press('Escape');
      check(width + ': account Escape restores focus', !(await account.count()) && await accountButton.evaluate(e => e === document.activeElement));
    }
    await page.setViewportSize({ width:1366, height:768 });
    await snapshot('EMPTY');
    await page.getByRole('button', { name:'시험 모드', exact:true }).click();
    await page.getByRole('button', { name:'카메라 연결', exact:true }).click();
    await page.getByRole('button', { name:'장치 연결', exact:true }).click();
    await until(() => page.evaluate(() => window.__station.getSnapshot().sim?.snapshot.phase === 'NEED_HOME'));
    check('Simulation banner remains visible', await inView(page.locator('.console-test-band')) && (await page.locator('header').innerText()).includes('시험 모드 — 실제 포트를 열지 않고'));
    const bench = page.getByRole('group', { name:'가상 작업대' });
    for (const [item,index] of [['빈 자리',0],['정상 시편 A',1],['불량 시편 A',2]]) {
      await simAction(() => bench.getByRole('button', { name:item, exact:true }).click());
      await wait(300);
      await page.getByRole('button', { name:'기준 사진 등록', exact:true }).click();
      await page.locator('[aria-labelledby="ref-title"] li').nth(index).getByRole('button', { name:/찍기/ }).click();
      await page.waitForFunction(i => !!document.querySelectorAll('[aria-labelledby="ref-title"] li')[i]?.querySelector('canvas'), index);
      await page.locator('[aria-labelledby="ref-title"]').getByRole('button', { name:'닫기', exact:true }).click();
    }
    const runCheck = async (item,expected,want) => {
      await simAction(() => bench.getByRole('button', { name:item, exact:true }).click());
      await wait(300);
      await page.getByLabel('놓은 것').selectOption(expected);
      const previous = await page.evaluate(() => window.__station.getSnapshot().records.length);
      await page.getByRole('button', { name:'검사만 시험', exact:true }).click();
      await until(() => page.evaluate(n => !window.__station.getSnapshot().checking && window.__station.getSnapshot().records.length > n, previous));
      const verdict = page.locator('[aria-labelledby="verdict-title"]');
      check('Real synthetic camera returns ' + want, (await verdict.innerText()).includes(want));
      const g = await geometry();
      check(want + ': populated verdict stays in viewport', g.scrollH <= g.height + 1 && await inView(verdict));
      await page.getByRole('button', { name:/^판정 자세히/ }).click();
      check(want + ': full evidence and scores accessible', await inView(page.getByRole('dialog', { name:'판정 자세히', exact:true })));
      await page.keyboard.press('Escape');
    };
    await page.setViewportSize({ width:1280,height:720 });
    await runCheck('정상 시편 A','ok','정상 OK');
    await runCheck('불량 시편 A','ng','불량 NG');
    await runCheck('빈 자리','empty','판정보류');
    await runCheck('정상 시편 A','ok','정상 OK');
    await page.getByRole('tab', { name:'검사만 시험', exact:true }).click();
    const next = page.getByRole('button', { name:'다음 기록 페이지', exact:true });
    check('Recent records paginate without discarding old rows', await next.isEnabled());
    const before = await page.locator('.record-table tbody').innerText();
    await next.click();
    check('Next record page changes visible rows', before !== await page.locator('.record-table tbody').innerText());
    await page.getByRole('button', { name:'이전 기록 페이지', exact:true }).click();
    await page.getByRole('button', { name:'집계 자세히', exact:true }).click();
    check('Confusion table remains accessible', await page.getByRole('heading', { name:'재촬영 혼동 표' }).isVisible());
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name:'공정·통신 자세히', exact:true }).click();
    check('Process drawing and communication history accessible', await page.getByRole('img', { name:/공정 그림/ }).isVisible() && await page.getByRole('dialog', { name:'공정·통신 자세히', exact:true }).locator('summary').filter({ hasText:'통신 기록' }).isVisible());
    await page.keyboard.press('Escape');
    await simAction(() => bench.getByRole('button', { name:'치우기', exact:true }).click());
    await simAction(() => page.getByRole('button', { name:'준비 · 운전 허가', exact:true }).click());
    await simAction(() => page.getByRole('button', { name:'원점 복귀 (100)', exact:true }).click());
    await until(() => page.evaluate(() => window.__station.getSnapshot().sim?.snapshot.phase === 'IDLE_CLOSED'));
    await simAction(() => page.getByRole('group', { name:'한 장 투입 · 시작' }).getByRole('button', { name:'불량 시편 A 투입', exact:true }).click());
    await until(() => page.evaluate(() => window.__station.getSnapshot().sim?.snapshot.plcStep === 'wait_collection'),25000);
    await page.getByRole('tab', { name:'시험 모드', exact:true }).click();
    const deviceVerdict = page.locator('[aria-labelledby="verdict-title"]');
    const decisionBounds = await deviceVerdict.boundingBox();
    const previewBounds = await deviceVerdict.locator('.verdict-preview').boundingBox();
    check('Device evidence and delivery fit inside verdict card', !!decisionBounds && !!previewBounds && previewBounds.y + previewBounds.height <= decisionBounds.y + decisionBounds.height + 1);
    check('Device verdict distinguishes delivery and physical collection', (await deviceVerdict.innerText()).includes('PLC 전달') && (await deviceVerdict.innerText()).includes('실물 수거') && (await deviceVerdict.innerText()).includes('미확인'));
    await checkGeometry('1280x720 populated simulation');
    await page.setViewportSize({ width:1366,height:768 });
    await snapshot('DEVICE_NG');
    for (const [width,height] of [[640,360],[768,900],[390,844],[320,800]]) {
      await page.setViewportSize({ width,height });
      const g = await geometry();
      check(width + ': reflow avoids horizontal scrolling',g.scrollW <= g.width + 1,JSON.stringify(g));
      if (g.scrollW > g.width + 1) {
        console.log('OVERFLOW_DETAILS ' + JSON.stringify(await page.evaluate(() =>
          [...document.querySelectorAll('body *')].map(e => ({tag:e.tagName,cls:typeof e.className === 'string'?e.className:'svg',r:e.getBoundingClientRect().right,w:e.getBoundingClientRect().width})).filter(e => e.r > innerWidth + 1).slice(0,16))));
        await snapshot('MOBILE_OVERFLOW');
      }
      for (const name of ['카메라 해제','기준 사진 등록','검사만 시험']) {
        check(width + ': reflow retains ' + name, await page.getByRole('button', { name, exact:true }).isVisible());
      }
    }
  } catch (error) {
    check('Desktop scenario completes',false,String(error).split('\n').slice(0,3).join(' '));
    await snapshot('FAILURE');
  } finally {
    check('Desktop browser has no page errors',errors.length === 0,errors.slice(0,3).join(' | '));
    await browser.close();
    const failed = results.filter(r => !r.ok).length;
    console.log('DESKTOP_RESULT ' + (results.length - failed) + '/' + results.length);
    process.exitCode = failed ? 1 : 0;
  }
})();
