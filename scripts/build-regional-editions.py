#!/usr/bin/env python3
"""Place existing published reporting in regional editions; never ingest drafts."""
from pathlib import Path
import runpy
from html import escape
from urllib.parse import urlsplit, unquote, urljoin
import hashlib
import json
import re
import sys
from lxml import html

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://housingaccountabilityproject.github.io/'
CANONICAL_ORIGIN = json.loads((ROOT / '_data/canonical_origin.json').read_text())['origin']
REGIONS = {'tucson': 'Tucson & Pima County', 'phoenix': 'Phoenix & Maricopa County'}
CATALOG = json.loads((ROOT / 'data/category-search.json').read_text())['records']
RECORDS = {r['key']: r for r in CATALOG}
CATALOG_PATH = ROOT / 'data/editorial-stories.json'
NEW_PAGES = ['tucson.html', 'phoenix.html', 'watch-tucson.html', 'watch-phoenix.html',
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
        if 'recordKey' in entry:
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
                ('findings.html#f-012', 'tucson', 'lead'): 'assets/tucson-house-arizona.webp',
                ('phoenix/housing-help.html#resource-wvhac', 'phoenix', 'lead'): 'assets/editorial/surprise-west-valley-sketch.webp',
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


def edition_nav(region):
    routes = [(region + '.html#latest', 'Lead Story'), (region + '.html#keep-reading', 'Keep Reading'),
              ('watch-' + region + '.html', 'Watchlist'), ('archive-' + region + '.html', 'Archive'),
              ('library.html#' + region, 'Research Library'),
              ('housing-help.html' if region == 'tucson' else 'phoenix/housing-help.html', 'Housing help')]
    return '<nav class="desk-nav" aria-label="In this edition">' + ''.join(link(u, t) for u, t in routes) + '</nav>'


def home_brand():
    # Keep the homepage's wrapping, decorative mark and accessible name as the
    # shared source; the editorial stylesheet only supplies its scoped sizing.
    nodes = html.parse(str(ROOT / 'index.html')).xpath('//a[contains(concat(" ", normalize-space(@class), " "), " brand-home ")]')
    assert len(nodes) == 1, 'Expected one statewide home link'
    brand = nodes[0]
    brand.set('class', brand.get('class') + ' brand')
    return html.tostring(brand, encoding='unicode', with_tail=False)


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
    tabs = link('index.html', 'Arizona') + ''.join(
        '<a href="' + r + '.html"' + (' aria-current="page"' if region == r else '') + '>' + escape(n.replace(' County', '')) + '</a>'
        for r, n in REGIONS.items())
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{full_title}</title><meta name="description" content="{description}"><link rel="canonical" href="{canonical}">{share}<link rel="stylesheet" href="assets/general-page-print-links.css"><script src="assets/general-page-print-links.js" defer></script><script src="assets/editorial.js" defer></script><link rel="icon" href="assets/brand/logo-mark.svg" type="image/svg+xml"><link rel="stylesheet" href="assets/editorial.css?v={version}"><link rel="alternate" type="application/atom+xml" title="HAP research updates" href="feed.xml"></head><body class="{region or 'arizona'}" data-editorial-navigation="true"><a class="skip" href="#main">Skip to content</a><header class="mast"><div class="wrap">{home_brand()}<nav class="switch" aria-label="Regional editions">{tabs}</nav></div></header>{body}<footer class="footer wrap"><nav aria-label="Reader tools">{link('library.html', 'Research Library')} {link('about.html', 'About')} {link('contact.html', 'Contact')} {link('privacy.html', 'Privacy')} {link('feed.xml', 'Updates feed')}</nav><p>Independent public research. Read each finding with its date and source.</p><p>Regional editions organize already-published reporting. Dates and unresolved findings remain attached to the original records.</p></footer><script data-goatcounter="https://housingaccountabilityproject.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script></body></html>'''


def illustration(story):
    image = story.get('illustration')
    if not image:
        return ''
    return f'<figure class="illustration story-illustration"><img src="{image["src"]}" width="{image["width"]}" height="{image["height"]}" alt="{escape(image["alt"], quote=True)}" decoding="async"><figcaption class="caption">{escape(image["caption"])}</figcaption></figure>'


def source_details(story):
    citations = ''.join('<li>' + link(s['url'], s['title']) + '</li>' for s in story['sources'])
    return '<details class="story-sources"><summary>Sources &amp; full reporting</summary><p>' + link(story['source'], story['label']) + '</p><ul>' + citations + '</ul></details>'


def teaser(story, *, deduplicate=False):
    # Keep distinct story and record destinations, including their anchors.
    record_cta = '' if deduplicate and local(story['destination']) == local(story['source']) else link(
        story['source'], 'Read the record & qualifications', 'storylink')
    return f'<article data-story="{story["key"]}"><p class="meta">{escape(story["label"])}</p><h3>{link(story["destination"], story["title"])}</h3><p>{escape(story["summary"][0])}</p><details class="story-sources"><summary>Full context &amp; qualifications</summary><div>{''.join('<p>'+escape(p)+'</p>' for p in story['caveats'])}</div></details>{record_cta}</article>'


def library_cards(routes):
    return '<div class="library-cards">' + ''.join(f'<article><h3>{link(u, t)}</h3><p>{escape(note)}</p></article>' for t, u, note in routes) + '</div>'


def paths_for(region):
    if region == 'tucson':
        return [('Older regional overview', 'tucson/index.html', 'Original reporting, historical notes and dated updates.'),
                ('Findings', 'findings.html', 'Published findings and the limits of each source.'),
                ('Evidence & questions', 'evidence.html', 'Original source register and numbered research questions.'),
                ('Housing projects', 'housing-projects.html', 'Project records and separate outcome measures.'),
                ('Funding & outcomes report', 'reports/tucson-housing-funding-outcomes-2026.html', 'The dated report with its corrections and qualifications.'),
                ('Search Tucson records', 'search.html', 'Sources, Funding, Questions and Updates, with print tools.')]
    return [('Older regional overview', 'phoenix/index.html', 'Original reporting, historical notes and dated updates.'),
            ('Evidence & records', 'phoenix/records.html', 'Published evidence, source references and open questions.'),
            ('Housing projects', 'phoenix/projects.html', 'Project profiles with dates and financing distinctions.'),
            ('Questions & records needed', 'phoenix/questions.html', 'Published questions and the evidence needed to answer them.'),
            ('Funding report', 'phoenix/capital-fund.html', 'The dated Capital Fund review and its limitations.'),
            ('Search Phoenix records', 'phoenix/search.html', 'Sources, Funding, Questions and Updates, with print tools.')]


def front(stories, region):
    lead = picks(stories, region, 'lead')[0]
    reads = picks(stories, region, 'reading')
    watches = picks(stories, region, 'watch')[:3]
    is_tucson = region == 'tucson'
    search_path = 'search.html' if is_tucson else 'phoenix/search.html'
    help_path = 'housing-help.html' if is_tucson else 'phoenix/housing-help.html'
    intro = '<div class="identity"><div><div class="edition">Regional edition</div><h1>' + escape(REGIONS[region]) + '</h1><p class="deck">One place for current reporting, records, open questions and housing help.</p></div>' + link(search_path, 'Search ' + region.title(), 'landing-search') + '</div>'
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
                + link(help_path, 'Open Housing Help', 'landing-help-link') + '</aside>')
    if art:
        art = '<details class="landing-illustration"><summary>Story illustration or related record</summary>' + art + '</details>'
    paths = {
        'tucson': ('housing-projects.html', 'funding-explorer.html', 'questions-records.html', 'evidence.html'),
        'phoenix': ('phoenix/projects.html', 'phoenix/records.html#view-funding', 'phoenix/questions.html', 'phoenix/records.html#view-source'),
    }[region]
    tasks = zip(('Housing projects','Funding records','Questions & records','Browse the evidence'), paths, (
        'See developments and the milestone documented for each.',
        'Distinguish what was approved from what was paid or spent.',
        'See what’s verified and what records are still needed.',
        'Read the original records and what each one supports.'))
    content = intro + '<section aria-labelledby="latest"><div class="bar"><span id="latest">Lead Story</span></div><div class="storygrid">' + lead_body + '<div>' + help_box + art + '</div></div></section>'
    content += '<section class="edition-library landing-tasks"><header class="section-head"><h2>Explore the research</h2></header>' + library_cards(tasks) + '</section>'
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
            full = ''.join('<p>' + escape(x) + '</p>' for x in story['summary'] + story['caveats'])
            sources = source_details(story)
            visible.append(f'<article data-story="{escape(story["key"],quote=True)}"><h3>{link(url,label)}</h3><p>{escape(note)}</p><details class="story-sources"><summary>Full context</summary>{full}</details>{sources}</article>')
        else:
            visible.append(f'<article><h3>{link(url,label)}</h3><p>{escape(note)}</p></article>')
    legacy = ('<article class="federal-policy-update">' + coc_link + '</article>' + oversight_link + additional_reading + craycroft_followup
              + ''.join(teaser(story,deduplicate=True) for story in reads if local(story['destination']) not in {local(u) for u in selected_urls}))
    content += ('<section class="news" id="keep-reading"><header class="section-head landing-section-heading"><h2>Keep Reading</h2>'
                + link('archive-' + region + '.html','Browse the archive','storylink')
                + '</header><div class="landing-reading">' + ''.join(visible) + '</div>'
                + '<details class="landing-earlier"><summary>More from this edition</summary>' + legacy + '</details></section>')
    content += ('<section class="following landing-watch"><header class="section-head"><h2>Things We’re Following</h2>'
                '<p>Open questions and the exact records that could help answer them.</p></header>'
                + link('watch-' + region + '.html','View the watchlist','storylink')
                + '<details><summary>Questions featured in this edition</summary>' + ''.join(teaser(s,deduplicate=True) for s in watches) + '</details></section>')
    content += edition_nav(region) + '<details class="landing-remaining"><summary>More research links</summary>' + library_cards(paths_for(region)) + '</details>'
    output = shell(region, REGIONS[region], '<main id="main" class="wrap region-landing" tabindex="-1">' + content + '</main>')
    return output.replace('</head>', '<link rel="stylesheet" href="assets/region-landing.css"></head>')


def reading(region, title, content):
    return shell(region, title + ' · ' + REGIONS[region], '<main id="main" class="wrap reading" tabindex="-1"><p class="breadcrumbs">' + link(region + '.html', 'Current ' + REGIONS[region] + ' edition') + '</p><p class="kicker">' + escape(REGIONS[region]) + '</p><h1>' + escape(title) + '</h1>' + edition_nav(region) + content + '</main>', page=('watch-' if title == 'Things We’re Following' else 'archive-') + region + '.html')


def watch(stories, region):
    return reading(region, 'Things We’re Following', '<p class="summary">Open questions already in the published research. These are evidence gaps, not findings of wrongdoing.</p><div class="watch-desk">' + ''.join('<div class="watch-row">' + teaser(s) + '<aside class="watch-next"><p class="kicker">Next evidence</p><p>' + escape(' '.join(s['summary'] + s['caveats'])) + '</p>' + link(s['source'], 'Read the question & source limits') + '</aside></div>' for s in picks(stories, region, 'watch')) + '</div>')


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
    highlights = '<div class="news">' + ''.join(teaser(s, deduplicate=True) for s in picks(stories, region, 'lead', 'reading', 'archive')) + '</div>'
    groups = []
    categories = [('updates', 'Updates & reports'), ('funding', 'Funding records')]
    if region == 'phoenix':
        categories.append(('findings', 'Project findings & outcomes'))
    else:
        categories = [('funding', 'Funding records')]
    categories.extend([('sources', 'Sources & project evidence'), ('questions', 'Questions & records needed')])
    for category, label in categories:
        records = [r for r in CATALOG if region in r.get('regionalScopes', [r['scope']]) and r['category'] == category]
        rows = ''.join('<li data-record-key="' + escape(r['key'], quote=True) + '">' + link(r['url'], r['title']) + '<span>' + escape(r['id'] + ' · ' + r['label']) + '</span></li>' for r in records)
        groups.append(f'<details class="archive-group"><summary>{label} ({len(records)})</summary><ul class="archive-choices">{rows}</ul></details>')
    count = sum(region in r.get('regionalScopes', [r['scope']]) for r in CATALOG)
    if region == 'tucson':
        updates = [r for r in CATALOG if region in r.get('regionalScopes', [r['scope']]) and r['category'] == 'updates']
        intro = ('<p class="summary">Current and earlier reporting. Original links, dates and corrections remain attached to each record.</p>'
                 '<nav class="archive-jumps" aria-label="Jump within the Tucson archive"><a href="#selected-reporting">Selected reporting</a>'
                 '<a href="#archived-updates">Research updates</a><a href="#published-index">Published research index</a></nav>')
        sections = ('<h2 id="selected-reporting">Selected reporting</h2>' + highlights + tucson_archive_updates(updates)
                    + '<h2 id="published-index">Published research index</h2><p>' + str(count - len(updates))
                    + ' more indexed records, grouped by research category. Updates and reports are listed above.</p>' + ''.join(groups)
                    + '<p class="archive-end"><a href="#main">Back to top</a></p>')
        return reading(region, 'Research Archive', intro + sections).replace(
            '</head>', '<link rel="stylesheet" href="assets/tucson-archive.css"><script src="assets/tucson-archive.js" defer></script></head>')
    return reading(region, 'Research Archive', '<p class="summary">Current and earlier reporting. Original links, dates and corrections remain attached to each record.</p><h2>Selected reporting</h2>' + highlights + '<h2>Published research index</h2><p>' + str(count) + ' indexed records, grouped by research category.</p>' + ''.join(groups))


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
.library-task-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.45rem}
.library-task-grid a{display:block;min-width:0;min-height:44px;padding:.57em;border:1px solid #b9cec1;border-radius:7px;background:#fff;overflow-wrap:anywhere;text-decoration:none;font-weight:730;color:#145752}
.library-task-grid a span{text-decoration:underline;text-underline-offset:.2em}
.library-task-grid small{display:block;color:#40534e;font-size:.8em;font-weight:500;margin-top:.2em}
.library-region-links{display:flex;flex-wrap:wrap;gap:0 1rem}
.library-region-card ul{list-style:none;margin:.65rem 0;padding:0}
.library-region-card li a,.library-research-center a{display:inline-flex;align-items:center;min-height:44px}
.library-extra{border-top:1px solid #dbe4e5;padding-top:.45rem}
.library-extra summary{cursor:pointer;min-height:44px;padding:.55rem 0;font-weight:700}
.library-region-card a:focus-visible,.library-extra summary:focus-visible,.library-research-center a:focus-visible{outline:3px solid #8b550f;outline-offset:2px}
.library-research-center{margin:.25rem 0;font-weight:700}
@media(max-width:760px){.library-regions{grid-template-columns:1fr}}
@media(max-width:480px){.library-shared-grid{grid-template-columns:1fr}.library-task-grid a{font-size:.91rem}}
</style>'''
    def shared_section(section_id, heading, cards):
        html = f'<section class="library-shared" aria-labelledby="{section_id}"><h2 id="{section_id}">{heading}</h2>'
        html += '<div class="library-shared-grid">'
        for region, label, url, description in cards:
            region_label = f'<p class="edition">{escape(region)}</p>' if region else ''
            html += ('<article>' + region_label + '<h3>' + link(url, label) + '</h3><p>'
                     + escape(description) + '</p></article>')
        return html + '</div></section>'

    reports = shared_section('library-reports', 'Read the reports', (
        ('Tucson & Pima County', 'Tucson Housing Funding and Outcomes',
         'reports/tucson-housing-funding-outcomes-2026.html', 'The first Tucson & Pima County report, with its dated findings and source references.'),
        ('Phoenix & Maricopa County', 'Phoenix Housing Funding and Outcomes',
         'phoenix/inaugural-report.html', 'The first Phoenix & Maricopa County report, with its dated findings and source references.'),
    ))
    reference = shared_section('library-reference', 'Understand the research', (
        ('', 'Research methods', 'research.html#standards', 'How HAP classifies evidence, compares financial records and handles corrections.'),
        ('', 'Corrections & History', 'research.html#corrections-history', 'What changed in published findings, why, and which sources support it.'),
        ('', 'Tucson glossary', 'glossary.html', 'Terms and identifiers used in Tucson & Pima County records.'),
        ('', 'Phoenix glossary', 'phoenix/glossary.html', 'Terms and identifiers used in Phoenix & Maricopa County records.'),
    ))
    content = ('<p class="edition">Arizona / Research Library</p><h1>Research Library</h1>'
               '<p class="deck">Pick a region to find its records, or browse the reports and research methods below.</p>'
               '<section aria-labelledby="library-by-region"><h2 id="library-by-region">Browse by region</h2>'
               '<div class="library-regions">')
    regions = {
        'tucson': (
            [('housing-projects.html', 'Find the Tucson project cards and outcomes.'),
             ('funding-explorer.html', 'Open the Tucson Funding Explorer.'),
             ('questions-records.html', 'Read the Tucson questions and records still needed.'),
             ('evidence.html', 'Open the Tucson Public Evidence Index.')],
            'search.html',
            [('Research Updates', 'research-updates.html'), ('Findings', 'findings.html'),
             ('Watchlist', 'watch-tucson.html'), ('Earlier Regional Overview', 'tucson/index.html')],
        ),
        'phoenix': (
            [('phoenix/projects.html', 'Find the Phoenix project cards and outcomes.'),
             ('phoenix/records.html#view-funding', 'Open the Funding view of Phoenix Records.'),
             ('phoenix/questions.html', 'Read the Phoenix questions and records still needed.'),
             ('phoenix/records.html', 'Open the Phoenix Records and evidence page.')],
            'phoenix/search.html',
            [('Capital Fund Guide', 'phoenix/capital-fund.html'), ('Comparisons', 'phoenix/comparisons.html'),
             ('Watchlist', 'watch-phoenix.html'), ('Earlier Regional Overview', 'phoenix/index.html')],
        ),
    }
    labels = ('Housing Projects', 'Funding Records', 'Questions & Records', 'Browse the Evidence')

    def list_links(entries, css=''):
        attr = f' class="{css}"' if css else ''
        return '<ul' + attr + '>' + ''.join('<li>' + link(url, label) + '</li>' for label, url in entries) + '</ul>'

    for region, (tools, search, extras) in regions.items():
        title = escape(REGIONS[region])
        tool_links = ''.join(f'<a href="{escape(url, quote=True)}"><span>{escape(label)}</span>'
                             f'<small>{escape(description)}</small></a>'
                             for label, (url, description) in zip(labels, tools, strict=True))
        inline = list_links([('Current Edition', f'{region}.html'),
                             ('Research Archive', f'archive-{region}.html'), ('Search Records', search)],
                            'library-region-links')
        center = ('<p class="library-research-center">' +
                  link('research-center.html', 'Tucson Research Center: selected findings') + '</p>'
                  if region == 'tucson' else '')
        extra_html = (f'<details class="library-extra"><summary>More {region.title()} research</summary>'
                      + list_links(extras) + '</details>')
        content += (f'<section class="library-region-card" id="{region}" aria-labelledby="{region}-library-title">'
                    f'<header class="section-head"><h3 id="{region}-library-title">{title}</h3></header>'
                    f'<div class="library-task-grid">{tool_links}</div>' + inline + center + extra_html + '</section>')
    content += '</div></section>' + reports + reference
    page = shell(None, 'Research Library', '<main id="main" class="wrap statewide" tabindex="-1">' + content + '</main>')
    return page.replace('</head>', styles + '</head>', 1)


def homepage():
    path = ROOT / 'index.html'
    content = path.read_text()
    content = content.replace('href="tucson/index.html"', 'href="tucson.html"').replace('href="tucson/"', 'href="tucson.html"')
    content = content.replace('href="phoenix/index.html"', 'href="phoenix.html"').replace('href="phoenix/"', 'href="phoenix.html"')
    if 'href="library.html"' not in content:
        content = content.replace('<summary>Learn &amp; resources</summary><div>', '<summary>Learn &amp; resources</summary><div><a href="library.html">Research Library</a>', 1)
        content = content.replace('<nav class="reader-tools" aria-label="Reader tools">', '<nav class="reader-tools" aria-label="Reader tools"><a href="library.html">Research Library</a>', 1)
    path.write_text(content)


def build(stories):
    for region in REGIONS:
        (ROOT / (region + '.html')).write_text(front(stories, region))
        (ROOT / ('watch-' + region + '.html')).write_text(watch(stories, region))
        (ROOT / ('archive-' + region + '.html')).write_text(archive(stories, region))
    (ROOT / 'library.html').write_text(library())
    homepage()


if __name__ == '__main__':
    build(load_stories(Path(sys.argv[1]) if len(sys.argv) > 1 else CATALOG_PATH))
    print('Built seven editorial views from canonical story references.')
