// Optional Chromium touch test. Run from the repo root with Playwright installed.
// No existing Planwise service or user data is used.
const {chromium} = require('playwright');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const assert = require('node:assert/strict');
const {test} = require('node:test');

test('mobile map gestures and schedule scrolling', async t => {
  const server = spawn(process.env.PYTHON || 'python3', ['-u', '-c', `
from tempfile import TemporaryDirectory
from threading import Thread
from android.runtime.main import make_server, today_hk
from storage import seed
from timetable import refresh
with TemporaryDirectory() as folder, make_server(folder+'/test.json') as app:
    app.state = seed(today_hk())
    refresh(app.state, today_hk())
    Thread(target=app.serve_forever, daemon=True).start()
    print(app.server_port)
    input()
    app.shutdown()
`], {stdio: ['pipe', 'pipe', 'inherit']});
  t.after(() => server.stdin.end('\n'));
  const [port] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => { throw Error('Local test server exited'); })
  ]);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const cdp = await page.context().newCDPSession(page);
  const touch = (type,x,y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type==='touchEnd' ? [] : [{x,y}]
  });
  await page.goto('http://127.0.0.1:'+port.toString().trim());
  const id = await page.locator('.map-point.goal').last().getAttribute('data-key');
  const point = page.locator('[data-key="'+id+'"]');
  let opens = 0;
  page.on('request', r => { if (r.url().includes('/bubble?')) opens++; });
  for (const [hold,target] of [[600,85],[60,298]]) {
    const rect = await point.locator('.point-dot').boundingBox();
    const x = rect.x+rect.width/2, y = rect.y+rect.height/2;
    await touch('touchStart',x,y);
    await page.waitForTimeout(hold);
    for(let i=1;i<=12;i++) await touch('touchMove',x+(target-x)*i/12,y+i);
    const loaded = page.waitForEvent('load',{timeout:5000});
    await touch('touchEnd');
    await loaded;
    const position = Number(await point.getAttribute('data-x'));
    assert.equal(position < 500, target < 195);
    await page.reload();
    assert.equal(Number(await point.getAttribute('data-x')),position);
  }
  assert.equal(opens,0);
  await point.locator('.point-dot').tap();
  await page.locator('.anchor-bubble').waitFor();
  assert.equal(opens,1);
  await page.locator('.bubble-close').tap();
  await page.locator('nav a').nth(1).tap();
  await page.waitForSelector('.calendar-scroll');
  for(const [width,height] of [[390,844],[320,568],[844,390],[360,640]]) {
    await page.setViewportSize({width,height});
    await page.waitForFunction(() => {
      const grid = document.querySelector('.calendar-scroll');
      const scrollable = el => el.scrollHeight>el.clientHeight && getComputedStyle(el).overflowY==='auto';
      return document.documentElement.scrollHeight===innerHeight &&
        [document.querySelector('main'),grid].filter(scrollable).length===1 &&
        grid.clientHeight>=180 && grid.scrollWidth===grid.clientWidth &&
        document.querySelectorAll('.day-heading').length===7 &&
        document.querySelector('header').getBoundingClientRect().bottom===innerHeight;
    }, null, {timeout:3000});
  }
});
