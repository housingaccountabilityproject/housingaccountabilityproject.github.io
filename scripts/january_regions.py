"""Compose the regional editions without duplicating stories, excerpts or records."""
from html import escape
import json
from pathlib import Path
import re


SECTIONS = (
    '<nav id="edition-links" aria-label="On this page">'
    '<a href="#stories-20261231">Latest stories</a>'
    '<a href="#regional-records">Reports &amp; records</a>'
    '<a href="#open-questions">Open questions</a>'
    '<a href="#latest">Earlier reporting</a></nav>'
)
READ_ALL = '<div class="edition-full"><a href="#full-edition">Read all three stories and source excerpts</a></div>'
BACK = '<p class="edition-top"><a href="#main">Back to the top ↑</a></p>'
NOTICE = '<span class="meta">Original link returned 404 on Jan. 1. Earlier citation retained for identification.</span>'


def _load(root, name='january-regions'):
    return json.loads((root / '_data' / (name + '.json')).read_text())


def _position(text, marker):
    if text.count(marker) != 1:
        raise ValueError(f'Expected one occurrence of {marker!r}')
    return text.index(marker)


def _style(page, name):
    tag = f'<link rel="stylesheet" href="assets/{name}.css">'
    return page if tag in page else page.replace('</head>', tag + '</head>', 1)


def _append_note(text, marker, note):
    """Refresh a dated follow-up only, retaining the original dated material."""
    pos = _position(text, marker)
    start = text.rindex('<article', 0, pos)
    end = text.index('</article>', pos)
    article = re.sub(r'<div class="edition-note">.*?</div>', '', text[start:end], flags=re.S)
    return text[:start] + article + note + text[end:]


def december(page, root):
    data = _load(root)
    for ident, note in data['december'].items():
        page = _append_note(page, f' id="{ident}"', note)
    explanation = '<p>The archive retains its original dates. New follow-up notes are shown separately.</p>'
    if explanation not in page:
        pos = _position(page, '<h2>Browse the December collection</h2>')
        page = page[:pos] + explanation + page[pos:]
    elstone = data['elstone']
    source = f'<a href="{elstone["original"]}">'
    if source in page:
        start = _position(page, source)
        end = page.index('</a>', start) + 4
        page = (page[:start] + f'<a href="{elstone["url"]}">' + page[start + len(source):end]
                + ' <span class="meta">The earlier City notice link returned 404 on January 1, 2027. '
                + 'The City’s December 16, 2025 notice is linked above.</span>'
                + page[end:])
    _position(page, f'href="{elstone["url"]}"')
    return report_print(recover(page, data['milagro'], 2, NOTICE,
                                'Archived City article · August 15, 2025. Original URL returned 404 on January 1.'))


def recover(page, source, count, old_label='', label=''):
    """Keep the original address in each archived link. Accept fresh and already rendered pages."""
    before = f'href="{source["original"]}"'
    after = f'href="{source["url"]}"'
    if page.count(before):
        assert page.count(before) == count and after not in page
        page = page.replace(before, after)
        if label:
            if old_label:
                page = page.replace(' ' + old_label, '')
            pattern = r'<a [^>]*' + re.escape(after) + r'[^>]*>[^<]+</a>'
            page = re.sub(pattern, lambda m: m[0] + ' <span class="meta">' + label + '</span>', page)
    if page.count(after) != count or (label and page.count(label) != count):
        raise ValueError('Unexpected original source count for ' + source['original'])
    return page


def restore_sources(root):
    data = _load(root)
    for name in ('findings.html', 'housing-projects.html', 'evidence.html'):
        path = root / name
        page = path.read_text()
        if name != 'evidence.html':
            page = recover(page, data['milagro'], 1, label='Archived City article · August 15, 2025.')
        if name != 'housing-projects.html':
            page = recover(page, data['amazonFlats'], 1)
        path.write_text(page)
    path = root / 'hud-coc-funding-court-tracker.html'
    previous = ('<span class="small">Original link returned 404 on Jan. 1. '
                '<a href="https://www.hud.gov/hud-partners/coc-program-competition">'
                'HUD competition index (not the cited version)</a></span>')
    path.write_text(recover(path.read_text(), data['hudNotice'], 2, previous,
                            'Archived HUD copy · HUD dates the amendment July 24, 2026. The PDF metadata shows a July 27 save. See §§ V.D.2–3, pp. 91–93.'))


def report_print(page):
    # Restore native disclosures after printing and keep paper links portable.
    page = _style(page, 'edition-notes')
    for name in ('general-page-print-links', 'editorial'):
        script = f'<script defer src="assets/{name}.js"></script>'
        if f'src="assets/{name}.js"' not in page:
            page = page.replace('</head>', script + '</head>', 1)
    return page


def _watch(region, item, questions):
    destination = 'questions-records.html' if region == 'tucson' else 'phoenix/questions.html'
    label = '27 Tucson–Pima' if region == 'tucson' else '13 Phoenix–Maricopa'
    cards = []
    for key, ident in item['questions'].items():
        question = questions[ident]
        answer, *more = question['paragraphs']
        links = list(question['links'])
        if region == 'phoenix':
            old = question['path'].replace('questions.html#need-', 'records.html#')
            links.append(('Phoenix evidence record', old))
        context = ''.join(f'<p>{escape(p)}</p>' for p in more) + ''.join(question['context'])
        sources = ' · '.join(f'<a href="{escape(url.lstrip("/"))}">{escape(title)}</a>'
                             for title, url in links)
        cards.append(
            f'<article data-story="{escape(key)}"><p class="meta">{question["id"]} · {region.title()}</p>'
            f'<h3><a href="{escape(question["path"])}">{escape(question["title"])} →</a></h3>'
            f'<p>{escape(answer)}</p>'
            '<details class="story-sources"><summary>Evidence and next question</summary>'
            f'<div>{context}<p><strong>Still needed:</strong> {escape(question["gap"])}</p>'
            f'<p>{sources}</p></div></details></article>'
        )
    return (
        '<section class="following landing-watch" id="open-questions">'
        '<header class="section-head"><h2>Things We’re Following</h2>'
        '<p>What the evidence shows and what remains open. '
        f'<a href="{destination}">All {label} questions →</a></p></header>'
        + ''.join(cards) + '</section>' + ''.join(item['notes'])
    )


def _edition(page, region, data, issue, questions):
    """Use the generated lead, archive, report links and dated issue as supplied."""
    main = _position(page, '<main id="main"')
    end = _position(page, '</main>')
    title_end = page.index('</h1>', main) + len('</h1>')
    nav = _position(page, '<nav class="paths" aria-label="Regional research">')
    nav_end = page.index('</nav></div></div>', nav) + len('</nav></div></div>')
    earlier = _position(page, '<section aria-labelledby="latest">')
    earlier_group = _position(page, '<details class="landing-earlier">')
    earlier_end = page.index('</details></section>', earlier_group) + len('</details></section>')
    archive = page[earlier:earlier_end]
    topics = _position(page, '<nav class="paths archive-topics"')
    reports = _position(page, '<!-- DEC22 REPORTS START -->')
    reports_end = _position(page, '<!-- DEC22 REPORTS END -->') + len('<!-- DEC22 REPORTS END -->')
    links = page[topics:page.index('</nav>', topics) + len('</nav>')]
    item = data[region]
    for href, note in item['followups'].items():
        archive = _append_note(archive, f'<h3><a href="{href}"', note)
    destination = 'questions-records.html' if region == 'tucson' else 'phoenix/questions.html'
    nav_block = page[nav:nav_end]
    field = 'catalog-search' if region == 'tucson' else 'connection-query'
    search = f'<a href="{destination}#{field}">Search this region’s questions →</a>'
    # Keep the region-wide Search shortcut as well as the question-specific filter.
    introduction = ('<div class="edition-note" id="all-regional-questions">'
                    '<a href="#open-questions">Things We’re Following →</a>'
                    f'<a href="{destination}">View all regional questions →</a></div>')
    wide, = re.findall(f'<a data-filter="{region}" [^>]+>Search this region</a>', page)
    if wide in nav_block:
        nav_block = nav_block.replace(wide, search if search not in nav_block else '')
    wide = wide.replace(' class="primary"', '')
    cards = issue['cards'][region].replace(f'href="{region}.html#', 'href="#')
    report = issue['reports'][region].replace('href="https://housingaccountabilityproject.org/', 'href="')
    if region == 'phoenix':
        mark = '<div class="source" id="P1-sources">'
        _position(report, mark)
        report = report.replace(mark, mark + data['mesa'])
        cite = 'March 5 · item 26-0198, slides 14–15, HAP record</a>'
        _position(report, cite)
        report = report.replace(cite, cite + ' · ' + data['mesaSlides'])
    bond = data['preservation'] if region == 'tucson' else ''
    output = (page[:title_end] + introduction + nav_block + SECTIONS + cards + READ_ALL
              + '<div id="full-edition">' + report + '</div>'
              + '<div id="regional-records">' + page[reports:reports_end] + bond
              + '<h3>Search by record type</h3><p>' + wide + '</p>' + links + '</div>'
              + _watch(region, item, questions) + archive + BACK + page[end:])
    if region == 'tucson':
        output = output.replace('class="wrap region-landing"', 'class="wrap region-landing tucson-edition"')
    output = _style(_style(output, 'edition-notes'), 'january-regions')
    # Keep the complete original edition when scripting or the compact stylesheet is unavailable.
    target = '<script defer src="assets/reader-targets.js"></script>'
    _position(output, target)
    output = output.replace(target, '<link rel="stylesheet" href="assets/regional-clean.css" media="not all"><script defer src="assets/regional-clean.js"></script>' + target)
    for ident in ['stories-20261231', 'full-edition', 'regional-records', 'open-questions', 'latest', 'keep-reading']:
        _position(output, f' id="{ident}"')
    return output


def apply(root):
    root = Path(root)
    restore_sources(root)
    data = _load(root)
    stories = _load(root, 'regional-stories-dec31')
    questions = _load(root, 'january-questions')
    for region in ('tucson', 'phoenix'):
        path = root / (region + '.html')
        path.write_text(_edition(path.read_text(), region, data, stories, questions))
    path = root / 'december-evidence.html'
    path.write_text(december(path.read_text(), root))
    path = root / 'sitemap.xml'
    sitemap = path.read_text()
    for name in ('point-in-time.html', 'december-evidence.html'):
        url = f'https://housingaccountabilityproject.org/{name}'
        if url not in sitemap:
            pos = _position(sitemap, '  <url>\n    <loc>https://housingaccountabilityproject.org/tucson.html')
            sitemap = sitemap[:pos] + f'  <url>\n    <loc>{url}</loc>\n  </url>\n' + sitemap[pos:]
        _position(sitemap, url)
    path.write_text(sitemap)
