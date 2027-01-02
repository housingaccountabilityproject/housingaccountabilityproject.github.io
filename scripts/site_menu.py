"""Render the common public navigation and footer; keep page content untouched."""
from html import escape
from pathlib import Path
from urllib.parse import urlsplit
import hashlib
import posixpath
from lxml import html
import re

ROOT = Path(__file__).resolve().parents[1]


def relative(page, target):
    url = urlsplit(target)
    return posixpath.relpath(url.path, posixpath.dirname(page) or '.') + ('#' + url.fragment if url.fragment else '')


def link(page, label, target):
    current = ' aria-current="page"' if page == target else ''
    return f'<a href="{escape(relative(page, target), quote=True)}"{current}>{escape(label)}</a>'


def dropdown(page, label, choices):
    return f'<details class="hap-dropdown"><summary>{escape(label)}</summary><div>' + ''.join(
        link(page, name, target) for name, target in choices) + '</div></details>'


def year_end_link(page):
    return link(page,'HAP 2026 Year-End Report','reports/2026-year-end.html')


def header(page, *, historical=False):
    regions = dropdown(page, 'Regions', [('Tucson & Pima County','tucson.html'),('Phoenix & Maricopa County','phoenix.html')])
    help_menu = dropdown(page, 'Housing Help', [('Tucson & Pima County housing help','housing-help.html'),('Phoenix & Maricopa County housing help','phoenix/housing-help.html')])
    library = 'library.html#' + page.split('.')[0] if page in {'tucson.html','phoenix.html'} else 'library.html'
    research = (
        link(page, 'Research Library', library) +
        '<details class="hap-dropdown report-nav"><summary>Research Reports</summary><div>'
        '<span>Across both regions</span>' +
        ('' if historical else year_end_link(page)) +
        link(page, 'Point-in-Time homelessness reports', 'point-in-time.html') +
        '<span>Regional reports</span>' +
        link(page, 'Tucson Housing Funding and Outcomes', 'reports/tucson-housing-funding-outcomes-2026.html') +
        link(page, 'Phoenix Housing Funding and Outcomes', 'phoenix/inaugural-report.html') +
        '<span>Updates and reference</span>' +
        link(page, 'Research Updates', 'research-updates.html') +
        link(page, 'Arizona Housing Research Snapshot (Nov. 14, 2026)', 'updates/2026-11-14-arizona-housing-research.html') +
        link(page, 'December funding and service reports', 'december-evidence.html') +
        link(page, 'Federal homelessness funding court tracker', 'hud-coc-funding-court-tracker.html') +
        link(page, 'How we evaluate evidence', 'research.html#standards') +
        '</div></details>')
    return (f'<header class="hap-menu-head"><div class="hap-menu-shell"><a class="hap-brand brand-home" href="{relative(page, "index.html")}" '
            f'aria-label="Housing Accountability Project home"><img src="{relative(page, "assets/brand/logo-mark.svg")}" alt="" width="46" height="46">'
            '<span>Housing Accountability<br>Project</span></a><button type="button" class="hap-menu-toggle" aria-expanded="false" aria-controls="hap-primary">Menu</button>'
            '<nav id="hap-primary" class="hap-primary" aria-label="Main menu">' +
            regions + research + link(page,'Search Records','search.html') + help_menu + '</nav></div></header>')


def footer(page, editorial=False):
    utility = '<div class="hap-utility">' + ' '.join(link(page,name,target) for name,target in
        [('About','about.html'),('Contact','contact.html'),('Privacy','privacy.html'),('Updates feed','feed.xml')]) + '</div>'
    if page == 'index.html':
        utility = utility.replace(link(page, 'Contact', 'contact.html'),
            link(page, 'How we check claims', 'research.html#standards') + ' ' + link(page, 'Contact HAP', 'contact.html'))
    note = '<p>Independent public research. Read each finding with its date and source.</p>'
    if editorial:
        return ('<footer class="footer wrap">' + utility + note +
                '<p>Regional editions organize already-published reporting. Dates and unresolved findings remain attached to the original records.</p></footer>')
    return ('<footer class="city-footer">' + utility + '<div class="city-wrap"><p class="city-footer-title">Housing Accountability Project</p>'
            + note + '</div><p>Public Research Website</p></footer>')


def share_fields(output):
    """Supply missing card fields at build time, preserving page-specific overrides."""
    head = html.fromstring(output.partition('</head>')[0])
    canonical = head.xpath('//link[@rel="canonical"]/@href')
    if not canonical:
        return ''
    values = {m.get('property') or m.get('name'): m.get('content')
              for m in head.xpath('//meta[@content]')}
    image = urlsplit(canonical[0])._replace(path='/assets/brand/social-preview.png',
                                          query='', fragment='').geturl()
    fields = {
        'og:type': 'website',
        'og:url': canonical[0],
        'og:title': head.findtext('.//title'),
        'og:description': values.get('description'),
        'og:image': image,
        'twitter:card': 'summary_large_image',
    }
    for field in ('title', 'description', 'image'):
        key = 'og:' + field
        fields['twitter:' + field] = values.get(key, fields[key])
    tags = []
    for key, value in fields.items():
        if value and key not in values:
            attr = 'property' if key.startswith('og:') else 'name'
            tags.append(f'<meta {attr}="{key}" content="{escape(value)}">')
    return ''.join(tag + '\n' for tag in tags)


def assets(output, page):
    output = re.sub(r'<link rel="stylesheet" href="[^"]*assets/site-menu\.css(?:\?[^"]*)?">|<script src="[^"]*assets/site-menu\.js(?:\?[^"]*)?" defer></script>', '', output)
    output = output.replace('</head>', share_fields(output) + '</head>', 1)
    refs = {}
    for ext in ('css', 'js'):
        target = 'assets/site-menu.' + ext
        refs[ext] = relative(page, target) + '?v=' + hashlib.sha256((ROOT / target).read_bytes()).hexdigest()[:12]
    return output.replace('</head>', f'<link rel="stylesheet" href="{refs["css"]}"><script src="{refs["js"]}" defer></script></head>', 1)


def apply(output, page):
    # Existing redirects and the script-free 404 recovery screen are not content pages.
    if page == '404.html' or re.search(r'<meta[^>]+http-equiv="refresh"', output, re.I):
        return output
    editorial = 'data-editorial-navigation="true"' in output
    output, count = re.subn(r'<header\b[^>]*>.*?</header>',
                            lambda _: header(page), output, count=1, flags=re.S)
    if count != 1:
        raise ValueError('Missing public shell: ' + page)
    output, count = re.subn(r'<footer\b[^>]*>.*?</footer>', lambda _: footer(page, editorial), output, count=1, flags=re.S)
    if count != 1:
        raise ValueError('Missing public footer: ' + page)
    return assets(output, page)


if __name__ == '__main__':
    pages = [*ROOT.glob('*.html'), *(ROOT/'tucson').glob('*.html'), *(ROOT/'phoenix').rglob('*.html'),
             *(ROOT/'reports').glob('*.html'), *(ROOT/'updates').glob('*.html')]
    for p in pages:
        if p.name.startswith('google') or p.name == 'research-center.html':
            continue
        original = p.read_text()
        new = apply(original, p.relative_to(ROOT).as_posix())
        if original != new:
            p.write_text(new)


def motto_versions(data, *, historical=False):
    """Replay only the two cache tokens across the pinned pre-motto pages."""
    for ext, old in [('css', 'cd6e6e02b4eb'), ('js', '5c8d2937a718')]:
        path = 'assets/site-menu.' + ext
        current = hashlib.sha256((ROOT / path).read_bytes()).hexdigest()[:12]
        before, after = ((path + '?v=' + v + '"').encode() for v in (old, current))
        if historical:
            before, after = after, before
        assert data.count(before) == 1 and after not in data, ('Unexpected shared asset reference', path)
        data = data.replace(before, after)
    return data
