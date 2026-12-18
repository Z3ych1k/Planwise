"""Round trips through the same move action used by web and NAS."""
import unittest
from copy import deepcopy
from nas.domain import apply
from android.runtime.main import task_bubble
from test_schedule_changes import request
from tempfile import TemporaryDirectory
from pathlib import Path
from test_planner import state, task
from timetable import refresh
from test_planner import TODAY, D0



class SegmentTests(unittest.TestCase):
    def setUp(self):
        self.s = state([task('A',delta=0,amount=120),task('B',delta=1,amount=60)])
        self.s.update(availability={D0:[[540,840]]},capacity={D0:300})
        refresh(self.s,TODAY)

    def move(self, start, end, dest, **more):
        apply(self.s, 'move_block', dict(id='A',source_date=D0,source_start=start,
              source_end=end,new_date=D0,new_start=dest,**more), TODAY, 0)

    def pieces(self):
        return [(b['start'],b['end']) for b in self.s['calendar'] if b['task_id']=='A']

    def test_split_bridge_and_repeat(self):
        for _ in range(2):
            self.move('09:00','11:00','12:00',part_start='09:30',part_end='10:00')
            self.assertEqual(self.pieces(),[(540,570),(600,660),(720,750)])
            self.move('12:00','12:30','09:30')
            self.assertEqual(self.pieces(),[(540,660)])

    def test_reject_bad_ranges_and_conflicts(self):
        for a,b,d in [('08:30','10:00','12:00'),('10:00','10:00','12:00'),
                      ('09:15','10:00','12:00'),('09:00','10:00','11:00'),
                      ('09:00','09:30','10:00'),('10:00','11:30','12:00')]:
            before=deepcopy(self.s)
            with self.assertRaises(ValueError):
                self.move('09:00','11:00',d,part_start=a,part_end=b)
            self.assertEqual(before,self.s)

    def test_android_round_trip(self):
        html=task_bubble(self.s,TODAY,'A',False,'schedule',{'source_date':[D0],'source_start':['09:00']})
        self.assertIn('name="part_start"',html)
        self.assertIn('name="part_end"',html)
        with TemporaryDirectory() as folder:
            path=Path(folder)/'plan.json'
            args=dict(action='move_block',id='A',source_date=D0,new_date=D0)
            self.s,(status,_)=request(self.s,path,**args,source_start='09:00',source_end='11:00',
                part_start='10:00',part_end='11:00',new_start='12:00')
            self.assertEqual(status,200)
            self.assertEqual(self.pieces(),[(540,600),(720,780)])
            self.s,(status,_)=request(self.s,path,**args,source_start='12:00',source_end='13:00',new_start='10:00')
            self.assertEqual(status,200)
            self.assertEqual(self.pieces(),[(540,660)])
