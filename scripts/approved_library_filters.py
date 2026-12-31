"""Static check for the exact reviewed Research Library links into unified Search."""
from urllib.parse import quote
import json
from lxml import html

STATES = {
    "efsp": {
        "q": "EFSP"
    },
    "operating": {
        "q": "\"Operating Fund\""
    },
    "ep": {
        "q": "EFSP",
        "region": "Tucson & Pima County",
        "type": "Funding"
    },
    "em": {
        "q": "EFSP",
        "region": "Phoenix & Maricopa County",
        "type": "Funding"
    },
    "es": {
        "q": "EFSP",
        "type": "Sources"
    },
    "opd": {
        "type": "Funding",
        "program": "Public Housing Operating Fund • ALN 14.850"
    },
    "ops": {
        "q": "\"Operating Fund\"",
        "type": "Sources"
    },
    "sp": {
        "q": "shelter",
        "region": "Tucson & Pima County"
    },
    "sm": {
        "q": "shelter",
        "region": "Phoenix & Maricopa County"
    },
    "vash": {
        "type": "Funding",
        "program": "HUD-VASH"
    },
    "fss": {
        "type": "Funding",
        "program": "Family Self-Sufficiency"
    },
    "ross": {
        "type": "Funding",
        "program": "ROSS service coordinators"
    },
    "soar": {
        "type": "Funding",
        "program": "ROSS for Education • Project SOAR"
    }
}
REGIONS = {'tucson': 'Tucson & Pima County', 'phoenix': 'Phoenix & Maricopa County'}
TOPICS = ('Funding', 'Sources', 'Questions', 'Updates')
BATCHES = ('original', '2026-12-29', '2026-12-30')
STATES['december'] = {'added': 'december'}
for batch in BATCHES:
    STATES[batch] = {'added': batch}
for scope, region in REGIONS.items():
    STATES[scope] = {'region': region}
    for topic in TOPICS:
        STATES[scope + '-' + topic] = {'region': region, 'type': topic}

PLACEMENTS = {
    'library.html': ('efsp', 'operating', 'tucson', 'phoenix'),
    'december-evidence.html': BATCHES + ('december', 'ep', 'em', 'es', 'efsp', 'opd', 'ops', 'operating',
                               'sp', 'sm', 'vash', 'fss', 'ross', 'soar'),
}


for scope in REGIONS:
    for prefix in ('', 'archive-'):
        PLACEMENTS[prefix + scope + '.html'] = (scope, *(scope + '-' + t for t in TOPICS))


def expected_search_url(key):
    state = dict(q='', region='', type='', year='', program='', stage='',
                 facet='', subject='', page=1, size=6)
    state.update(STATES[key])
    share = dict(version=1, surface='unified-search', state=state)
    return 'search.html#hap-search=' + quote(
        json.dumps(share, separators=(',', ':'), ensure_ascii=False), safe="!~*'()")


def is_approved_library_filter(path, href):
    return any(expected_search_url(key) == href for key in PLACEMENTS.get(path, ()))


def verify_library_filters(root):
    for path, keys in PLACEMENTS.items():
        doc = html.parse(str(root / path))
        links = doc.xpath('//a[@data-filter or contains(@href, "#hap-search=")]')
        assert [(a.get('data-filter'), a.get('href')) for a in links] == [
            (key, expected_search_url(key)) for key in keys], ('Unexpected search filter', path)
    assert len(STATES) == len(set(map(expected_search_url, STATES))) == 27
    search = html.parse(str(root / 'search.html'))
    assert search.xpath('//*[@id="count"]') and search.xpath('//*[@id="q"]')
    for asset in ('assets/unified-search.js', 'assets/search-options.js'):
        assert (root / asset).is_file() and any(
            src.split('?')[0] == asset for src in search.xpath('//script/@src')), asset
