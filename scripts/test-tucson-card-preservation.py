#!/usr/bin/env python3
"""Adversarial tests for the exact Tucson card change in shared search data."""
import json
from pathlib import Path
import subprocess
import tempfile

from site_inspection_preservation import (
    LARIAT_PR122_BASE,
    LARIAT_CRAYCROFT_FIXTURE_BASE,
    TUCSON_CARDS_BASE,
    tucson_craycroft_fixture_delta,
    lariat_craycroft_fixture_delta,
    tucson_project_fixture_delta,
    tucson_search_record_delta,
    verify_lariat_pr122_successor,
    verify_current_tucson_stage_scope,
    verify_tucson_cards_candidate,
)

ROOT = Path(__file__).resolve().parents[1]


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def index(content):
    return json.loads(content.decode('utf-8').split('=', 1)[1].rstrip(';\n'))


def serialize(payload):
    return b'window.HAP_SEARCH_INDEX=' + json.dumps(
        payload, ensure_ascii=False, separators=(',', ':')).encode('utf-8') + b';\n'


def rejected(call, label):
    try:
        call()
    except AssertionError:
        print('PASS rejected ' + label)
        return
    raise AssertionError('Accepted ' + label)


def main():
    if subprocess.run(['git', 'merge-base', '--is-ancestor', LARIAT_PR122_BASE, 'HEAD'],
                      cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        craycroft_path = '.github/reader-qa/pr35-current-a4.json'
        craycroft_before = git('show', LARIAT_CRAYCROFT_FIXTURE_BASE + ':' + craycroft_path)
        craycroft_after = git('show', 'HEAD:' + craycroft_path)
        assert lariat_craycroft_fixture_delta(craycroft_before, craycroft_after) == frozenset((
            'assets/search-index.js', 'assets/search-source-urls.js', 'data/search-coverage.json'))
        print('PASS accepted exactly the three current Lariat search pins in Craycroft A4')

        bad_record = json.loads(craycroft_after)
        bad_record['records'][0]['url'] += '#unrelated'
        rejected(lambda: lariat_craycroft_fixture_delta(
            craycroft_before, json.dumps(bad_record, ensure_ascii=False).encode()),
            'protected Craycroft record/link edit')
        bad_pin = json.loads(craycroft_after)
        bad_pin['publicPins']['assets/search-print.js'] = '0' * 64
        rejected(lambda: lariat_craycroft_fixture_delta(
            craycroft_before, json.dumps(bad_pin, ensure_ascii=False).encode()),
            'unrelated Craycroft search pin edit')

        with tempfile.TemporaryDirectory(prefix='hap-lariat-receipt-') as directory:
            historical = Path(directory) / 'receipt'
            subprocess.run(['git', 'worktree', 'add', '--detach', str(historical), 'HEAD'],
                           cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
            try:
                verify_lariat_pr122_successor(historical)  # Historical receipt only; no old release replay.
            finally:
                subprocess.run(['git', 'worktree', 'remove', '--force', str(historical)],
                               cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
        current_scope = verify_current_tucson_stage_scope(ROOT)
        expected_scope = {
            'housing-projects.html', '.github/reader-qa/project-cards-r5.json',
            'scripts/site_inspection_preservation.py', 'scripts/test-tucson-card-preservation.py',
        }
        if not current_scope:
            assert git('rev-parse', 'HEAD').decode().strip() == git('rev-parse', 'origin/main').decode().strip(), (
                'No Tucson stage delta outside clean main')
            print('PASS clean main has no current Tucson stage delta')
            return
        assert current_scope == expected_scope, ('Current-main Tucson stage scope did not match', sorted(current_scope))
        print('PASS exact reviewed Tucson stage/filter change against current main')

        with tempfile.TemporaryDirectory(prefix='hap-tucson-scope-controls-') as directory:
            clean_main = Path(directory) / 'clean-main'
            unrelated_release = Path(directory) / 'later-release'
            subprocess.run(['git', 'worktree', 'add', '--detach', str(clean_main), 'origin/main'],
                           cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
            try:
                assert verify_current_tucson_stage_scope(clean_main) == set()
                print('PASS clean main has no current Tucson stage delta')
            finally:
                subprocess.run(['git', 'worktree', 'remove', '--force', str(clean_main)],
                               cwd=ROOT, check=True, stdout=subprocess.DEVNULL)

            subprocess.run(['git', 'worktree', 'add', '--detach', str(unrelated_release), 'origin/main'],
                           cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
            try:
                unrelated = unrelated_release / 'phoenix' / 'records.html'
                unrelated.write_bytes(unrelated.read_bytes() + b'<!-- unrelated later release -->\n')
                subprocess.run(['git', 'add', 'phoenix/records.html'], cwd=unrelated_release, check=True)
                subprocess.run(['git', '-c', 'user.name=HAP private test', '-c',
                                'user.email=hap-private-test@example.invalid', 'commit', '-m',
                                'test later unrelated release'], cwd=unrelated_release, check=True,
                               stdout=subprocess.DEVNULL)
                assert verify_current_tucson_stage_scope(unrelated_release) == set()
                print('PASS later unrelated release triggers no Rincon-specific rule')
            finally:
                subprocess.run(['git', 'worktree', 'remove', '--force', str(unrelated_release)],
                               cwd=ROOT, check=True, stdout=subprocess.DEVNULL)

        with tempfile.TemporaryDirectory(prefix='hap-tucson-scope-negative-') as directory:
            unrelated = Path(directory) / 'candidate-with-phoenix-edit'
            subprocess.run(['git', 'worktree', 'add', '--detach', str(unrelated), 'HEAD'],
                           cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
            try:
                extra = unrelated / 'phoenix' / 'records.html'
                extra.write_bytes(extra.read_bytes() + b'<!-- unrelated Phoenix edit -->\n')
                subprocess.run(['git', 'add', 'phoenix/records.html'], cwd=unrelated, check=True)
                subprocess.run(['git', '-c', 'user.name=HAP private test', '-c',
                                'user.email=hap-private-test@example.invalid', 'commit', '-m',
                                'test unrelated Phoenix scope rejection'], cwd=unrelated, check=True,
                               stdout=subprocess.DEVNULL)
                rejected(lambda: verify_current_tucson_stage_scope(unrelated),
                         'unrelated Phoenix edit alongside the reviewed Tucson change')
            finally:
                subprocess.run(['git', 'worktree', 'remove', '--force', str(unrelated)],
                               cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
        print('PASS historical Lariat receipt and current-main scope controls')
        return
    verify_tucson_cards_candidate(ROOT)
    before = git('show', TUCSON_CARDS_BASE + ':assets/search-index.js')
    after = git('show', 'HEAD:assets/search-index.js')
    assert len(tucson_search_record_delta(before, after)) == 2
    print('PASS accepted exact Tucson search change: Milagro and Sugar Hill IDs only')

    edited = index(after)
    tucson = next(row for row in edited['records']
                  if row['url'] == 'housing-projects.html#project-pub-001')
    tucson['text'] += ' unrelated Tucson change'
    rejected(lambda: tucson_search_record_delta(before, serialize(edited)),
             'unrelated Tucson search-record edit')

    fixture_path = '.github/reader-qa/project-cards-r5.json'
    fixture_before = git('show', TUCSON_CARDS_BASE + ':' + fixture_path)
    fixture_after = json.loads(git('show', 'HEAD:' + fixture_path))
    tucson_project_fixture_delta(fixture_before, json.dumps(fixture_after, ensure_ascii=False).encode())
    print('PASS accepted exact Tucson fixture update; Phoenix fixture preserved')

    craycroft_path = '.github/reader-qa/pr35-current-a4.json'
    craycroft_before = git('show', 'a290b18da5bd5b102d4d0d7055e77844787afc58:' + craycroft_path)
    craycroft_after = git('show', 'HEAD:' + craycroft_path)
    assert tucson_craycroft_fixture_delta(craycroft_before, craycroft_after) == frozenset((
        'assets/search-index.js', 'assets/search-source-urls.js', 'data/search-coverage.json'))
    print('PASS accepted only the three exact Tucson shared-search output pins in Craycroft fixture')

    unrelated_craycroft = json.loads(craycroft_after)
    unrelated_craycroft['records'][0]['url'] += '#unrelated'
    rejected(lambda: tucson_craycroft_fixture_delta(
        craycroft_before, json.dumps(unrelated_craycroft, ensure_ascii=False).encode()),
        'Craycroft record-link edit')
    unrelated_pin = json.loads(craycroft_after)
    unrelated_pin['publicPins']['assets/search-print.js'] = '0' * 64
    rejected(lambda: tucson_craycroft_fixture_delta(
        craycroft_before, json.dumps(unrelated_pin, ensure_ascii=False).encode()),
        'unrelated Craycroft pin edit')

    unrelated_tucson = json.loads(json.dumps(fixture_after))
    unrelated_tucson['housing-projects.html']['cards']['west-point-apartments-ii']['title'] += ' edit'
    rejected(lambda: tucson_project_fixture_delta(
        fixture_before, json.dumps(unrelated_tucson, ensure_ascii=False).encode()),
        'unrelated Tucson card edit')

    unrelated_phoenix = json.loads(json.dumps(fixture_after))
    unrelated_phoenix['phoenix/projects.html']['cards']['project-pueblo']['title'] += ' edit'
    rejected(lambda: tucson_project_fixture_delta(
        fixture_before, json.dumps(unrelated_phoenix, ensure_ascii=False).encode()),
        'unrelated Phoenix card edit')


if __name__ == '__main__':
    main()
