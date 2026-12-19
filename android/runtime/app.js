/* Interaction only. Python validates and saves every scheduling decision. */
(() => {
  let bubble = document.querySelector('.anchor-bubble');
  let opener = null;
  let anchorPoint = null;
  let drag = null;
  let suppressClickUntil = 0;
  const toast = document.querySelector('.ui-toast');
  const token = document.querySelector('meta[name="csrf-token"]').content;
  const scrollKey = 'planwise-calendar-scroll-'+(new URLSearchParams(location.search).get('span') || 'week');
  const translations=fetch('/translations').then(r=>r.json()).catch(()=>({}));
  let words={};
  translations.then(result=>{words=result;});
  const tr=text=>words[text] || text;
  const params=new URLSearchParams(location.search);
  let toastTimer;

  function message(text) {
    toast.textContent = tr(text);
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 5000);
  }
  if (toast.textContent) message(toast.textContent.replace(/[。.]$/u,''));
  PlanwisePanels.install(document,tr);
  const grid=document.querySelector('.calendar-section:not(.show-overview) .calendar-scroll');
  const schedule=grid?.closest('main');
  let scroller=grid;
  const guide=document.querySelector('#schedule-guide');
  const guideButton=document.querySelector('.schedule-info');
  let gridPosition=0;
  function showGuide(open){
    if(!guide || open===!guide.hidden)return;
    if(open)gridPosition=scroller.scrollTop;
    guideButton.setAttribute('aria-expanded',String(open));
    guide.hidden=!open;
    grid.querySelector('.time-table').hidden=open;
    if(!open)scroller.scrollTop=gridPosition;
    else if(scroller===grid)grid.scrollTop=0;
  }
  function gridOffset(){
    return scroller===grid ? 0 : grid.getBoundingClientRect().top-scroller.getBoundingClientRect().top+scroller.scrollTop;
  }
  function saveScroll() {
    if (scroller && guide.hidden) {
      try { sessionStorage.setItem(scrollKey, JSON.stringify({top:Math.max(0,scroller.scrollTop-gridOffset()),left:scroller.scrollLeft})); } catch (_) {}
    }
  }
  function closeBubble() {
    if (!bubble) return;
    bubble.remove();
    bubble = null;
    opener?.focus({preventScroll:true});
  }
  function placeBubble() {
    if (!bubble) return;
    const gap = 12;
    const w = Math.min(350, innerWidth - 24);
    bubble.style.width = `${w}px`;
    const viewportH=Math.min(innerHeight,window.visualViewport?.height || innerHeight,window.outerHeight || innerHeight);
    bubble.style.maxHeight=`${viewportH-36}px`;
    bubble.querySelector('.bubble-body').style.maxHeight=`${viewportH-38}px`;
    const height = Math.min(bubble.getBoundingClientRect().height, viewportH - 36);
    const p = anchorPoint || {x:innerWidth/2,y:innerHeight/2};
    let left = p.x + 20;
    if (left + w > innerWidth - gap) left = p.x - w - 20;
    left = Math.max(gap, Math.min(left, innerWidth-w-gap));
    const top = Math.max(18, Math.min(p.y-70, viewportH-height-18));
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
    bubble.style.transformOrigin = `${p.x-left}px ${p.y-top}px`;
    const arrow = bubble.querySelector('.bubble-arrow');
    arrow.style.top = `${Math.max(22,Math.min(p.y-top,height-24))}px`;
    arrow.classList.toggle('on-right', p.x > left+w/2);
  }
  function pointFor(anchor, event) {
    const dot = anchor.querySelector('.point-dot');
    const rect = (dot || anchor).getBoundingClientRect();
    return event?.clientX ? {x:event.clientX,y:event.clientY} : {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
  }
  async function openBubble(anchor, event) {
    await translations;
    const internal = !!anchor.closest('.anchor-bubble');
    if (!internal) {
      opener = anchor;
      anchorPoint = pointFor(anchor,event);
    }
    const url = new URL(anchor.getAttribute('href'),location.origin);
    url.pathname = '/bubble';
    if (anchor.dataset.entity === 'task') {
      url.searchParams.set('source_date',anchor.dataset.date);
      url.searchParams.set('source_start',stamp(Number(anchor.dataset.start)));
      url.searchParams.set('source_end',stamp(Number(anchor.dataset.end)));
    }
    try {
      const response = await fetch(url, {headers:{'X-Requested-With':'bubble'}});
      if (!response.ok) throw new Error(tr('無法載入任務，請稍後再試。'));
      const holder = document.createElement('div');
      holder.innerHTML = await response.text();
      const next = holder.querySelector('.anchor-bubble');
      if (!next) throw new Error(tr('無法載入詳情。'));
      bubble?.remove();
      bubble = next;
      document.body.append(bubble);
      PlanwisePanels.install(bubble,tr);
      placeBubble();
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        bubble.animate([{opacity:0,transform:'scale(.08)'},{opacity:1,transform:'scale(1)'}],{duration:220,easing:'cubic-bezier(.2,.8,.25,1)'});
      }
      bubble.focus({preventScroll:true});
    } catch (error) { message(error.message); }
  }
  async function post(data) {
    await translations;
    data.set('token',token);
    const response = await fetch('/', {method:'POST',body:data,headers:{Accept:'application/json'}});
    const type = response.headers.get('Content-Type') || '';
    if (!type.includes('application/json')) throw new Error(tr('頁面已過期，請重新整理後再試。'));
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || tr('修改未儲存。'));
    if(grid?.classList.contains('single-day') && result.redirect==='/?tab=schedule'){
      const day=document.querySelector('.day-picker .selected');
      if(day) result.redirect=day.getAttribute('href');
    }
    return result;
  }
  function stamp(minute) {
    return `${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;
  }
  document.addEventListener('click', event => {
    const close = event.target.closest('[data-close-bubble]');
    if (close) { event.preventDefault(); closeBubble(); return; }
    if (Date.now() < suppressClickUntil) { event.preventDefault(); return; }
    const hours=event.target.closest('.strip-hours');
    if(hours && event.detail){
      const box=hours.getBoundingClientRect();
      const hour=Math.max(0,Math.min(23,Math.floor(24*(event.clientY-box.top)/box.height)));
      const url=new URL(hours.closest('a').href);
      url.searchParams.set('hour',hour);
      event.preventDefault();
      location.assign(url);
      return;
    }
    const help=event.target.closest('button.help');
    if(help){ PlanwisePanels.help(help,tr); return; }
    if(event.target.closest('.schedule-info,[data-return-grid]')){
      showGuide(guide.hidden);
      guideButton.focus({preventScroll:true});
      return;
    }
    const jump = event.target.closest('[data-scroll-hour]');
    if (jump) {
      showGuide(false);
      scroller.scrollTop = gridOffset()+Number(jump.dataset.scrollHour)*60;
      saveScroll();
      return;
    }
    const anchor = event.target.closest('a[data-bubble],a.map-point');
    if (anchor) { event.preventDefault(); openBubble(anchor,event); return; }
    if (bubble && !event.target.closest('.anchor-bubble')) closeBubble();
  });
  window.planwiseCloseTop=()=>{
    if(PlanwisePanels.close())return true;
    if(bubble){closeBubble();return true;}
    if(guide && !guide.hidden){showGuide(false);return true;}
    return false;
  };
  document.addEventListener('keydown', event => {
    if(event.key!=='Escape')return;
    if(window.planwiseCloseTop())event.preventDefault();
    if(drag)cleanupDrag();
  });
  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id==='import-form') {
      event.preventDefault();
      const button=event.submitter;
      if(button)button.disabled=true;
      try {
        const result=await post(new URLSearchParams(new FormData(form)));
        location.assign(result.redirect);
      } catch(error) { message(error.message); if(button)button.disabled=false; }
      return;
    }
    if (!form.closest('.anchor-bubble')) { saveScroll(); return; }
    event.preventDefault();
    if(form.classList.contains('task-trash')){
      await translations;
      if(!await PlanwisePanels.confirmDelete(tr))return;
    }
    const button = event.submitter;
    const actions=form.closest('.anchor-bubble').querySelectorAll('.task-actions button');
    if (button?.closest('.task-actions')) actions.forEach(el=>el.disabled=true);
    if (button) button.disabled = true;
    try {
      const data = new URLSearchParams(new FormData(form));
      if (button?.name) data.set(button.name,button.value);
      const result = await post(data);
      saveScroll();
      location.assign(result.redirect);
    } catch (error) {
      let errorBox = bubble?.querySelector('.bubble-error');
      if (!errorBox && bubble) { errorBox=document.createElement('p'); errorBox.className='bubble-error'; errorBox.setAttribute('role','alert'); bubble.querySelector('.bubble-body').prepend(errorBox); }
      if (errorBox) errorBox.textContent = error.message;
      else message(error.message);
      actions.forEach(el=>el.disabled=false);
      if (button) button.disabled = false;
    }
  });

  // WebView can start native long-press selection during a touch drag.
  for (const type of ['contextmenu','dragstart']) document.addEventListener(type,event=>{
    if(event.target.closest('.event[data-draggable=true]'))event.preventDefault();
  });
  function cleanupDrag() {
    if (!drag) return;
    drag.copy?.remove();
    drag.marker?.remove();
    drag.source.classList.remove('drag-origin');
    drag = null;
  }
  document.addEventListener('pointerdown', event => {
    const source = event.target.closest('.event[data-draggable="true"]');
    if (!source || !event.isPrimary || event.button!==0) return;
    closeBubble();
    const rect=source.getBoundingClientRect();
    drag={source,x:event.clientX,y:event.clientY,grabX:event.clientX-rect.left,grabY:event.clientY-rect.top,rect,active:false,pointerId:event.pointerId,target:null};
    source.setPointerCapture(event.pointerId);
  });
  document.addEventListener('pointermove', event => {
    if (!drag || drag.pointerId!==event.pointerId) return;
    if (!drag.active && Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<7) return;
    event.preventDefault();
    if (!drag.active) {
      drag.active=true;
      drag.source.classList.add('drag-origin');
      drag.copy=drag.source.cloneNode(true);
      drag.copy.removeAttribute('id');
      drag.copy.classList.remove('drag-origin');
      drag.copy.classList.add('drag-copy');
      Object.assign(drag.copy.style,{position:'fixed',width:`${drag.rect.width}px`,height:`${drag.rect.height}px`,pointerEvents:'none',zIndex:'100'});
      document.body.append(drag.copy);
    }
    drag.copy.style.left=`${event.clientX-drag.grabX}px`;
    drag.copy.style.top=`${event.clientY-drag.grabY}px`;
    const bounds=scroller.getBoundingClientRect();
    if(event.clientY<bounds.top+90)scroller.scrollTop-=10;
    if(event.clientY>bounds.bottom-30)scroller.scrollTop+=10;
    if(event.clientX<bounds.left+65)scroller.scrollLeft-=10;
    if(event.clientX>bounds.right-25)scroller.scrollLeft+=10;
    const column=document.elementFromPoint(event.clientX,event.clientY)?.closest('.day-column');
    drag.target=null;
    drag.marker?.remove();
    if (!column) return;
    const rect=column.getBoundingClientRect();
    const pointer=(event.clientY-rect.top)/rect.height*1440;
    let minute=Math.round((pointer-drag.grabY/rect.height*1440)/30)*30;
    const duration=Number(drag.source.dataset.end)-Number(drag.source.dataset.start);
    if(drag.source.dataset.entity==='task'){
      const other=[...column.querySelectorAll('[data-entity="task"].solid')].find(el=>
        el!==drag.source&&el.dataset.id===drag.source.dataset.id&&
        Number(el.dataset.start)<=pointer&&pointer<Number(el.dataset.end));
      if(other){
        const lo=Number(other.dataset.start),hi=Number(other.dataset.end);
        const before=column.dataset.date===drag.source.dataset.date?Number(drag.source.dataset.start)<lo:pointer<(lo+hi)/2;
        minute=before?lo-duration:hi;
      }
    }
    if (minute<0 || minute+duration>1440) return;
    drag.target={date:column.dataset.date,start:minute};
    drag.marker=document.createElement('div');
    drag.marker.className='drop-marker';
    drag.marker.textContent=`${stamp(minute)}–${stamp(minute+duration)}`;
    drag.marker.style.top=`${minute}px`;
    drag.marker.style.height=`${duration}px`;
    column.append(drag.marker);
  },{passive:false});
  document.addEventListener('pointerup', async event => {
    if (!drag || event.pointerId!==drag.pointerId) return;
    if (!drag.active) { cleanupDrag(); return; }
    const {source,target}=drag;
    suppressClickUntil=Date.now()+700;
    cleanupDrag();
    if (!target) { message('請放到行程表內的半小時空格。'); return; }
    const data=new URLSearchParams({action:source.dataset.entity==='event'?'move_event':'move_block',id:source.dataset.id,tab:'schedule',source_date:source.dataset.date,source_start:stamp(Number(source.dataset.start)),source_end:stamp(Number(source.dataset.end)),new_date:target.date,new_start:stamp(target.start)});
    if (source.dataset.occurrence) data.set('occurrence_date',source.dataset.occurrence);
    try {
      const result=await post(data);
      saveScroll();
      location.assign(result.redirect);
    } catch (error) { message(error.message); }
  });
  document.addEventListener('pointercancel', cleanupDrag);
  document.addEventListener('toggle',event=>{
    if(bubble&&bubble.contains(event.target))placeBubble();
  },true);
  function followAnchor(event) {
    if (!bubble || bubble.contains(event.target)) return;
    if (opener?.isConnected) anchorPoint=pointFor(opener);
    placeBubble();
  }
  window.addEventListener('resize',followAnchor);
  document.addEventListener('scroll',followAnchor,{capture:true,passive:true});

  const input=document.querySelector('#import-file');
  input?.addEventListener('change',async()=>{
    await translations;
    const file=input.files[0];
    if(!file)return;
    const textarea=document.querySelector('#backup-json');
    textarea.value='';
    try {
      if(file.size>2000000)throw new Error(tr('檔案不能超過 2 MB。'));
      const text=await file.text();
      JSON.parse(text);
      textarea.value=text;
      document.querySelector('#import-preview').textContent=file.name;
    } catch(error) {input.value='';message(error instanceof SyntaxError?tr('備份檔格式不正確，原有資料未更改。'):error.message || tr('無法讀取備份檔。'));}
  });

  if(grid) {
    let saved;
    try { saved=JSON.parse(sessionStorage.getItem(scrollKey)); } catch (_) {}
    // On short screens or with expanded warnings, let the whole schedule scroll
    // instead of leaving a second, unusably small scrolling grid.
    const section=grid.parentElement;
    const panels=[...schedule.children,...section.children].filter(el=>el!==section&&el!==grid);
    let previousTime=0;
    function fitSchedule(){
      const panelHeight=panels.reduce((sum,el)=>{
        if(!el.offsetHeight)return sum;
        const css=getComputedStyle(el);
        return sum+el.offsetHeight+parseFloat(css.marginTop)+parseFloat(css.marginBottom);
      },0);
      const usePage=getComputedStyle(schedule).display==='flex' && schedule.clientHeight-panelHeight<210;
      const next=usePage?schedule:grid;
      if(scroller===next)return;
      if(scroller===grid||scroller.scrollTop>=gridOffset())previousTime=scroller.scrollTop-gridOffset();
      scroller.removeEventListener('scroll',saveScroll);
      scroller.scrollTop=0;
      schedule.classList.toggle('scroll-page',usePage);
      scroller=next;
      if(!usePage)grid.scrollTop=previousTime;
      scroller.addEventListener('scroll',saveScroll,{passive:true});
    }
    fitSchedule();
    const hour=params.get('hour');
    if(hour!==null && /^(?:[0-9]|1[0-9]|2[0-3])$/.test(hour)){
      scroller.scrollTop=gridOffset()+Math.max(0,Number(hour)-1)*60;
      params.delete('hour');
      history.replaceState(null,'','/?'+params);
    }else if(scroller===grid||saved?.top){
      scroller.scrollTop=gridOffset()+(saved?.top ?? Number(grid.dataset.initialHour)*60);
    }
    scroller.scrollLeft=saved?.left ?? 0;
    scroller.addEventListener('scroll',saveScroll,{passive:true});
    if(window.ResizeObserver){
      const observer=new ResizeObserver(fitSchedule);
      for(const el of [schedule,...panels])observer.observe(el);
    }else{
      window.addEventListener('resize',fitSchedule);
      schedule.addEventListener('toggle',fitSchedule,true);
    }
  }
  if (bubble) {
    const id=bubble.dataset.anchorId;
    opener=id?document.querySelector(`[data-id="${CSS.escape(id)}"],.map-point[href*="${CSS.escape(id)}"]`):null;
    anchorPoint=opener?pointFor(opener):{x:innerWidth/2,y:innerHeight/2};
    placeBubble();
  }
  // WebView may pan the SVG viewport even with touch-action on its children.
  // Reserve touches beginning on a dot, leaving blank canvas free to scroll.
  const graph=document.querySelector('.map-svg');
  if(graph){
    const points=[...graph.querySelectorAll('.map-point')];
    function fitGraph(){
      const phone=innerWidth<700;
      graph.setAttribute('viewBox',phone?'0 0 1000 910':'0 0 1000 570');
      const sy=phone?1.6:1;
      graph.querySelectorAll(':scope > path,:scope > rect').forEach(p=>p.setAttribute('transform','scale(1 '+sy+')'));
      graph.querySelectorAll(':scope > text').forEach(label=>{
        if(!label.dataset.orig)label.dataset.orig=label.getAttribute('y');
        label.setAttribute('y',Number(label.dataset.orig)*sy);
      });
      points.forEach(point=>{
        const {x,y}=point.dataset;
        point.setAttribute('transform','translate(0 '+(y*(sy-1))+')');
        const k=phone?3:1.65;
        point.querySelector('.pin').setAttribute('transform','translate('+x+' '+y+') scale('+k+') translate(-'+x+' -'+y+')');
      });
    }
    fitGraph();
    const viewport=graph.parentElement;
    try{
      const pos=JSON.parse(sessionStorage.getItem('map-after-drag'));
      sessionStorage.removeItem('map-after-drag');
      if(pos){
        viewport.scrollTo(pos.x,pos.y);
        window.scrollTo(0,pos.page);
      }
    }catch(_){}
    window.addEventListener('resize',fitGraph);
    for(const point of points){
      point.addEventListener('touchstart',e=>{
        if(e.cancelable)e.preventDefault();
      },{passive:false});
      point.addEventListener('contextmenu',e=>e.preventDefault());
      point.addEventListener('dragstart',e=>e.preventDefault());
      point.addEventListener('pointerdown',e=>{
        if(!e.isPrimary||e.button!==0)return;
        const base=point.getAttribute('transform'),rect=graph.getBoundingClientRect();
        let x=+point.dataset.x,active=false,vertical=false;
        point.setPointerCapture(e.pointerId);
        function move(ev){
          if(ev.pointerId!==e.pointerId)return;
          const dx=ev.clientX-e.clientX;
          if(!active&&Math.abs(ev.clientY-e.clientY)>Math.max(9,Math.abs(dx)))vertical=true;
          if(vertical||(!active&&Math.abs(dx)<9))return;
          active=true;
          x=Math.max(69,Math.min(931,+point.dataset.x+dx*1000/rect.width));
          point.setAttribute('transform',base+' translate('+(x-point.dataset.x)+' 0)');
          point.classList.add('sliding');
        }
        async function stop(ev){
          if(ev.pointerId!==e.pointerId)return;
          point.removeEventListener('pointermove',move);
          point.removeEventListener('pointerup',stop);
          point.removeEventListener('pointercancel',stop);
          point.classList.remove('sliding');
          if(ev.type==='pointercancel'||vertical){
            point.setAttribute('transform',base);
            return;
          }
          if(!active){
            // Cancelling touchstart suppresses the compatibility click.
            if(e.pointerType==='touch')openBubble(point,ev);
            return;
          }
          suppressClickUntil=Date.now()+400;
          const data=new URLSearchParams({action:'importance',id:point.dataset.key,tab:'map',position:Math.round(x/10),zoom:params.get('zoom')||1});
          try{
            const result=await post(data);
            try{
              sessionStorage.setItem('map-after-drag',JSON.stringify({x:viewport.scrollLeft,y:viewport.scrollTop,page:scrollY}));
            }catch(_){}
            location.assign(result.redirect);
          }
          catch(error){point.setAttribute('transform',base);message(error.message);}
        }
        point.addEventListener('pointermove',move);
        point.addEventListener('pointerup',stop);
        point.addEventListener('pointercancel',stop);
      });
    }
  }
})();

// Keep the one-line receipt in sync with both presets and manual input.
function updateReceipt(form){
  const picks=form.querySelector('.hour-picks[data-field]');
  if(!picks)return;
  const amount=form.elements[picks.dataset.field];
  picks.querySelectorAll('[data-hours]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.hours===+amount.value)));
  const receipt=form.querySelector('[data-range]');
  if(!receipt)return;
  const field=form.elements.session_start,day=form.elements.log_date;
  const panel=receipt.closest('details');
  if(panel.dataset.auto==='1' && amount.validity.valid && day.value===panel.dataset.today){
    // When the user hasn't chosen a start, keep the same session end.
    const m=Math.max(0,Number(panel.dataset.start)+30-Number(amount.value)*60);
    field.value=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  }
  const display=form.querySelector('[data-for=session_start]');
  if(display)display.textContent=field.value||'—';
  const [hh,mm]=field.value.split(':').map(Number);
  const end=hh*60+mm+60*Number(amount.value);
  const lang=document.documentElement.lang||'zh-Hant';
  const english=lang==='en';
  const today=english?'Today':'今日';
  const hrs=english?' h':lang==='zh-Hans'?' 小时':' 小時';
  const clock=n=>String(n).padStart(2,'0');
  const valid=field.value&&day.value&&end<=1440&&amount.validity.valid;
  receipt.textContent=valid?
    (day.value===receipt.closest('details').dataset.today?today:day.value)+' '+field.value+'–'+clock(Math.floor(end/60))+':'+clock(end%60)+' · '+amount.value+hrs:
    (english?'Check time and duration':lang==='zh-Hans'?'请检查时段':'請檢查時段');
  receipt.classList.toggle('risk',!valid);
}
document.addEventListener('click',event=>{
  const button=event.target.closest('.hour-picks[data-field] button');
  if(!button)return;
  const form=button.form,field=form.elements[button.parentElement.dataset.field];
  if(button.hasAttribute('data-custom')){
    const panel=field.closest('details');
    if(panel)panel.open=true;
    field.focus();field.select();return;
  }
  field.value=button.dataset.hours;
  updateReceipt(form);
});
for(const type of ['input','change'])document.addEventListener(type,e=>{
  if(!e.target.form)return;
  if(e.target.name==='session_start'||e.target.name==='log_date'){
    const panel=e.target.closest('.log-options');
    if(panel)panel.dataset.auto='0';
  }
  updateReceipt(e.target.form);
});
document.addEventListener('invalid',e=>{
  const panel=e.target.closest('details');
  if(panel)panel.open=true;
},true);
