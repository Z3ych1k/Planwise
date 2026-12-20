// Keep form values on the original fields. Dialogs never submit their parent form.
globalThis.PlanwisePanels = (() => {
  let current;
  function element(tag, cls, text) {
    const el = document.createElement(tag);
    el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function button(text, action, cls='') {
    const b = element('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', action);
    return b;
  }
  function close() {
    if (!current?.open) return false;
    current.close();
    return true;
  }
  function panel(title, cls, tr) {
    close();
    const dialog = element('dialog', 'panel '+cls);
    const head = element('div','panel-head');
    const content = element('div','panel-content');
    const dismiss = button('', () => dialog.close(), 'panel-close');
    dismiss.setAttribute('aria-label', tr('關閉氣泡'));
    head.append(element('h2','',title),dismiss);
    dialog.setAttribute('aria-label', title);
    dialog.append(head,content);
    document.body.append(dialog);
    dialog.addEventListener('click', event => {
      event.stopPropagation();
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      if (dialog === current) current = null;
      dialog.remove();
    });
    current = dialog;
    return {dialog,content};
  }
  function help(trigger,tr) {
    const {dialog,content} = panel(tr('使用說明'),'help-panel',tr);
    content.append(trigger.nextElementSibling.content.cloneNode(true));
    dialog.showModal();
    const icon = trigger.querySelector('span');
    function position(){
      const rect = trigger.getBoundingClientRect();
      const mark = icon.getBoundingClientRect();
      const left = Math.max(12,Math.min(rect.left-6,innerWidth-dialog.offsetWidth-12));
      const spaceBelow = innerHeight-rect.bottom, spaceAbove=rect.top;
      const above = spaceBelow < dialog.offsetHeight+24 && spaceAbove > spaceBelow;
      dialog.classList.toggle('above',above);
      dialog.style.maxHeight=Math.max(90,(above?spaceAbove:spaceBelow)-22)+'px';
      const top = above ? rect.top-dialog.offsetHeight-4 : rect.bottom+4;
      const tip = mark.left+mark.width/2-left;
      dialog.style.setProperty('--tip',tip+'px');
      Object.assign(dialog.style,{margin:'0',left:left+'px',top:top+'px',
        transformOrigin:tip+'px '+(above?'bottom':'top')});
    }
    position();
    window.addEventListener('resize',position);
    dialog.addEventListener('close',()=>window.removeEventListener('resize',position));
  }
  function confirmDelete(tr,title=tr('確定刪除此任務？'),label=tr('刪除任務')) {
    const {dialog,content} = panel(title,'delete-panel',tr);
    content.append(button(tr('取消'),()=>dialog.close(),'secondary'),
      button(label,()=>dialog.close('delete'),'delete-confirm'));
    dialog.showModal();
    return new Promise(resolve => dialog.addEventListener('close',()=>resolve(dialog.returnValue==='delete')));
  }

  const pad = n => String(n).padStart(2,'0');
  function calendar(field,content,choose,tr) {
    // Match the Hong Kong date used by the scheduler, including near midnight.
    const today = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
    let [year,month] = (field.value || today).split('-').map(Number);
    let months = false;
    const cap = field.max || '9999-12-31', floor = field.min || '0001-01-01';
    const format = options => new Intl.DateTimeFormat(document.documentElement.lang,options);
    const names = format({month:'short'});
    const heading = format({year:'numeric',month:'long'});
    const weekdays = format({weekday:'short'});
    const nav = element('div','month-nav'), grid = element('div','date-grid');
    const actions = element('div','date-actions');
    if (!field.required && field.name!=='due') actions.append(button(tr('清除日期'),()=>choose('')));
    if (today>=floor && today<=cap) actions.append(button(tr('今日'),()=>choose(today)));
    content.append(nav,grid,actions);
    function draw() {
      const date = new Date(2000,month-1,1);
      date.setFullYear(year);
      const prefix = String(year).padStart(4,'0')+'-'+pad(month);
      function step(delta) {
        const arrow = button(delta<0?'‹':'›',()=>{
          if (months) year+=delta;
          else {
            month+=delta;
            if (month===13) {month=1;year++;}
            if (month===0) {month=12;year--;}
          }
          draw();
        });
        arrow.setAttribute('aria-label',tr(months?(delta<0?'上一年':'下一年'):(delta<0?'上一個月':'下一個月')));
        const bound = months ? String(year).padStart(4,'0') : prefix;
        arrow.disabled = delta<0 ? bound<=floor.slice(0,bound.length) : bound>=cap.slice(0,bound.length);
        return arrow;
      }
      nav.replaceChildren(step(-1),button((months?year:heading.format(date))+' ▾',()=>{
        months=!months; draw();
      }),step(1));
      grid.replaceChildren();
      grid.classList.toggle('months',months);
      if (months) {
        for(let i=1;i<=12;i++){
          const key = prefix.slice(0,5)+pad(i);
          const b = button(names.format(new Date(2023,i-1,1)),()=>{
            month=i; months=false; draw();
          });
          b.disabled = key<floor.slice(0,7) || key>cap.slice(0,7);
          b.setAttribute('aria-pressed',String(field.value.startsWith(key)));
          grid.append(b);
        }
        return;
      }
      for(let i=0;i<7;i++) grid.append(element('span','weekday',weekdays.format(new Date(2023,0,1+i))));
      for(let i=0;i<date.getDay();i++) grid.append(element('span',''));
      for(let i=1;date.getMonth()===month-1;i++,date.setDate(i)) {
        const iso = prefix+'-'+pad(i);
        const b = button(i,()=>choose(iso),iso===today?'today':'');
        b.disabled = iso>cap || iso<floor;
        b.setAttribute('aria-label',iso);
        b.setAttribute('aria-pressed',String(iso===field.value));
        grid.append(b);
      }
    }
    draw();
  }

  function pick(field,title,tr) {
    const date = field.type==='date';
    const time = field.hasAttribute('data-clock');
    const {dialog,content} = panel(title,date?'date-panel':time?'clock-panel':'choice-panel',tr);
    function choose(value) {
      dialog.close();
      field.value=value;
      for (const type of ['input','change']) field.dispatchEvent(new Event(type,{bubbles:true}));
    }
    if (date) calendar(field,content,choose,tr);
    else for (const option of field.options) {
      if (time && !option.value) continue;
      const b = button(option.text,()=>choose(option.value));
      b.disabled=option.disabled;
      b.setAttribute('aria-pressed',String(option.selected));
      content.append(b);
    }
    dialog.showModal();
    if (!date) {
      const selected=content.querySelector('[aria-pressed=true]');
      if (selected) {
        content.scrollTop=selected.offsetTop+(selected.offsetHeight-content.clientHeight)/2;
        selected.focus({preventScroll:true});
      }
    }
  }
  function install(root,tr) {
    if (!window.HTMLDialogElement?.prototype.showModal) return;
    for (const field of root.querySelectorAll('select,input[type=date]')) {
      if (field.hidden) continue;
      const title = field.getAttribute('aria-label') || field.labels?.[0]?.firstChild?.textContent.trim()
        || field.previousElementSibling?.textContent.trim() || field.name;
      const trigger = button('',()=>pick(field,title,tr),'picker-field');
      trigger.dataset.for = field.name;
      trigger.setAttribute('aria-haspopup','dialog');
      trigger.disabled=field.disabled;
      if (field.id) {
        trigger.id='open-'+field.id;
        for (const label of Array.from(field.labels||[])) if(label.htmlFor===field.id)label.htmlFor=trigger.id;
      }
      field.before(trigger);
      field.hidden=true;
      function sync() {
        trigger.textContent = field.selectedOptions?.[0]?.text || field.value || '—';
        trigger.setAttribute('aria-label',title+' · '+trigger.textContent);
      }
      field.addEventListener('change',sync);
      field.addEventListener('invalid',event=>{
        event.preventDefault();
        requestAnimationFrame(()=>{if(!current && field.isConnected)trigger.click();});
      });
      sync();
    }
  }
  return {install,help,confirmDelete,close};
})();
