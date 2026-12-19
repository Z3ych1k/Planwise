"""Shared map, capacity and interaction regressions."""
import unittest
from copy import deepcopy
from insights import overview
from test_planner import TODAY, D0, D1, task, state
from timetable import refresh
from nas.domain import apply, view
from android.runtime.main import task_bubble, task_map, summary
from storage import import_state, export_state


class OverviewTests(unittest.TestCase):
    def test_slack_accounts_for_prior_deadlines(self):
        s=state([task('essay',5,150),task('quiz',1,30)])
        refresh(s,TODAY)
        before=deepcopy(s)
        info=overview(s,TODAY,0)
        self.assertEqual(info['points']['essay']['slack'],60)
        self.assertTrue(info['points']['essay']['urgent'])
        self.assertEqual(info['short'],0)
        self.assertEqual(s,before)
        s['capacity'][D1]+=120
        self.assertFalse(overview(s,TODAY,0)['points']['essay']['urgent'])

    def test_dates_and_overdue(self):
        s=state([task(str(i),i,30) for i in (-1,0,2,5,7,14,30)],{D0:600})
        refresh(s,TODAY)
        info=overview(s,TODAY,0)
        self.assertEqual(info['overdue'],1)
        ys=[info['points'][str(i)]['y'] for i in (-1,0,2,5,7,14,30)]
        self.assertEqual(ys,sorted(ys))
        self.assertIsNone(info['points']['7']['slack'])
        self.assertIn('late-ring',task_map(s,TODAY,1))

    def test_today_excludes_past_and_reports_missing(self):
        s=state([task('work',0,90)])
        s['availability']={D0:[[540,660]]}
        refresh(s,TODAY)
        info=overview(s,TODAY,600)
        self.assertEqual((info['planned'],info['free'],info['short']),(30,30,60))
        self.assertIn('七日內到期仍欠',summary(info))

    def test_horizontal_drag_persists(self):
        s=state([task('work')])
        refresh(s,TODAY)
        apply(s,'importance',dict(id='work',position=21),TODAY,0)
        saved=import_state(export_state(s))
        self.assertFalse(saved['tasks'][0]['important'])
        self.assertEqual(view(saved,TODAY,0)['overview']['points']['work']['x'],210)
        for bad in [-1,101,'bad']:
            with self.assertRaises(ValueError):
                apply(s,'importance',dict(id='work',position=bad),TODAY,0)

    def test_goal_and_split_controls(self):
        s=state([task('n1',kind='goal'),task('essay')])
        refresh(s,TODAY)
        apply(s,'progress',dict(id='n1',session_start='09:00',actual='1'),TODAY,0)
        point=overview(s,TODAY,0)['points']['n1']
        self.assertEqual((point['week'],point['last'],point['urgent']),(60,D0,False))
        goal=task_bubble(s,TODAY,'n1',False,'map')
        self.assertIn('<progress',goal)
        self.assertIn('data-custom',goal)
        self.assertNotIn('拆出最後一段',task_bubble(s,TODAY,'essay',False,'map'))
        self.assertIn('class="advanced"',task_bubble(s,TODAY,'',True,'map'))
