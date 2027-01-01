"""Render the four reviewed regional features without indexing duplicate Search identities."""
from html import escape
from pathlib import Path
import json
import re
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
FEATURES = json.loads((ROOT / 'data/feature-articles.json').read_text())['features']


def citations(markdown):
    seen = set()
    result = []
    for title, url in re.findall(r'\[([^\]]+)\]\((https://[^)]+)\)', markdown):
        if url not in seen:
            seen.add(url)
            result.append({'title': title, 'url': url})
    return result


def inline(markdown):
    """Small fixed grammar for reviewed prose: links, emphasis and literal text."""
    tokens = []
    def stash(mark):
        title, url = mark.group(1), mark.group(2)
        assert urlsplit(url).scheme == 'https' and urlsplit(url).netloc, url
        tokens.append('<a href="' + escape(url, quote=True) + '">' + escape(title) + '</a>')
        return f'\x01{len(tokens)-1}\x02'
    text = re.sub(r'\[([^\]]+)\]\((https://[^)]+)\)', stash, markdown)
    text = escape(text)
    text = re.sub(r'\*\*(.*?)\*\*', r'<strong>\1</strong>', text)
    text = re.sub(r'(?<!\*)\*([^*]+)\*(?!\*)', r'<em>\1</em>', text)
    return re.sub(r'\x01(\d+)\x02', lambda m: tokens[int(m.group(1))], text)


def render(markdown):
    lines = markdown.strip().splitlines()
    assert lines and lines[0].startswith('# ')
    lines = lines[1:]
    if lines and not lines[0].strip():
        lines.pop(0)
    # The reviewed Pima copy has a dated, italic byline. The reader template
    # retains its research date separately from any later deployment date.
    if lines and lines[0].startswith('*December 28, 2026 |'):
        lines.pop(0)
    blocks = []
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        if not line:
            i += 1
            continue
        if line.startswith('### ') or line.startswith('## '):
            level = 3 if line.startswith('### ') else 2
            blocks.append(f'<h{level}>' + inline(line[level+1:]) + f'</h{level}>')
            i += 1
            continue
        if line.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].strip().startswith('|'):
                rows.append([s.strip() for s in lines[i].strip().strip('|').split('|')])
                i += 1
            assert len(rows) >= 3 and all(len(row) == len(rows[0]) for row in rows)
            assert all(re.fullmatch(r':?-{3,}:?', c) for c in rows[1])
            head = '<thead><tr>' + ''.join('<th scope="col">'+inline(c)+'</th>' for c in rows[0]) + '</tr></thead>'
            body = '<tbody>' + ''.join('<tr>'+''.join('<td>'+inline(c)+'</td>' for c in row)+'</tr>' for row in rows[2:]) + '</tbody>'
            blocks.append('<div class="feature-table-scroll" tabindex="0" role="region" aria-label="Project figures"><table>'+head+body+'</table></div>')
            continue
        if line.startswith('- '):
            items = []
            while i < len(lines) and (lines[i].strip().startswith('- ') or not lines[i].strip()):
                if lines[i].strip().startswith('- '):
                    items.append('<li>'+inline(lines[i].strip()[2:])+'</li>')
                i += 1
            blocks.append('<ul>'+''.join(items)+'</ul>')
            continue
        para = [line]
        i += 1
        while i < len(lines) and lines[i].strip() and not lines[i].startswith(('## ','### ','|','- ')):
            para.append(lines[i].strip())
            i += 1
        blocks.append('<p>'+inline(' '.join(para))+'</p>')
    return ''.join(blocks)


def render_articles(shell):
    for key, item in FEATURES.items():
        source = (ROOT / item['markdown']).read_text()
        assert source.startswith('# ' + item['title'] + '\n'), key
        article = render(source)
        region = item['region']
        body = (f'<main id="main" class="wrap reading feature-article" tabindex="-1">'
                f'<p class="breadcrumbs"><a href="{region}.html">{escape("Tucson & Pima County" if region == "tucson" else "Phoenix & Maricopa County")}</a></p>'
                f'<p class="kicker">{escape(item["label"])}</p><h1>{escape(item["title"])}</h1>'
                '<p class="edition-date">Research reviewed December 28, 2026. Source periods and historical snapshots are identified below.</p>'
                f'<article id="feature-{key}">{article}</article>'
                f'<p class="feature-return"><a href="{region}.html">Return to regional edition</a></p></main>')
        page = shell(region, item['title'], body, page=item['path'])
        page = page.replace('</head>', '<link rel="stylesheet" href="assets/feature-articles.css"></head>', 1)
        (ROOT / item['path']).write_text(page)


def homepage():
    path = ROOT / 'index.html'
    source = path.read_text()
    # This builder is deliberately idempotent when the regional generator runs twice.
    source = re.sub(r'<section class="wrap home-coc-feature home-local-feature"[^>]*>.*?</section>', '', source, flags=re.S)
    federal = '<section class="wrap home-coc-feature" aria-labelledby="featured-coc-court-tracker-title">'
    assert source.count(federal) == 1
    def card(key, ident, tag):
        item = FEATURES[key]
        return (f'<section class="wrap home-coc-feature home-local-feature" id="{ident}" aria-labelledby="{ident}-title">'
                f'<p class="tag">{escape(tag)}</p><h2 id="{ident}-title">{escape(item.get("shortTitle", item["title"]))}</h2>'
                f'<p>{escape(item["teaser"])}</p><p><a href="{item["path"]}"><strong>Read the full story</strong></a></p></section>')
    source = source.replace(federal, card('pima-safr','featured-pima-safr','Tucson & Pima County') + federal, 1)
    end = source.index('</section>', source.index(federal)) + len('</section>')
    source = source[:end] + card('pima-portfolio','featured-pima-portfolio','Tucson & Pima County') + source[end:]
    path.write_text(source)

    regional_issue()


def regional_issue():
    """Place dated features inside the existing editorial pages without duplicate Search records."""
    issue = json.loads((ROOT / '_data/regional-stories-dec31.json').read_text())
    stylesheet = '<link rel="stylesheet" href="assets/regional-stories-dec31.css">'
    for region in ('index', 'tucson', 'phoenix'):
        page = ROOT / (region + '.html')
        text = page.read_text()
        if stylesheet not in text:
            text = text.replace('</head>', stylesheet + '</head>', 1)
        cards = issue['cards'][region]
        if region == 'index':
            # This issue is the second row of the statewide introduction.
            anchor = '<section class="wrap home-coc-feature home-local-feature" id="featured-pima-safr"'
            boundary = '</section>' + anchor
            if cards not in text:
                assert text.count(boundary) == 1
                text = text.replace(boundary, cards + boundary)
        else:
            anchor = '<section aria-labelledby="latest">'
            assert text.count(anchor) == 1 and text.count('</main>') == 1
            if cards not in text:
                text = text.replace(anchor, cards + anchor)
            text = text.replace('<span id="latest">Lead Story</span>', '<span id="latest">Earlier reporting</span>')
            report = issue['reports'][region]
            if report not in text:
                text = text.replace('</main>', report + '</main>')
        assert text.count('id="stories-20261231"') == 1
        page.write_text(text)


def sitemap():
    path = ROOT / 'sitemap.xml'
    source = path.read_text()
    for item in FEATURES.values():
        url = 'https://housingaccountabilityproject.org/' + item['path']
        source = source.replace(f'  <url>\n    <loc>{url}</loc>\n  </url>\n', '')
    marker = '</urlset>'
    assert source.count(marker) == 1
    rows = ''.join('  <url>\n    <loc>https://housingaccountabilityproject.org/' + item['path'] + '</loc>\n  </url>\n' for item in FEATURES.values())
    path.write_text(source.replace(marker, rows+marker))
