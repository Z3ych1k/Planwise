"""Read-only map and time-budget projections for both Planwise clients."""
from datetime import date, timedelta
from timetable import available_cells, cells, may_borrow


def overview(state, today, cutoff):
    """Measure scheduling slack only inside the planner's seven-day window.

    Reserve pins first, then consume free slots in deadline order. A later task
    cannot claim the same spare time as earlier work. Compare against the actual
    calendar separately so a missed session is never counted as future work.
    """
    now = today.isoformat()
    week = (today - timedelta(days=today.weekday())).isoformat()
    regular = available_cells(state, today, cutoff)
    allowed = available_cells(state, today, cutoff, True) if state.get('borrow_private') else regular
    booked = cells(state.get('calendar', []))
    planned = {c for c in allowed if c[0] == now and c in booked}
    free = {c for c in regular if c[0] == now and c not in booked}
    active = [t for t in state['tasks'] if not t['completed']]
    points = {t['id']:dict(week=0,last='',slack=None,missing=0,days=None) for t in active}
    for row in state['work_log']:
        if row['task_id'] in points and row['date'] <= now:
            info = points[row['task_id']]
            info['last'] = max(info['last'],row['date'])
            if row['date'] >= week:
                info['week'] += row['minutes']
    pins = cells(state.get('pins', []))
    used = set(pins)
    due_count = 0
    for t in sorted(active,key=lambda t:(t['due'],not t['important'],t['id'])):
        info = points[t['id']]
        if t['kind']=='goal':
            info['y'] = 450
            continue
        days = (date.fromisoformat(t['due'])-today).days
        info['days'] = days
        y = 78 if days<0 else 112+days*48 if days<=3 else 323+min(127,(days-4)*6)
        if 0 <= days < 7:
            due_count += 1
            pool = allowed if may_borrow(state,t,today) else regular
            window = {c for c in pool if t['start'] <= c[0] <= t['due']}
            eligible = [c for c in window if c not in used or pins.get(c)==t['id']]
            # Use this task's pins, then ordinary time before borrowing personal time.
            eligible.sort(key=lambda c:(c not in pins,c not in regular,c))
            used.update(eligible[:t['minutes']//30])
            info['slack'] = len(eligible)*30-t['minutes']
            reserved = sum(booked.get(c)==t['id'] for c in window)
            info['missing'] = max(0,t['minutes']-reserved*30)
            if info['missing'] or info['slack']<0:
                y = min(y,125)
            elif info['slack']<=60:
                y = min(y,158+info['slack'])
        info['y'] = 100 if t.get('awaiting') else y

    # Prefer horizontal separation so nearby deadlines retain their order.
    placed = []
    for t in sorted(active,key=lambda t:(points[t['id']]['y'],t['id'])):
        info = points[t['id']]
        right = t['important']
        lo,hi = (558,931) if right else (69,442)
        x = max(lo,min(hi,10*t.get('importance',74 if right else 26)))
        y = info['y']
        top,bottom = (78,262) if y<292 else (323,466)
        options = [(xx,yy) for dy in (0,55,-55,110,-110,165,-165)
                   for yy in [y+dy] if top<=yy<=bottom
                   for xx in [x]+list(range(lo,hi+1,74))]
        def distance(pos):
            return abs(pos[0]-x)+4*abs(pos[1]-y)
        xx,yy = next((p for p in sorted(options,key=distance)
                      if all(abs(p[0]-a)>=70 or abs(p[1]-b)>=49 for a,b in placed)), (x,y))
        placed.append((xx,yy))
        info.update(x=xx,y=yy,urgent=yy<292)
    return dict(points=points,planned=30*len(planned),free=30*len(free),due_count=due_count,
                overdue=sum(p['days'] is not None and p['days']<0 for p in points.values()),
                short=sum(p['missing'] for p in points.values()),
                waiting=sum(bool(t.get('awaiting')) for t in active))
