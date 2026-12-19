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
  const map = page.locator('.map-svg');
  const mapBox = await map.boundingBox();
  await page.locator('.help').tap();
  await page.locator('.help-panel').waitFor();
  assert.deepEqual(await map.boundingBox(),mapBox);
  assert.equal(await page.locator('.help-panel').evaluate(n=>getComputedStyle(n,'::before').position),'absolute');
  await page.keyboard.press('Escape');
  const chevrons=await page.locator('.map-list summary,.history summary').evaluateAll(nodes=>
    nodes.map(n=>[getComputedStyle(n).listStyleType,getComputedStyle(n,'::after').content]));
  assert.deepEqual(chevrons,[['none','"›"'],['none','"›"']]);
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
    await page.locator('.ui-toast').waitFor({timeout:2000});
    assert.equal(await page.locator('.ui-toast').textContent(),'已儲存');
    assert.deepEqual(await map.boundingBox(),mapBox);
    await page.reload();
    assert.equal(Number(await point.getAttribute('data-x')),position);
  }
  assert.equal(opens,0);
  await point.locator('.point-dot').tap();
  await page.locator('.anchor-bubble').waitFor();
  assert.equal(opens,1);
  await page.locator('.log-options summary').tap();
  await page.locator('[data-for=session_start]').tap();
  const times = page.locator('.clock-panel');
  assert((await times.boundingBox()).height < 844*0.6);
  await times.getByText('12:30',{exact:true}).tap();
  assert.equal(await page.locator('[name=session_start]').inputValue(),'12:30');
  await page.locator('[data-for=log_date]').tap();
  await page.locator('.date-panel').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.anchor-bubble').count(),1);
  await page.locator('.bubble-close').tap();
  await page.locator('nav a').nth(1).tap();
  await page.waitForSelector('.calendar-scroll');
  for(const [width,height] of [[390,844],[320,568],[844,390],[360,640]]) {
    await page.setViewportSize({width,height});
    // Measure after ResizeObserver has switched between grid and page scrolling.
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    await page.waitForFunction(() => {
      const grid = document.querySelector('.calendar-scroll');
      const scrollable = el => el.scrollHeight>el.clientHeight && getComputedStyle(el).overflowY==='auto';
      return document.documentElement.scrollHeight===innerHeight &&
        [document.querySelector('main'),grid].filter(scrollable).length===1 &&
        grid.clientHeight>=180 && grid.scrollWidth===grid.clientWidth &&
        document.querySelectorAll('.day-heading').length===7 &&
        document.querySelector('header').getBoundingClientRect().bottom===innerHeight;
    }, null, {timeout:3000});
    const bounds = () => page.locator('.time-jump button').evaluateAll(nodes =>
      nodes.map(n => n.getBoundingClientRect().toJSON()));
    const before = await bounds();
    assert.equal(new Set(before.map(rect=>rect.y)).size,1);
    const gridTop = () => page.locator('.calendar-scroll').evaluate(n => n.scrollTop);
    const top = await gridTop();
    await page.locator('.schedule-info').tap();
    assert(await page.locator('#schedule-guide').isVisible());
    assert.deepEqual(await bounds(),before);
    await page.locator('.schedule-info').tap();
    assert.equal(await gridTop(),top,"Restoring time on "+width);
  }
  await page.locator('.view-toggle a').first().tap();
  await page.locator('.overview-panel').waitFor();
  assert.equal(await page.locator('.strip-hours').count(),7);
  await page.locator('.strip-hours').nth(3).tap();
  await page.locator('.single-day').waitFor();
  assert.equal(await page.locator('.day-heading').count(),1);
  await page.locator('.back-week').tap();
  await page.locator('.calendar-scroll:not(.single-day)').waitFor();
  await page.locator('nav a').last().tap();
  await page.locator('[data-for=language]').tap();
  await page.getByRole('button',{name:'English',exact:true}).tap();
  await page.locator('.settings-card button.secondary').first().tap();
  await page.locator('html[lang=en]').waitFor();
  await page.locator('header .add-button').tap();
  const form = page.locator('.bubble-body form').first();
  await form.locator('[name=title]').fill('Test lecture');
  await form.locator('[data-for=date]').tap();
  await page.locator('.month-nav button').last().tap();
  const day = page.locator('.date-grid button').first();
  const date = await day.getAttribute('aria-label');
  await day.tap();
  assert.equal(await form.locator('[name=date]').inputValue(),date);
  await form.locator('[data-for=event_start]').tap();
  await page.locator('.clock-panel').getByText('08:30',{exact:true}).tap();
  await form.locator('button.primary').tap();
  const event = page.locator('.routine-row').filter({hasText:'Test lecture'});
  await event.waitFor({timeout:3000});
  await page.reload();
  await event.tap();
  assert.equal(await form.locator('[name=event_start]').inputValue(),'08:30');
  assert.equal(await form.locator('[name=date]').inputValue(),date);
});
