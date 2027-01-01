"""Validate the January legacy Search inventory before replaying older tests."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
import json
import subprocess
import sys

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
BASE = 'b0971b92af96830dba3160354674e3f6f48ef363'
PREFIX = 'questions-records.html#'
BOOKMARKS = {
    'additional-record-questions-2026': 'q-023',
    'county-questions-title': 'q-021',
    'county-questions-fy27-q1': 'q-021',
    'county-price-records-2026': 'q-022',
    'FQ-035': 'q-035',
}


def verify_legacy_search(raw: bytes) -> bytes:
    old = subprocess.check_output(['git','show', BASE + ':assets/search-index.js'], cwd=ROOT)
    assert sha256(old).hexdigest() == 'dd4a0d930fc22bfc4b34e769927948dfeabeed89532ffaeb59a4f38a95ad288b'
    def parse(data):
        return json.loads(data.split(b'window.HAP_SEARCH_INDEX=', 1)[1].rstrip(b';\n'))
    previous, current = parse(old), parse(raw)
    assert current['version'] == previous['version']
    assert len(current['records']) == 652 and len(previous['records']) == 649
    for index in [previous, current]:
        assert len(index['coverage']) == 14
        assert Counter(row['url'].split('#')[0] for row in index['records']) == {
            page['page']:page['records'] for page in index['coverage']}
    before, after = [Counter(r['url'] for r in s['records']) for s in (previous,current)]
    assert before-after == Counter(PREFIX+key for key in BOOKMARKS)
    assert after-before == Counter(PREFIX+key for key in [
        'q-021','q-022','q-023','q-035','q-038','q-039','q-040','pima-hpg'])
    page = html.parse(str(ROOT/'questions-records.html'))
    for anchor, dest in BOOKMARKS.items():
        alias, = page.xpath('//*[@id=$alias]',alias=anchor)
        assert alias.xpath('ancestor::article/@id') == [dest], anchor
    questions = json.loads((ROOT/'_data/january-questions.json').read_text())
    for number in [*range(1,24),35,38,39,40]:
        key = 'Q-%03d' % number
        source = questions[key]
        row, = [r for r in current['records'] if r['url']==PREFIX+key.lower()]
        assert not row['historical'] and row['title']==source['title'], key
        assert all(s in row['text'] for s in [*source['paragraphs'],source['gap']]), key
    # The reviewed headline remains searchable in the dated record.
    coc, = [r for r in current['records'] if r['url']==PREFIX+'q-020']
    assert 'Which Projects Do the CoC Funding Decisions Concern?' in coc['text']
    assert coc['title']=='Which project kept its funding?'
    assert sha256(raw).hexdigest() == 'd74418f0790aac7149f9cec8b93736eb81699358760061d7b18c656d8b2269e4', 'January legacy Search drift'
    return old


if __name__ == '__main__':
    sys.stdout.buffer.write(verify_legacy_search(sys.stdin.buffer.read()))
