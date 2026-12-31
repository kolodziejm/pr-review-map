import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]


class WorkspaceRouteTests(unittest.TestCase):
    def test_routes_allow_workspace_navigation_and_reject_malformed_input(self):
        mount = (ROOT / 'assets/journey/mount.js').read_text()
        validator = mount[mount.index('  function validRoute('):mount.index('  window.isReviewRoute =')]
        routes = {
            'reader': True, 'reader/decision': True, 'reader/reminders': True,
            'reader/history': True, 'reader/change/W': True, 'reader/goal/W': True,
            'reader/stage/W/Before%20rollout': True,
            'reader/topic/W/Before%20merge/Payments%20%2F%20billing': True,
            'reader/scenario/W/0': True, 'reader/scenarios/W': True,
            'reader/files/W': True, 'reader/findings/W': True, 'reader/dismissed/W': True,
            'reader/review/3': True, 'reader/story/0': True, 'pr/W': True,
            'reader/stage/W': False, 'reader/change/%zz': False,
            'reader/change/%00': False, 'reader/review/-1': False,
            'reader/decision/extra': False, 'reader/unknown/W': False,
            'reader/change/W?x': False, 'classic': False,
        }
        code = validator + '\nconst routes = ' + json.dumps(routes) + ';\n' + '''
          for (const [route, expected] of Object.entries(routes)) {
            if (validRoute(route) !== expected) throw Error(route);
          }
        '''
        subprocess.run(['node', '-e', code], check=True, capture_output=True, text=True)


if __name__ == '__main__':
    unittest.main()
