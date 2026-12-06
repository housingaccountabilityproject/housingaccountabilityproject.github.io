#!/usr/bin/env python3
"""Adversarial tests for the exact Tucson card change in shared search data."""
import json
from pathlib import Path
import subprocess

from site_inspection_preservation import (
    TUCSON_CARDS_BASE,
    tucson_project_fixture_delta,
    tucson_search_record_delta,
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
