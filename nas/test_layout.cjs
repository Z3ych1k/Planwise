// Run from the repository root with Playwright and Chromium installed.
// The whole test, including the browser's two sessions, uses an isolated database.
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const assert=require('node:assert/strict');
const {test}=require('node:test');

test('NAS desktop names, mobile interaction, calendar, sync and offline snapshot',async t=>{
  const server=spawn(process.env.PYTHON||'python3',['-u','-c',`
from tempfile import TemporaryDirectory
from threading import Thread
from datetime import datetime,timedelta
from werkzeug.serving import make_server
from nas.application import create_app,HKT
from storage import seed
from timetable import refresh
import time,logging
logging.getLogger('werkzeug').setLevel(logging.ERROR)
with TemporaryDirectory() as folder:
    now=datetime(2026,12,20,10,0,tzinfo=HKT)
    app=create_app(dict(DATABASE=folder+'/test.sqlite3',NOW=lambda:now))
    store=app.extensions['store']
    for name in ['student','dense']:
        uid=store.create_user(name,'fixture-login-only')
        state=seed(now.date())
        for i,item in enumerate(state['tasks']):
            item['id']='task%02d'%i
        if name=='dense':
            for i in range(18):
                state['tasks'].append(dict(state['tasks'][0],id='extra%02d'%i,important=i%2==0,
                    due=(now.date()+timedelta(days=i%8)).isoformat(),title='專題閱讀筆記 %02d'%(i+1)))
        refresh(state,now.date(),not_before=600)
        with store.transaction() as db:
            store.save_initialized_plan(db,uid,state,2,int(time.time()))
    with make_server('127.0.0.1',0,app) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        print(server.server_port)
        input()
        server.shutdown()
`],{stdio:['pipe','pipe','inherit']});
  t.after(()=>server.stdin.end('\n'));
  const [port]=await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Server failed');})]);
  const url='http://127.0.0.1:'+port.toString().trim();
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const errors=[];
  const shot=async(p,name)=>{
    if(process.env.PLANWISE_SHOTS)await p.screenshot({path:process.env.PLANWISE_SHOTS+'/'+name+'.png'});
  };
  async function login(name,width,height,touch=false){
    const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch});
    p.setDefaultTimeout(4000);
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    await p.goto(url);
    await p.fill('#username',name);
    await p.fill('#password','fixture-login-only');
    await p.press('#password','Enter');
    await p.waitForSelector('.map-task');
    await p.evaluate(()=>document.fonts.ready);
    await p.waitForTimeout(180);
    return p;
  }
  const wide=await login('dense',1440,900);
  for(const width of [1440,1024]){
    await wide.setViewportSize({width,height:900});
    await wide.waitForTimeout(150);
    await shot(wide,'desktop-'+width);
    const names=await wide.locator('.map-name').evaluateAll(labels=>labels.map(label=>{
      const {x,y,right,bottom,width}=label.getBoundingClientRect();
      return {x,y,right,bottom,width,title:label.textContent};
    }));
    assert.equal(names.length,24);
    for(const [i,a] of names.entries()){
      assert(a.width>0&&a.x>=0&&a.right<=width);
      for(const b of names.slice(i+1))
        assert(a.right<=b.x||b.right<=a.x||a.bottom<=b.y||b.bottom<=a.y,JSON.stringify([a,b]));
    }
  }
  const pc=await login('student',1366,850);
  await shot(pc,'desktop');
  const p=await login('student',390,844,true);
  assert.equal(await p.locator('.map-name:visible').count(),0);
  await shot(p,'phone');
  const rect=await p.locator('.map').boundingBox();
  await p.tap('button.help');
  await p.waitForSelector('.help-panel');
  assert.deepEqual(await p.locator('.map').boundingBox(),rect);
  await p.keyboard.press('Escape');
  const dot=p.locator('.map-task[data-task="task00"]');
  const b=await dot.boundingBox(),cdp=await p.context().newCDPSession(p);
  const drag=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:b.y+19}]:[]});
  await drag('touchStart',b.x+19);
  await drag('touchMove',300);
  await drag('touchEnd');
  await p.waitForFunction(()=>parseFloat(document.querySelector('.map-task[data-task="task00"]').style.left)>50);
  await pc.reload();
  await pc.waitForFunction(()=>parseFloat(document.querySelector('.map-task[data-task="task00"]').style.left)>50);
  await dot.tap();
  await p.tap('.log-options summary');
  await p.tap('[data-for=session_start]');
  await p.waitForSelector('.clock-panel');
  assert((await p.locator('.clock-panel').boundingBox()).height<510);
  await p.getByText('08:30',{exact:true}).filter({visible:true}).tap();
  await p.tap('[data-for=log_date]');
  await p.waitForSelector('.date-panel');
  await p.keyboard.press('Escape');
  await p.tap('.bubble .close');
  await p.tap('[data-tab=schedule]');
  await pc.click('[data-tab=schedule]');
  await shot(pc,'week');
  for(const width of [320,390,430]){
    await p.setViewportSize({width,height:844});
    const grid=p.locator('.calendar-wrap');
    assert.equal(await p.locator('.day-head').count(),7);
    assert(await p.evaluate(()=>document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth));
    assert(await grid.evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert((await grid.boundingBox()).height>540);
    const top=await grid.evaluate(el=>el.scrollTop);
    await p.tap('[data-cmd=guide]');
    await p.tap('[data-cmd=guide]');
    assert.equal(await grid.evaluate(el=>el.scrollTop),top);
  }
  await shot(p,'phone-week');
  await p.tap('[data-cmd=overview]');
  await shot(p,'overview');
  await p.tap('.mini [data-view-day="0"]');
  assert.equal(await p.locator('.day-head').count(),1);
  await p.tap('[data-cmd=span-week]');
  // The two halves remain separately actionable. Rejoin, move to tomorrow
  // and confirm that the source and the destination have identical width.
  const parts=p.locator('.block:not(.ghost)').filter({hasText:'Python'});
  await parts.first().tap();
  await p.waitForSelector('[data-cut]');
  await p.waitForTimeout(230);
  await shot(p,'bubble');
  await p.tap('[data-cut="60"]');
  await parts.nth(1).waitFor();
  await parts.nth(1).tap();
  await p.tap('#join-parts');
  await parts.nth(1).waitFor({state:'detached'});
  const before=await parts.first().boundingBox();
  const tomorrow=await p.locator('.day-col').nth(1).boundingBox();
  const swipe=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]});
  await swipe('touchStart',before.x+9,before.y+10);
  await swipe('touchMove',tomorrow.x+9,before.y+66);
  await swipe('touchEnd');
  const moved=p.locator('.day-col').nth(1).locator('.block:not(.ghost)').filter({hasText:'Python'});
  await moved.waitFor();
  assert(Math.abs((await moved.boundingBox()).width-before.width)<1);
  await shot(p,'moved');
  await p.tap('[data-tab=map]');
  await dot.tap();
  await p.tap('#progress-form [data-hours="1"]');
  await p.tap('[form="progress-form"]');
  await p.waitForSelector('#finish-now');
  await p.tap('#finish-now');
  await dot.waitFor({state:'detached'});
  assert.match(await p.locator('.map-list').last().textContent(),/課堂短評/);

  await p.tap('[data-tab=settings]');
  await p.tap('.create');
  await p.tap('[data-for=event_end]');
  assert.equal(await p.locator('.clock-panel button:has-text("24:00")').count(),1);
  await p.keyboard.press('Escape');
  await p.tap('.bubble .close');
  const offline=await p.request.get(url+'/api/offline');
  assert(offline.ok());
  await p.context().setOffline(true);
  await p.goto('about:blank');
  await p.setContent(await offline.text());
  await p.waitForSelector('.map-task');
  assert(await p.locator('.create').isDisabled());
  assert.deepEqual(errors,[]);
});
