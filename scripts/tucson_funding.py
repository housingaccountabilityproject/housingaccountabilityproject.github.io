"""Render the public Tucson funding register and its two search projections."""
from html import escape
from hashlib import sha256
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / '_data/tucson_funding.json').read_text())
SOURCES = DATA['sources']
ROWS = DATA['records']
REGISTER = DATA['register']
PROGRAMS = ('CDBG', 'HOME', 'ESG', 'HOPWA')
PAGE = 'https://housingaccountabilityproject.org/funding-explorer.html#'


def original(citation):
    source = citation['source']
    return {'title': f"{source} · {SOURCES[source]['title']} · {citation['locator']}",
            'url': citation['url']}


def citation_link(citation):
    link = original(citation)
    return f'<a class="tf-citation" href="{escape(link["url"])}">{escape(link["title"])}</a>'


def period(row):
    return {'years': [row['year']], 'label': row['period'], 'kind': row['basis'],
            'status': 'verified', 'hasUnknownComponent': False,
            'explanation': (f"Year filter uses the {row['basis'].lower()} shown on the record."
                            if row.get('reviewBatch') else f"{row['measure']} · {row['basis']}. {row['limit']}"),
            'evidence': [{'locator': c['locator'], 'url': c['url']} for c in row['citations']]}


def reader_limit(row):
    # Keep dated link availability separate from fiscal-period evidence.
    return ' '.join(filter(None, [row['limit'], row.get('accessNote')]))


def add_search_records(data):
    # Replace the generated projection on rebuild. Keep the original narrative entries.
    records = [r for r in data['records'] if not r.get('tucsonFunding')]
    for r in records:
        if r['scope'] != 'tucson' or r['category'] != 'funding' or r['anchor'] not in REGISTER:
            continue
        info = REGISTER[r['anchor']]
        r['sourceIds'] = list(dict.fromkeys(r['sourceIds'] + info['sources']))
        r['aliases'] = list(dict.fromkeys(r['aliases'] + info['aliases']))
        for c in info.get('citations', []):
            if original(c) not in r['originals']:
                r['originals'].append(original(c))
    for row in ROWS:
        rid = row['id']
        url = PAGE + rid.lower()
        records.append({
            'key': 'tucson:funding-explorer.html#' + rid.lower(), 'id': rid,
            'anchor': rid.lower(), 'scope': 'tucson', 'category': 'funding', 'tucsonFunding': True,
            'title': f"{row['program']} · {row['period']}", 'kind': row['measure'],
            'sourceType': 'Funding records', 'topics': [row['program']], 'place': row['area'],
            'programs': [row['program']], 'years': [row['year']], 'yearBasis': row['basis'],
            'yearNote': row['period'], 'programPeriod': period(row),
            'summary': [row['amount'] if row.get('reviewBatch') else
                        f"{row['amount']} · {row['measure']} · {row['area']}"],
            'caveats': [reader_limit(row)], 'notes': [], 'metadata': [], 'label': row['measure'],
            'url': url, 'contextUrl': url, 'links': [], 'aliases': row['aliases'],
            'originals': [original(c) for c in row['citations']],
            'sourceIds': [c['source'] for c in row['citations']], 'raw': {},
        })
    data['records'] = records


def article(row):
    rid = row['id']
    citations = '\n'.join(citation_link(c) for c in row['citations'])
    aliases = ''.join(f'<a href="data/arizona-cdbg-formula-allocation-source-rows.csv">Arizona evidence row {alias} (CSV)</a>'
                      for alias in row['aliases'] if alias.startswith('AZ-H'))
    measures = ('<table><caption>Separately reported spending measures — discrepancy remains open</caption><thead><tr><th>Measure</th><th>Amount</th><th>Funding ID</th></tr></thead><tbody>' + ''.join('<tr><td>'+escape(m['label'])+'</td><td>'+escape(m['amount'])+'</td><td>'+escape(m['fundingId'])+'</td></tr>' for m in row.get('measures', [])) + '</tbody></table>') if row.get('measures') else ''
    return f'''<article class="card tf-record" id="{rid.lower()}" data-catalog-entry>
<p class="meta">{rid} · {escape(row['period'])}</p>
<h3>{escape(row['program'])} · {escape(row['measure'])}</h3>
<p class="measure">{row['amount']}</p>
<p class="tf-area">{escape(row['area'])}</p>{measures}
<div class="fact">{citations}{aliases}</div>
<p class="limit">{escape(reader_limit(row))}</p>
</article>'''


def annual():
    years = range(2020, 2027)
    grid = {(int(r['year']), r['program']): r for r in ROWS
            if r['basis'] == 'Federal fiscal year' and r['measure'] == 'HUD formula allocation'}
    charts = ['<p class="tf-scale">Common scale · $0 to $6 million</p>']
    for program in PROGRAMS:
        charts.append(f'<ol class="tf-chart" data-chart="{program}" aria-label="{program} federal allocations">')
        for year in years:
            r = grid.get((year, program))
            if not r:
                charts.append(f'<li>{year} <span>Unverified</span></li>')
                continue
            amount = r['amount']
            pct = float(amount[1:].replace(',', '')) / 60000
            charts.append(f'<li><span>{year}</span><span class="tf-track"><span style="width:{pct:.4f}%"></span></span>'
                          f'<a id="chart-{r["id"].lower()}" href="#{r["id"].lower()}" aria-label="{program} FY{year} {amount}">{amount}</a></li>')
        charts.append('</ol>')
    table = ['<table class="tf-table"><caption>Federal formula allocations by program</caption>',
             '<thead><tr><th scope="col">Federal year</th>' +
             ''.join(f'<th scope="col">{p}</th>' for p in PROGRAMS) +
             '<th scope="col">HUD workbook</th></tr></thead><tbody>']
    for year in reversed(years):
        table.append(f'<tr><th scope="row">FY{year}</th>')
        source = None
        for program in PROGRAMS:
            row = grid.get((year, program))
            link = 'Unverified'
            if row:
                source = row['citations'][0]
                link = (f'<a data-amount="{program}" id="annual-{row["id"].lower()}" href="#{row["id"].lower()}" '
                        f'aria-label="{program} FY{year} {row["amount"]}">{row["amount"]}</a>')
            table.append(f'<td data-label="{program}">{link}</td>')
        ref = (f'<a href="{escape(source["url"])}">{source["source"]} · '
               f'{escape(source["locator"].split(", cell")[0])}</a>') if source else 'Unverified'
        table.append(f'<td data-label="HUD workbook">{ref}</td></tr>')
    return '\n'.join(charts + table + ['</tbody></table>'])



def record_link(key, label, prefix='history'):
    path = key.lower()
    return f'<a id="{prefix}-{path}" href="#{path}">{escape(label)}</a>'


def history_groups():
    groups = {
        'tf-historical': ['Earlier federal formula allocations · 1993–2007', 'HUD’s reported zeros apply to the grantee row. They say nothing about the number of people served.', []],
        'tf-formula-2008-19': ['Federal formula allocations · 2008–2019', 'Selected years only. The grantee line does not establish the amount spent in each community.', []],
        'tf-capital': ['Public Housing Capital Fund · Tucson AZ004', 'Original awards, net obligations and City audited expenditures use different measures.', []],
        'tf-operating': ['Public Housing Operating Fund · Tucson AZ004', 'Eligibility and prorated eligibility are separate. The 2026 amounts are interim.', []],
        'tucson-voucher-fy2025': ['Housing Choice Vouchers · Tucson AZ004 and Pima AZ033', 'Expenditures cover regular vouchers under 14.871. Compare the FY2026 payment figures separately.', []],
        'tf-coc': ['Continuum of Care awards · AZ-501 Tucson/Pima', 'FY2020 covers noncompetitive renewals and planning. Later renewal notices and requests are outside this series.', []],
        'tf-other': ['Other dated records · plans, transfers and obligations', 'City reporting periods and federal grant years describe different stages.', []],
    }
    lookup = {'Public Housing Capital Fund': 'tf-capital', 'Public Housing Operating Fund': 'tf-operating',
              'Housing Choice Vouchers': 'tucson-voucher-fy2025', 'Continuum of Care': 'tf-coc'}
    for r in ROWS + DATA['linked']:
        if r['measure'] == 'HUD formula allocation':
            if int(r['year']) >= 2020:
                continue
            group = 'tf-historical'
        elif r['program'] in PROGRAMS and 2008 <= int(r['year']) <= 2019 and 'allocation' in r['measure']:
            group = 'tf-formula-2008-19'
        else:
            group = lookup.get(r['program'], 'tf-other')
        groups[group][2].append(r)
    output = []
    for key, (label, note, items) in groups.items():
        output.append(f'<details id="{key}"><summary>{label} · {len(items)} records</summary><p>{note}</p><ul>')
        for r in sorted(items, key=lambda row: (-int(row['year']), row['program'], row['area'])):
            c = r['citations'][0]
            output.append(f'<li><span><strong>{escape(r["program"])}</strong> · {escape(r["area"])}'
                          f'<br>{escape(r["period"])} · {escape(r["measure"])}</span>'
                          f'<strong>{record_link(r["id"], r["amount"])}</strong>'
                          f'<a href="{escape(c["url"])}">{c["source"]} · {escape(c["locator"])}</a></li>')
        output.append('</ul></details>')
    return '\n'.join(output)


def highlights():
    awards = {r['program']: r for r in ROWS if r['year'] == '2025' and r['measure'] == 'HUD formula allocation'}
    links = [record_link(awards[p]['id'], p, 'context') for p in PROGRAMS]
    vouchers = [r for r in ROWS if r['year'] == '2025' and r['program'] == 'Housing Choice Vouchers']
    links2 = [record_link(r['id'], r['area'] + ' · ' + r['amount'], 'context') for r in vouchers]
    return ('<p><strong>Federal FY2025 allocations</strong><br>' + ' · '.join(links) +
            '. HOME covers the Tucson/Pima consortium.</p>'
            '<p><strong>City FY2025 audited voucher expenditures</strong><br>' + ' and '.join(links2) +
            '. Both amounts cover regular vouchers only. HUD budget authority remains unverified.</p>')


def update_periods():
    path = ROOT / 'data/funding-browser-periods.json'
    annotations = json.loads(path.read_text())
    reviews = {None: DATA['periodReview'], **DATA.get('additionalPeriodReviews', {})}
    ids = {b['id'] for b in reviews.values()}
    rows = [r for r in annotations['records'] if r['review'].get('batch_id') not in ids]
    batches = [b for b in annotations['accepted_batches'] if b['id'] not in ids]
    for r in ROWS:
        batch = reviews[r.get('reviewBatch')]
        rows.append({'scope': 'tucson', 'id': r['id'], 'key': 'tucson:' + r['id'],
                     'programPeriod': period(r), 'knownDates': [], 'periodLeads': [],
                     'review': {'status': 'accepted_handoff', 'batch_id': batch['id'],
                                'checked_on': batch['checked_on'],
                                'source_basis': 'Program, recipient, period, measure and citation matched to source-linked funding records.'}})
    for key, batch in reviews.items():
        members = [r for r in ROWS if r.get('reviewBatch') == key]
        previous = next((b for b in annotations['accepted_batches'] if b['id'] == batch['id']), None)
        if key is None and previous:
            assert previous['records'] == len(members)
            batches.append(previous)
        else:
            reviewed = json.dumps(members, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
            batches.append({**batch, 'records': len(members), 'handoff_sha256': sha256(reviewed).hexdigest(),
                            'scope': 'tucson', 'digest_basis': 'Canonical JSON of reviewed records in register order'})
    annotations.update(records=rows, accepted_batches=batches)
    path.write_text(json.dumps(annotations, ensure_ascii=False, indent=2) + '\n')


def build():
    path = ROOT / 'funding-explorer.html'
    text = path.read_text()

    def replace(key, content):
        nonlocal text
        start, end = f'<!-- {key}:start -->', f'<!-- {key}:end -->'
        before, tail = text.split(start)
        _, after = tail.split(end)
        text = before + start + '\n' + content + '\n' + end + after

    replace('annual', annual())
    replace('history', history_groups())
    replace('highlights', highlights())
    replace('records', '\n'.join(article(row) for row in ROWS))
    links = [f'<li' + (f' id="{doc["anchor"]}"' if doc.get('anchor') else '') + f'><button type="button" data-query="{key}">{key}</button> '
             f'<a href="{escape(doc["url"])}">{escape(doc["title"])}</a></li>'
             for key, doc in sorted(SOURCES.items())]
    replace('sources', '<ul>\n' + '\n'.join(links) + '\n</ul>')
    info = dict(REGISTER)
    for key, record in REGISTER.items():
        if record.get('citations'):
            replace(key, ''.join(citation_link(c) for c in record['citations']))
    for row in ROWS:
        info[row['id'].lower()] = {
            'program': row['program'], 'periods': [[row['basis'], row['year']]],
            'measure': row['measure'], 'area': row['area'], 'aliases': row['aliases'],
            'sources': [c['source'] for c in row['citations']]}
    encoded = json.dumps(info, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
    replace('metadata', f'<script type="application/json" id="tf-index">{encoded}</script>')
    path.write_text(text)
    update_periods()


if __name__ == '__main__':
    build()
