import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from scenarios import _workspace
from library_db import Library


class WorkspaceContractTests(unittest.TestCase):
    def test_optional_labels_and_decision_choices(self):
        value = {'stageLabel': 'Before launch', 'topic': 'Payments',
                 'question': 'When should access end?', 'title': 'Access after cancellation',
                 'consequence': 'A customer keeps access until the paid date.',
                 'choices': [{'label': 'At expiry', 'comment': 'Keep access until expiry.'}]}
        self.assertEqual(_workspace(value, 'review.workspace', 'Decision'), value)
        self.assertEqual(_workspace({'title': 'Payment may fail'}, 'workspace', 'Risk'),
                         {'title': 'Payment may fail'})

    def test_rejects_invalid_or_ambiguous_workspace(self):
        for value, kind in [
            ({}, 'Risk'), ({'title': ' '}, 'Risk'), ({'unknown': 'x'}, 'Risk'),
            ({'choices': []}, 'Decision'),
            ({'choices': [{'label': 'A', 'comment': 'B'}]}, 'Risk'),
            ({'choices': [{'label': 'A', 'comment': 'B'}, {'label': ' a ', 'comment': 'C'}]}, 'Decision'),
            ({'choices': [{'label': 'A'}]}, 'Decision'),
        ]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                _workspace(value, 'workspace', kind)

    def test_related_uses_identified_repository_and_pr(self):
        with tempfile.TemporaryDirectory() as folder:
            db = Library(Path(folder))
            def save(title, urls):
                meta = {'title': title, 'repository': 'test', 'mode': 'journey',
                        'findings': 1, 'files': 0, 'prs': [{'url': u} for u in urls]}
                return db.save({'title': title}, meta)
            first = save('first', ['https://github.com/acme/one/pull/42'])
            related = save('related', ['https://github.com/ACME/one/pull/42'])
            save('other repo', ['https://github.com/acme/two/pull/42'])
            save('unknown', [''])
            results = db.related(first)
            self.assertEqual([x['id'] for x in results], [related])
            self.assertNotIn('state', results[0])
            self.assertIn('reviewUrl', results[0])
            with self.assertRaises(KeyError):
                db.related('missing')


if __name__ == '__main__':
    unittest.main()
