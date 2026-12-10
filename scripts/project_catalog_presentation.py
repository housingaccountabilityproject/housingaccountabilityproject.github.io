"""Shared project catalog presentation, layered over the existing evidence."""
from html import escape
from urllib.parse import urlsplit
from lxml import html, etree
import re
import unicodedata

TITLE = 'Housing Projects &amp; Outcomes'
INTRO = ('Find a project and see what the public record says about its plans, '
         'progress, or completion. Open a full record for dates, funding, and sources.')
PATHS = {'housing-projects.html': ('catalog', 'Tucson &amp; Pima County'),
         'phoenix/projects.html': ('connection', 'Phoenix &amp; Maricopa County')}
# These rows have separately reviewed reader-visibility requirements.
KEEP_FUNDING_VISIBLE = {
    'project-bell', 'project-pueblo', 'project-la-esperanza-terrace',
    'project-girasol', 'project-la-victoria-commons', 'project-phoenix-manor',
}
RECORD_LINKS = {'project-bell': 'records.html#BELL-01',
                'project-la-victoria-commons': 'records.html#PHX-WEB-029'}
FEATURE_COPY = {
    'lariat-village': (
        'Completion reported in 2026', 'Pima County project list',
        'Pima County lists the 120-apartment project as completed in 2026.',
        'The county listing does not confirm move-ins or current openings.'),
    'sugar-hill-on-stone': (
        'Opening reported · Dec. 4, 2026', 'City of Tucson opening announcement',
        'The City of Tucson marked the opening of 66 income-restricted apartments.',
        'The opening announcement does not establish current vacancies or move-ins.'),
    'project-bell': (
        'Completion reported · draft FY2025–26', 'Draft Phoenix annual performance report',
        'Phoenix’s draft annual report lists 53 apartments as completed.',
        'Draft reporting does not establish current occupancy or vacancies.'),
    'project-la-victoria-commons': (
        'Opening reported · March 2, 2026', 'City of Tempe opening announcement',
        'Tempe reported that the affordable rental apartments opened and were leasing.',
        'The announcement does not establish current vacancies. The full record explains differing counts.'),
}


def order_key(name):
    normalized = unicodedata.normalize('NFKD', name.casefold())
    normalized = ''.join(c for c in normalized if not unicodedata.combining(c))
    return tuple((0, int(term)) if term.isdecimal() else (1, term)
                 for term in re.split(r'(\d+)', normalized))


def node(tag, text=None, **attrs):
    result = etree.Element(tag, attrib=attrs)
    result.text = text
    return result


def article_view(article):
    key = article.get('id')
    heading = article.xpath('./h2|./h3')[0]
    title = heading.text_content().strip()
    facts = article.xpath('./dl[contains(@class,"city-project-facts")]')
    values = {r[0].text_content(): r[1].text_content() for r in facts[0]} if facts else {}
    warning = article.xpath('./p[contains(@class,"city-project-caution")]')
    limit = warning[0].text_content() if warning else ''
    place = values.get('Place', 'Phoenix & Maricopa County')
    status = values.get('Stage & date', 'See the record for the documented stage.')
    latest = values.get('Homes')
    source = None
    if key in FEATURE_COPY:
        status, source, latest, limit = FEATURE_COPY[key]
    panel = node('div', **{'class': 'project-record-summary'})
    panel.append(node('p', place, **{'class': 'project-record-place'}))
    panel.append(node('p', 'What the record says', **{'class': 'project-record-label'}))
    panel.append(node('p', status, **{'class': 'project-record-status'}))
    if source:
        panel.append(node('p', source, **{'class': 'project-record-source'}))
    if latest:
        panel.append(node('p', latest, **{'class': 'project-record-homes'}))
    if limit:
        panel.append(node('p', limit, **{'class': 'project-record-limit'}))

    details = article.xpath('./details[contains(@class,"city-project-details")]')
    if details:
        details = details[0]
        assert details[0].tag == 'summary'
        details[0].text = 'Project details'
        for old in [*facts, *warning][::-1]:
            if key not in KEEP_FUNDING_VISIBLE or old in warning:
                details.insert(1, old)
    else:
        details = node('details', **{'class':'city-project-details'})
        details.append(node('summary', 'Project details'))
        # Retain the independently reviewed, visible funding observations and
        # links. Collect the existing technical disclosures without removing them.
        for old in article.xpath('./details'):
            details.append(old)
        article.append(details)
    links = article.xpath('./a[contains(concat(" ",normalize-space(@class)," ")," record-reading ")]')
    assert len(links) == 1, key
    default_link = links[0]
    direct_destination = RECORD_LINKS.get(key, default_link.get('href'))
    if direct_destination != default_link.get('href'):
        assert direct_destination in article.xpath('.//a/@href'), (key, direct_destination)
        # Keep the original published context link in the detailed view.
        details.append(default_link)
        cta = node('a', 'Read the record', href=direct_destination)
    else:
        cta = default_link
        if not urlsplit(direct_destination).netloc and direct_destination != 'questions.html':
            cta.text = 'Read the record'
            for child in list(cta):
                cta.remove(child)
    cta.set('class', 'record-reading city-text-link project-record-cta')
    cta.set('aria-label', cta.text_content() if hasattr(cta, 'text_content') and urlsplit(direct_destination).netloc
            else 'Read the record for ' + title)
    article.insert(article.index(heading)+1, panel)
    article.insert(article.index(details), cta)
    return title, html.tostring(article, encoding='unicode', with_tail=False)


def apply(output, path):
    if path not in PATHS or 'class="project-record-summary"' in output:
        return output
    prefix, locality = PATHS[path]
    marker = 'data-' + prefix + '-entry'
    pattern = re.compile(r'<article\b(?=[^>]*\b' + marker + r'\b)[^>]*>.*?</article>', re.S)
    matches = tuple(pattern.finditer(output))
    assert matches and all(not output[a.end():b.start()].strip() for a,b in zip(matches,matches[1:])), path
    cards = [article_view(html.fromstring(match.group())) for match in matches]
    cards.sort(key=lambda pair: order_key(pair[0]))
    output = output[:matches[0].start()] + '\n'.join(markup for _, markup in cards) + output[matches[-1].end():]
    css_path = ('../' if prefix == 'connection' else '') + 'assets/project-catalog.css'
    link = f'<link rel="stylesheet" href="{css_path}">'
    style = re.search(r'<link rel="stylesheet" href="[^"]*assets/city-layout.css[^"]*">', output)
    if style:
        output = output[:style.start()] + link + output[style.start():]
    else:
        output = output.replace('</head>', link + '</head>', 1)
    if prefix == 'connection':
        output = output.replace('Projects &amp; phases', TITLE, 2)
        output = output.replace('Phoenix / Connected evidence</span>', locality + '</span>', 1)
        output = output.replace('Follow a development across phases, funding records and reported results. Each observation keeps its own date and evidence status.</p>', INTRO + '</p>', 1)
        output = output.replace('<label for="connection-filter">Show</label>', '<label for="connection-filter">Project type</label>', 1)
        output = output.replace('<label for="connection-query">Search Phoenix projects</label>', '<label for="connection-query">Find a project</label>', 1)
        output = output.replace('<section class="wrap connection-workspace" aria-label="Browse connected evidence">', '<section class="wrap connection-workspace" aria-labelledby="browse-projects"><h2 id="browse-projects">Browse projects</h2>', 1)
    else:
        output = output.replace('Housing Accountability Research Center · Public research</p><h1>'+TITLE+'</h1>', locality + '</p><h1>'+TITLE+'</h1>', 1)
        output = output.replace('Trace distinct housing-development and preservation milestones while separating announcements, construction, renovations, completion, occupancy and verified availability.</p>', INTRO + '</p>', 1)
        output = output.replace('id="catalog-title">Documented Project Milestones</h2>', 'id="catalog-title">Browse projects</h2>', 1)
        output = re.sub(r'(<label for="catalog-(search|filter)">)[^<]*(</label>)', lambda m: m[1]+('Find a project' if m[2]=='search' else 'Project type')+m[3], output, count=2)
    return output
