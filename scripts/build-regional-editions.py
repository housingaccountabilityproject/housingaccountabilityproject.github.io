#!/usr/bin/env python3
"""Place existing published reporting in regional editions; never ingest drafts."""
from pathlib import Path
import site_menu
import library_guide
from reader_help_content import load as load_reader_help, render_phoenix_link, render_records_guide
import runpy
from html import escape
from urllib.parse import urlsplit, unquote, urljoin
import hashlib
import json
import re
import sys
from lxml import html
import feature_editorial
from approved_library_filters import TOPICS, expected_search_url

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://housingaccountabilityproject.github.io/'
CANONICAL_ORIGIN = json.loads((ROOT / '_data/canonical_origin.json').read_text())['origin']
REGIONS = {'tucson': 'Tucson & Pima County', 'phoenix': 'Phoenix & Maricopa County'}
CATALOG = json.loads((ROOT / 'data/category-search.json').read_text())['records']
RECORDS = {r['key']: r for r in CATALOG}
CATALOG_PATH = ROOT / 'data/editorial-stories.json'
NEW_PAGES = ['tucson.html', 'phoenix.html',
             'archive-tucson.html', 'archive-phoenix.html', 'library.html']


def clean(value):
    return ' '.join(value.split())


def local(url):
    u = urlsplit(url)
    if u.netloc and u.netloc != urlsplit(SITE).netloc:
        return url
    path = u.path.lstrip('/') or 'index.html'
    return path + ('?' + u.query if u.query else '') + ('#' + u.fragment if u.fragment else '')


def target(url):
    u = urlsplit(local(url))
    assert not u.scheme and not u.netloc, ('Expected local published destination', url)
    path = (ROOT / unquote(u.path)).resolve()
    assert path.is_relative_to(ROOT), url
    if path.is_dir():
        path /= 'index.html'
    assert path.is_file() and path.suffix == '.html', url
    doc = html.parse(str(path))
    nodes = doc.xpath('//*[@id=$id]', id=unquote(u.fragment)) if u.fragment else doc.xpath('//main')
    assert len(nodes) == 1, ('Missing or ambiguous destination', url)
    return nodes[0]


def link(url, title, css=''):
    return '<a href="' + escape(local(url), quote=True) + '"' + (f' class="{css}"' if css else '') + '>' + escape(title) + '</a>'


def load_stories(path=CATALOG_PATH):
    raw = json.loads(path.read_text())['stories']
    stories = {}
    for key, entry in raw.items():
        assert re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', key), key
        placements = entry['placements']
        assert placements and all(r in REGIONS and p in ('lead', 'reading', 'watch', 'archive') for r, p in placements.items()), key
        record = RECORDS.get(entry.get('recordKey'))
        if 'featureKey' in entry:
            item = feature_editorial.FEATURES[entry['featureKey']]
            assert entry['featureKey'] == key and placements == {item['region']: item['placement']}, key
            source = item['path']
            node = target(source)
            assert node.get('id') == 'main' and node.xpath('.//article[@id=$id]', id='feature-'+key), key
            story = dict(title=item['title'], summary=[item['teaser']], caveats=[item['qualifier']],
                         label=item['label'], sources=feature_editorial.citations((ROOT / item['markdown']).read_text()),
                         key=key, source=source, recordKey=None)
            assert story['sources'] and all(s['url'].startswith('https://') for s in story['sources']), key
        elif 'recordKey' in entry:
            assert record is not None, ('Unpublished or unknown record', key)
            assert not record.get('publicationPending'), key
            assert all(r in record.get('regionalScopes', [record['scope']]) for r in placements), ('Region mismatch', key)
            source = local(record['url'])
            node = target(source)
            story = dict(title=record['title'], summary=record['summary'], caveats=record['caveats'],
                         label=record['label'], sources=record['originals'], key=key, source=source,
                         recordKey=record['key'])
            if 'watch' in placements.values():
                assert record['category'] == 'questions', ('Only published questions belong on watch', key)
            elif any(p in ('lead', 'reading') for p in placements.values()):
                assert record['category'] != 'questions', ('Open questions stay on watch', key)
        else:
            source = entry['source']
            node = target(source)
            assert source == 'findings.html#f-012' and placements.keys() == {'tucson'}, key
            def texts(selector):
                matches = node.xpath(selector)
                assert matches, ('Empty published selector', key, selector)
                return [clean(n.text_content()) for n in matches]
            story = dict(title=texts(entry['headlineSelector'])[0], summary=texts(entry['summarySelector']),
                         caveats=texts(entry['qualificationSelector']), label=texts(entry['labelSelector'])[0],
                         sources=[{'title': clean(a.text_content()), 'url': urljoin(SITE + source, a.get('href'))}
                                  for a in node.xpath('.//a[@href]')], key=key, source=source, recordKey=None)
        assert not node.xpath('ancestor-or-self::*[@data-publication-pending="true"]'), key
        story.update(placements=placements, destination=entry.get('destination', source), illustration=entry.get('illustration'))
        target(story['destination'])
        story['related'] = RECORDS.get(entry.get('relatedRecordKey'))
        if 'relatedRecordKey' in entry:
            assert story['related'] and not story['related'].get('publicationPending')
            assert all(r == story['related']['scope'] for r in placements)
            target(story['related']['url'])
        if story['illustration']:
            allowed_illustrations = {
                ('findings.html#f-012', 'tucson', 'archive'): 'assets/tucson-house-arizona.webp',
                ('phoenix/housing-help.html#resource-wvhac', 'phoenix', 'archive'): 'assets/editorial/surprise-west-valley-sketch.webp',
            }
            assert len(placements) == 1
            region, placement = next(iter(placements.items()))
            assert allowed_illustrations.get((source, region, placement)) == story['illustration']['src'], ('Illustration does not match its published story', key)
            assert (ROOT / story['illustration']['src']).is_file()
        stories[key] = story
    for region in REGIONS:
        assert sum(s['placements'].get(region) == 'lead' for s in stories.values()) == 1, region
    return stories


def picks(stories, region, *placements):
    return [s for s in stories.values() if s['placements'].get(region) in placements]


def shell(region, title, body, page=None):
    path = page or ((region or 'library') + '.html')
    canonical = CANONICAL_ORIGIN + '/' + path
    full_title = escape(title) + ' | Housing Accountability Project'
    description = 'Published housing research, source records and open questions from the Housing Accountability Project.'
    share = ''
    if path in ('tucson.html', 'phoenix.html', 'library.html'):
        image = CANONICAL_ORIGIN + '/assets/brand/social-preview.png'
        alt = 'Housing Accountability Project. A magnifying glass frames a house over a research document beside the words “Follow the funding. Understand the outcomes.”'
        share = f'''<meta property="og:type" content="website">
<meta property="og:title" content="{full_title}">
<meta property="og:description" content="{description}">
<meta property="og:url" content="{canonical}">
<meta property="og:image" content="{image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{full_title}">
<meta name="twitter:description" content="{description}">
<meta name="twitter:image" content="{image}">
<meta name="twitter:image:alt" content="{alt}">'''
    version = hashlib.sha256((ROOT / 'assets/editorial.css').read_bytes()).hexdigest()[:12]
    return site_menu.assets(f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{full_title}</title><meta name="description" content="{description}"><link rel="canonical" href="{canonical}">{share}<link rel="stylesheet" href="assets/general-page-print-links.css"><script src="assets/general-page-print-links.js" defer></script><script src="assets/editorial.js" defer></script><link rel="icon" href="assets/brand/logo-mark.svg" type="image/svg+xml"><link rel="stylesheet" href="assets/editorial.css?v={version}"><link rel="alternate" type="application/atom+xml" title="HAP research updates" href="feed.xml"></head><body class="{region or 'arizona'}" data-editorial-navigation="true"><a class="skip" href="#main">Skip to content</a>{site_menu.header(path)}{body}{site_menu.footer(path, editorial=True)}<script data-goatcounter="https://housingaccountabilityproject.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script></body></html>''', path)


def illustration(story):
    image = story.get('illustration')
    if not image:
        return ''
    return f'<figure class="illustration story-illustration"><img src="{image["src"]}" width="{image["width"]}" height="{image["height"]}" alt="{escape(image["alt"], quote=True)}" decoding="async"><figcaption class="caption">{escape(image["caption"])}</figcaption></figure>'


def source_details(story):
    citations = ''.join('<li>' + link(s['url'], s['title']) + '</li>' for s in story['sources'])
    return '<details class="story-sources"><summary>Sources &amp; full reporting</summary><p>' + link(story['source'], story['label']) + '</p><ul>' + citations + '</ul></details>'


def teaser(story, *, deduplicate=False, stable_anchor=False):
    # Keep distinct story and record destinations, including their anchors.
    record_cta = '' if deduplicate and local(story['destination']) == local(story['source']) else link(
        story['source'], 'Read the record & qualifications', 'storylink')
    anchor = f' id="{story["key"]}"' if stable_anchor else ''
    return f'<article{anchor} data-story="{story["key"]}"><p class="meta">{escape(story["label"])}</p><h3>{link(story["destination"], story["title"])}</h3><p>{escape(story["summary"][0])}</p><details class="story-sources"><summary>Full context &amp; qualifications</summary><div>{''.join('<p>'+escape(p)+'</p>' for p in story['caveats'])}</div></details>{record_cta}</article>'


def filtered(key, label, css=''):
    url = expected_search_url(key)
    return f'<a data-filter="{key}" class="{css}" href="{url}">{escape(label)}</a>'


def topics(region):
    links = ''.join(filtered(region + '-' + topic, topic) for topic in TOPICS)
    return ('<nav class="paths archive-topics" aria-label="Search by record type">' + links
            + '<a href="search.html#providers">Organizations &amp; providers</a></nav>')


def navigation_style(page):
    return page.replace('</head>', '<link rel="stylesheet" href="' + library_guide.asset('assets/reader-paths.css') +
                        '"><script defer src="assets/reader-targets.js"></script></head>')


def front(stories, region):
    lead = picks(stories, region, 'lead')[0]
    reads = picks(stories, region, 'reading')
    watches = picks(stories, region, 'watch')
    is_tucson = region == 'tucson'
    help_path = 'housing-help.html' if is_tucson else 'phoenix/housing-help.html'
    intro = ('<div class="identity"><div><div class="edition">Regional edition</div>'
             '<h1>' + escape(REGIONS[region]) + '</h1>'
             '<p class="deck">Read local reporting and follow the records behind it.</p>'
             '<nav class="paths" aria-label="Regional research">'
             + link(f'archive-{region}.html', 'Research Archive', 'primary')
             + filtered(region, 'Search this region', 'primary')
             + (link('library.html#official-tucson-records', 'Official Tucson records') if is_tucson else '')
             + link(help_path, 'Local housing help') + '</nav></div></div>')
    short_leads = {
        'tucson-house': ('The temporary certificate covers only Tucson House’s 14th floor. It does not verify move-ins or completion of the whole building.', 'City parcel register · checked November 29, 2026'),
        'approved-nov19-02': ('The West Valley Housing Assistance Center offers housing assessment and navigation. Family shelter intake is handled off-site; the published unit count is not a vacancy count.', 'Native American Connections · checked November 21, 2026'),
    }
    lead_note, lead_date = short_leads.get(lead['key'], (lead['summary'][0], lead['label']))
    full = ''.join('<p>' + escape(part) + '</p>' for part in lead['summary'] + lead['caveats'])
    lead_body = (f'<article class="lead" data-story="{lead["key"]}"><h2>{link(lead["destination"], lead["title"])}</h2>'
                 f'<p class="meta landing-date">{escape(lead_date)}</p><p class="landing-takeaway"><strong>What the record shows</strong><br>{escape(lead_note)}</p>'
                 '<details class="story-sources landing-context"><summary>Full context &amp; qualifications</summary>'
                 + full + '</details>' + source_details(lead) + '</article>')
    art = illustration(lead)
    if not art and lead.get('related'):
        more = lead['related']
        art = '<aside class="lead-record"><p class="kicker">From the published record</p><h3>' + link(more['url'], more['title']) + '</h3><p>' + escape(more['summary'][0]) + '</p><p class="qualification">' + escape(' '.join(more['caveats'])) + '</p>' + link('phoenix/projects/moreland.html#sources', 'Open the source appendix', 'storylink') + '</aside>'
    coc_target = 'hud-coc-funding-court-tracker.html#' + ({'tucson': 'tucson-pima', 'phoenix': 'phoenix-maricopa'}[region])
    target(coc_target)
    coc_link = '<p class="meta">Federal housing policy · Research Updates</p><h3>' + link(coc_target, 'Who Gets HUD Homelessness Funding? The Court Fight and Arizona’s Next Steps') + '</h3>'
    oversight_target = 'research-updates.html#hud-oversight'
    target(oversight_target)
    oversight_link = '<article><h3>' + link(oversight_target, 'HUD Oversight') + '</h3></article>'
    craycroft_followup = ''
    if region == 'tucson':
        craycroft_url = 'research-updates.html#craycroft-towers-board-action-2026-11-18'
        target(craycroft_url)
        craycroft_followup = '<article><p class="meta">Tucson · Project update</p><h3>' + link(craycroft_url, 'Craycroft Towers: Board authorizes steps toward closing') + '</h3></article>'
    additional_reading = ''
    if region == 'phoenix':
        goal = 'phoenix/projects.html#goodyear-cdbg-action-plan-2026-27'
        target(goal)
        additional_reading = '<article><p class="meta">Goodyear · CDBG action plan</p><h3>' + link(goal, 'Goodyear plans home repairs and legal help for renters') + '</h3></article>'
    help_box = ('<aside class="landing-help"><p class="kicker">Need housing help?</p><h2>Find local help</h2>'
                '<p>Start with local shelter, rental or eviction resources. HAP does not take housing applications.</p>'
                + link(help_path, 'Open Housing Help', 'landing-help-link')
                + '<p class="landing-archived-lead">' + link(
                    'archive-' + region + '.html#' + ('tucson-house' if is_tucson else 'approved-nov19-02'),
                    'Earlier dated story: ' + ('Tucson House' if is_tucson else 'Surprise shelter guidance'))
                + '</p></aside>')
    if art:
        art = '<details class="landing-illustration"><summary>Story illustration or related record</summary>' + art + '</details>'
    content = intro + '<section aria-labelledby="latest"><div class="bar"><span id="latest">Lead Story</span></div><div class="storygrid">' + lead_body + '<div>' + help_box + art + '</div></div></section>'
    picks_by_region = {
        'tucson': (
            ('County Housing Funding: What the Records Show', 'research-updates.html#county-housing-funding-2026-11-08', 'Separates approvals from County spending and household outcomes.'),
            ('Craycroft and Lee Street: Council Vote Confirmed', 'research-updates.html#craycroft-council-vote-2026-11-09', 'Explains what the Council authorized and what the vote did not establish.'),
        ),
        'phoenix': (
            ('Moreland Phase II', 'phoenix/projects/moreland.html', 'See the proposed homes and funding reservations without inferring construction or availability.'),
            ('25th @ Bell', 'phoenix/projects/25th-at-bell.html', 'Read what two certificates establish and why current occupancy remains unverified.'),
        ),
    }[region]
    for _, url, _ in picks_by_region:
        target(url)
    # Keep the original contextual entries and their source links available without duplicating the selected links.
    selected_urls = {row[1]: row[2] for row in picks_by_region}
    by_url = {local(story['destination']): story for story in reads}
    visible = []
    for label, url, note in picks_by_region:
        story = by_url.get(local(url))
        if story:
            paragraphs = story['summary'] + story['caveats']
            if region == 'tucson' and story['key'] == 'county-housing-funding':
                # Only the identical adjacent summary and opening qualification.
                assert len(story['summary']) == 1 and paragraphs[0] == paragraphs[1]
                assert hashlib.sha256(paragraphs[0].encode()).hexdigest() == '199dd1e6ed6a28f9800e6da357d87fa11f1424f3c69964f7b5cde7770d2cb2da'
                paragraphs = paragraphs[1:]
            full = ''.join('<p>' + escape(x) + '</p>' for x in paragraphs)
            sources = source_details(story)
            visible.append(f'<article data-story="{escape(story["key"],quote=True)}"><h3>{link(url,label)}</h3><p>{escape(note)}</p><details class="story-sources"><summary>Full context</summary>{full}</details>{sources}</article>')
        else:
            visible.append(f'<article><h3>{link(url,label)}</h3><p>{escape(note)}</p></article>')
    feature_reading = [s for s in reads if s['key'] in ('pima-portfolio', 'phoenix-rio-fresco')]
    assert len(feature_reading) == 1, region
    legacy = ('<article class="federal-policy-update">' + coc_link + '</article>' + oversight_link + additional_reading + craycroft_followup
              + ''.join(teaser(story,deduplicate=True) for story in reads if story not in feature_reading and local(story['destination']) not in {local(u) for u in selected_urls}))
    content += ('<section class="news" id="keep-reading"><header class="section-head landing-section-heading"><h2>Keep Reading</h2>'
                + link('archive-' + region + '.html','Browse the archive','storylink')
                + '</header><div class="landing-reading">' + ''.join(teaser(s,deduplicate=True) for s in feature_reading) + ''.join(visible) + '</div>'
                + '<details class="landing-earlier"><summary>More from this edition</summary>' + legacy + '</details></section>')
    content += topics(region)
    content += ('<section class="following landing-watch"><header class="section-head"><h2>Things We’re Following</h2>'
                '<p>Open questions already in the published research. These are evidence gaps, not findings of wrongdoing.</p></header>'
                + ''.join(teaser(s,deduplicate=True) for s in watches) + '</section>')
    output = shell(region, REGIONS[region], '<main id="main" class="wrap region-landing" tabindex="-1">' + content + '</main>')
    return navigation_style(output.replace('</head>', '<link rel="stylesheet" href="assets/region-landing.css"></head>'))


def reading(region, title, content):
    return shell(region, title + ' · ' + REGIONS[region], '<main id="main" class="wrap reading" tabindex="-1"><p class="breadcrumbs">' + link(region + '.html', 'Current ' + REGIONS[region] + ' edition') + '</p><p class="kicker">' + escape(REGIONS[region]) + '</p><h1>' + escape(title) + '</h1>' + content + '</main>', page='archive-' + region + '.html')


def tucson_archive_updates(records):
    """Combine the published journal summaries with Tucson's existing update index."""
    journal = runpy.run_path(str(ROOT / 'scripts/build-research-updates.py'))
    items = journal['entries']((ROOT / journal['PAGE']).read_text(), ROOT)

    def key(url):
        parts = urlsplit(url)
        return (parts.path.lstrip('/'), parts.fragment)

    index = {key(r['url']): r for r in records}
    assert len(index) == len(records), 'Tucson updates index has repeated destinations'
    rows = []
    for e in items:
        href = journal['PAGE'] + '#' + e['id']
        record = index.pop(key(href), None)
        attributes = ' data-record-key="' + escape(record['key'], quote=True) + '"' if record else ''
        note = ('<p class="archive-note"><strong>Original index note: </strong>' + escape(record['id'] + ' · ' + record['label']) + '</p>') if record else ''
        rows.append(
            '<li data-update-summary="' + escape(e['id'], quote=True) + '"' + attributes + '><details><summary><span>'
            + escape(e['title']) + '</span><span class="update-date">' + escape(e['date_label'])
            + '</span></summary><div class="update-disclosure"><p>' + escape(e['summary']) + '</p>'
            + link(href, 'Read full article & sources', 'updates-read') + note + '</div></details></li>'
        )
    extra = ''.join(
        '<li data-record-key="' + escape(r['key'], quote=True) + '">' + link(r['url'], r['title'])
        + '<span>' + escape(r['id'] + ' · ' + r['label']) + '</span></li>' for r in index.values()
    )
    more = '<h3>Additional indexed reports</h3><ul class="archive-choices">' + extra + '</ul>' if extra else ''
    return ('<section aria-labelledby="archived-updates"><h2 id="archived-updates">Research updates</h2>'
            + f'<p class="archive-note">{len(items)} updates in publication order. Open any title for its original summary and a link to the full article and sources.</p>'
            + '<div class="archive-filter" hidden><label for="archive-filter">Find a research update</label>'
            '<input id="archive-filter" type="search" placeholder="e.g. Craycroft or housing funding" autocomplete="off">'
            '<p id="archive-filter-count" role="status"></p></div><ul class="unified-updates">'
            + ''.join(rows) + '</ul>' + more + '</section>')


def archive(stories, region):
    selected = picks(stories, region, 'lead', 'reading', 'archive')
    original = ('pima-safr', 'pima-portfolio', 'phoenix-audit', 'phoenix-rio-fresco', 'moreland')
    recent = [s for s in selected if s['key'] in original]
    earlier = [s for s in selected if s not in recent]

    def reporting(group):
        return '<div class="news">' + ''.join(teaser(s, deduplicate=True, stable_anchor=True) for s in group) + '</div>'

    body = ('<nav class="paths" aria-label="Regional research">'
            + filtered(region, 'Search this region', 'primary')
            + link('december-evidence.html', 'December evidence')
             + '<a href="#archived-updates">Research updates</a></nav>'
            '<h2 id="selected-reporting">Original reporting</h2>' + reporting(recent)
            + '<div id="published-index"><h2>Search the regional evidence</h2>' + topics(region) + '</div>')
    historical = ('<details class="prior-stories"><summary>Earlier reporting and qualifications</summary>'
                  + reporting(earlier) + '</details>')
    if region == 'tucson':
        updates = [r for r in CATALOG if region in r.get('regionalScopes', [r['scope']]) and r['category'] == 'updates']
        body += historical + tucson_archive_updates(updates)
        resources = [('research-updates.html', 'Dated articles and sources'),
                     ('findings.html', 'Findings and calculations'),
                     ('tucson/index.html', 'Historical methods and regional context')]
    else:
        body += '<h2 id="archived-updates">Research updates</h2>' + historical
        resources = [('phoenix/capital-fund.html', 'Capital Fund guide'),
                     ('phoenix/comparisons.html', 'Side-by-side comparisons'),
                     ('phoenix/index.html', 'Historical methods and regional context')]
    body += '<nav class="paths" aria-label="Sources and context">' + ''.join(link(*r) for r in resources) + '</nav>'
    body += '<p class="archive-end"><a href="#main">Back to top</a></p>'
    page = reading(region, 'Research Archive', body)
    if region == 'tucson':
        page = page.replace('</head>', '<link rel="stylesheet" href="assets/tucson-archive.css"><script src="assets/tucson-archive.js" defer></script></head>')
    return navigation_style(page)


def library():
    styles = '''<style id="library-reorganization">
.library-shared{margin:1.15rem 0 1.5rem}
.library-shared-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}
.library-shared-grid article{min-width:0;padding:.9rem 1rem;border:1px solid #cfdcde;border-radius:8px;background:#fffdf7;overflow-wrap:anywhere}
.library-shared-grid h3,.library-shared-grid p{margin:.2rem 0}
.library-shared-grid a{display:inline-flex;align-items:center;min-height:44px}
.library-shared-grid a:focus-visible{outline:3px solid #8b550f;outline-offset:2px}
.library-regions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.25rem;align-items:start;margin:.55rem 0 1.5rem}
.library-region-card{min-width:0;border:1px solid #cfdcde;border-radius:12px;background:#fffdf7;padding:1.1rem;scroll-margin-top:1rem}
.library-region-card:target{outline:3px solid #17675d;outline-offset:3px}
.library-region-card>.section-head{margin:-1.1rem -1.1rem 1rem;padding:1rem 1.1rem;background:#edf4f3;border-radius:11px 11px 0 0}
.library-region-card h3{margin:.1rem 0}
.statewide .landing-search{margin-top:1rem;display:inline-flex;align-items:center;min-height:44px;padding:.54rem .8rem;border-radius:5px;background:var(--green);color:var(--white);font-weight:750;text-decoration:none}
.statewide .landing-search:hover{background:var(--deep);text-decoration:underline}
.library-region-links{display:flex;flex-wrap:wrap;gap:0 1rem}
.library-region-card ul{list-style:none;margin:.65rem 0;padding:0}
.library-region-card li a,.library-research-center a{display:inline-flex;align-items:center;min-height:44px}
.library-extra{border-top:1px solid #dbe4e5;padding-top:.45rem}
.library-extra summary{cursor:pointer;min-height:44px;padding:.55rem 0;font-weight:700}
.library-region-card a:focus-visible,.library-extra summary:focus-visible,.library-research-center a:focus-visible{outline:3px solid #8b550f;outline-offset:2px}
.library-research-center{margin:.25rem 0;font-weight:700}
#official-phoenix-records table{width:100%;table-layout:fixed;border-collapse:collapse}
#official-phoenix-records th:first-child{width:40%}
#official-phoenix-records th,#official-phoenix-records td{padding:.35rem .4rem;text-align:left;vertical-align:top}
@media print{
@page{margin:.5in}
.library-extra>summary{break-after:avoid-page}
.library-extra::details-content{display:block;content-visibility:visible}
.agency-grid{display:block}
.agency-grid>div{display:block;margin:.6rem 0;padding:.65rem}
.agency-grid .paths{display:block!important;margin-top:.5rem}
.agency-grid .paths a,.agency-grid .paths a:first-child{display:block;padding:0;min-height:0;color:#111;background:none;text-decoration:underline;overflow-wrap:anywhere}
.agency-grid .paths a::after{content:" (" attr(href) ")";font-size:9pt}
#official-tucson-records h2,#official-tucson-records h3,#official-phoenix-records h2,#official-phoenix-records h3,#official-phoenix-records~.library-shared h2{break-after:avoid-page}#official-phoenix-records tr{break-inside:avoid-page}}
@media(max-width:760px){.library-regions{grid-template-columns:1fr}}
@media(max-width:480px){.library-shared-grid{grid-template-columns:1fr}}
</style>'''
    def shared_section(section_id, heading, cards, *, after_first=""):
        html = f'<section class="library-shared" aria-labelledby="{section_id}"><h2 id="{section_id}">{heading}</h2>'
        html += '<div class="library-shared-grid">'
        for position, (region, label, url, description) in enumerate(cards):
            region_label = f'<p class="edition">{escape(region)}</p>' if region else ''
            html += ('<article>' + region_label + '<h3>' + link(url, label) + '</h3><p>'
                     + escape(description) + '</p></article>')
            if position == 0:
                html += after_first
        return html + '</div></section>'

    reports = shared_section('library-reports', 'Read the reports', (
        ('Tucson & Pima County', 'Tucson Housing Funding and Outcomes',
         'reports/tucson-housing-funding-outcomes-2026.html', 'The first Tucson & Pima County report, with its dated findings and source references.'),
        ('Phoenix & Maricopa County', 'Phoenix Housing Funding and Outcomes',
         'phoenix/inaugural-report.html', 'The first Phoenix & Maricopa County report, with its dated findings and source references.'),
    ))
    rent_affordability = (
        '<article id="rent-affordability-data" aria-labelledby="rent-affordability-title">'
        '<h3 id="rent-affordability-title">Rent &amp; Affordability Data</h3>'
        '<p>Phoenix city rent estimate and its Census source. This is a survey estimate, '
        'not current asking rent, apartment availability, or program spending.</p><p>'
        '<a href="phoenix/records.html#PHX-WEB-026">Phoenix median gross rent estimate</a> · '
        '<a href="phoenix/records.html#source-PHX-CITY-007">Census ACS table B25064 and source notes</a>'
        '</p></article>'
    )
    reference = shared_section('library-reference', 'Understand the research', (
        ('', 'Research methods', 'research.html#standards', 'How HAP classifies evidence, compares financial records and handles corrections.'),
        ('', 'Corrections & History', 'research.html#corrections-history', 'What changed in published findings, why, and which sources support it.'),
        ('', 'Tucson glossary', 'glossary.html', 'Terms and identifiers used in Tucson & Pima County records.'),
        ('', 'Phoenix glossary', 'phoenix/glossary.html', 'Terms and identifiers used in Phoenix & Maricopa County records.'),
    ), after_first=rent_affordability)
    content = ('<p class="edition">Arizona / Research Library</p><h1>Research Library</h1>'
               '<p class="deck">Find public records in one place or browse the published reporting by region.</p>'
               '<a href="/search.html" class="landing-search">Search records</a>'
               ' <a href="search.html#providers" class="landing-search">Organizations &amp; providers</a>'
               '<p class="muted">Find funding, projects, questions and sources in both regions.</p>'
               '<section aria-labelledby="library-by-region"><h2 id="library-by-region">Browse by region</h2>'
               '<div class="library-regions">')
    def list_links(entries, css=''):
        attr = f' class="{css}"' if css else ''
        return '<ul' + attr + '>' + ''.join('<li>' + link(url, label) + '</li>' for label, url in entries) + '</ul>'

    for region in REGIONS:
        title = escape(REGIONS[region])
        inline = list_links([(f'Browse {REGIONS[region]}', f'{region}.html'),
                             ('Research Archive', f'archive-{region}.html')],
                            'library-region-links')
        inline = inline.replace('</ul>', '<li>' + filtered(region, 'Search this region') + '</li></ul>')
        content += (f'<section class="library-region-card" id="{region}" aria-labelledby="{region}-library-title">'
                    f'<header class="section-head"><h3 id="{region}-library-title">{title}</h3></header>'
                    + inline + '</section>')
    content += '</div></section>' + reports + reference
    content += ('<nav class="paths" aria-label="Guides and comparisons">'
                '<a href="phoenix/capital-fund.html">Capital Fund guide</a>'
                '<a href="phoenix/comparisons.html">Phoenix comparisons</a>'
                '<a href="hud-coc-funding-court-tracker.html">Federal court tracker</a>'
                '<a href="updates/2026-11-14-arizona-housing-research.html">Arizona Housing Research Snapshot</a></nav>')
    selected = [
        ('$1.5 Million CDBG Reallocation', 'findings.html#f-001'),
        ('What Still Needs Explaining in CDBG Spending?', 'findings.html#f-007'),
        ('Craycroft and Lee Street Voucher Allocations', 'findings.html#f-003'),
        ('Draft Versus Final Performance Reporting', 'findings.html#f-005'),
    ]
    content += ('<details class="library-extra" id="selected-tucson-findings">'
                '<summary>Tucson calculations and draft comparisons</summary>' + list_links(selected) + '</details>')
    page = shell(None, 'Research Library', '<main id="main" class="wrap statewide" tabindex="-1">' + content + '</main>')
    return navigation_style(library_guide.library(page.replace('</head>', styles + '</head>', 1)))


def homepage():
    path = ROOT / 'index.html'
    content = path.read_text()
    content = content.replace('href="tucson/index.html"', 'href="tucson.html"').replace('href="tucson/"', 'href="tucson.html"')
    content = content.replace('href="phoenix/index.html"', 'href="phoenix.html"').replace('href="phoenix/"', 'href="phoenix.html"')
    if 'href="library.html"' not in content:
        content = content.replace('<summary>Learn &amp; resources</summary><div>', '<summary>Learn &amp; resources</summary><div><a href="library.html">Research Library</a>', 1)
        content = content.replace('<nav class="reader-tools" aria-label="Reader tools">', '<nav class="reader-tools" aria-label="Reader tools"><a href="library.html">Research Library</a>', 1)
    if 'href="/search.html"' not in content:
        hero = '<p class="hero-intro">'
        assert content.count(hero) == 1
        end = content.index('</p>', content.index(hero)) + len('</p>')
        search = ('<p><a class="city-primary-link" href="/search.html">Search records</a></p>'
                  '<p>Projects, funding, questions, sources and updates from both regions.</p>')
        content = content[:end] + search + content[end:]
    path.write_text(content)


def agency_guide(scope, agencies, clerk=''):
    title = 'Official ' + REGIONS[scope] + ' records'
    anchor = f'official-{scope}-records'
    cards = []
    for agency in agencies:
        actions = ''.join(f'<a href="{escape(agency[k])}">{escape(agency[k+"Label"])}</a>'
                          for k in ('search', 'request'))
        cards.append(f'<div><h3>{escape(agency["name"])}</h3><p>{escape(agency["hint"])}</p>'
                     f'<div class="paths">{actions}</div></div>')
    if clerk:
        # Keep every Clerk resource and bookmark. Move the shared search link up once.
        old = '<a href="https://publicrecordssearch.phoenix.gov/">City Clerk Public Records Search</a>'
        assert clerk.count(old) == 1 and agencies[0]['search'] in old
        clerk = '<h3>Using the City Clerk’s records</h3>' + clerk.split('</h2>',1)[1].rsplit('</section>',1)[0].replace(old, 'City Clerk Public Records Search')
    return (f'<details class="library-extra"><summary>{escape(title)}</summary>'
            f'<section id="{anchor}" aria-labelledby="{anchor}-title">'
            f'<h2 id="{anchor}-title">Find official records</h2>'
            '<p>Start with a public search. For documents you cannot find, send a request to the agency that holds them.</p>'
            '<div class="agency-grid">' + ''.join(cards) + '</div>' + clerk + '</section></details>')


def build(stories):
    feature_editorial.render_articles(shell)
    for region in REGIONS:
        page = front(stories, region)
        if region == 'phoenix':
            page = render_phoenix_link(page, load_reader_help(ROOT))
        (ROOT / (region + '.html')).write_text(page)
        (ROOT / ('archive-' + region + '.html')).write_text(archive(stories, region))
    help_content = load_reader_help(ROOT)
    records = help_content['fragments']['official-guide']
    page = render_records_guide(library(), help_content)
    assert page.count(records) == 1
    agencies = json.loads((ROOT / '_data/records-guides.json').read_text())
    page = page.replace(records, agency_guide('tucson', agencies['tucson'])
                        + agency_guide('phoenix', agencies['phoenix'], records))
    (ROOT / 'library.html').write_text(page)
    # New report placements are generated from the same canonical evidence.
    import runpy
    runpy.run_path(str(ROOT / 'scripts/build-december-review.py'), run_name='__main__')
    homepage()
    feature_editorial.homepage()
    feature_editorial.sitemap()
    # Preserve the same reviewed ADOH placements for CLI and direct build() calls.
    from adoh_q1 import render_pages as render_adoh_q1
    render_adoh_q1(ROOT)
    from january_regions import apply as render_january
    render_january(ROOT)
    from january_placements import render
    from january_questions import load as load_questions, style
    archive_path = ROOT / 'archive-tucson.html'
    archive_path.write_text(style(render(archive_path.name, archive_path.read_text(), load_questions())))


if __name__ == '__main__':
    feature_editorial.render_articles(shell)
    build(load_stories(Path(sys.argv[1]) if len(sys.argv) > 1 else CATALOG_PATH))
    print('Built five editorial views from canonical story references.')

