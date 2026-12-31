"""Shared Research Library guide. Preserve generated article markup and count the actual archive."""
from pathlib import Path
import hashlib
import re

ROOT = Path(__file__).resolve().parents[1]


def asset(name):
    return name + '?v=' + hashlib.sha256((ROOT / name).read_bytes()).hexdigest()[:12]


def decorate(text, *, archive=False):
    styles = '<link rel="stylesheet" href="' + asset('assets/guide.css') + '">'
    if archive:
        # The evidence transition verifies these historical bytes before updating the asset.
        styles += '<script src="assets/archive-navigation.js?v=94e99e71b655" defer></script>'
    return text.replace('</head>', styles + '</head>', 1)


def library(text):
    marker = '<section aria-labelledby="library-by-region">'
    assert text.count(marker) == 1
    return decorate(text.replace(marker, CHOICE + marker, 1))


def december(text):
    heading = '<h1>Funding decisions, service reports and policy records</h1>'
    assert text.count(heading) == 1
    start = re.search(r'<main\b[^>]*>', text).end()
    end = text.index('</main>', start)
    body = text[start:end].replace(heading, '<h2>Original evidence and scope</h2>', 1)
    count = len(re.findall(r'<article\b', body))
    archive = f'<details id="archive"><summary>Detailed archive and citations · {count} records</summary>'
    return decorate(text[:start] + GUIDE + archive + body + '</details>' + text[end:], archive=True)


CHOICE = '''<section class="hap-choice" aria-labelledby="dec-guide"><div><p class="hap-kicker">December evidence</p><h2 id="dec-guide">Follow a funding decision</h2><p>Compare the program, place and reporting period. Start with a filtered search or open the guide for original records.</p><a class="hap-action" href="december-evidence.html">Funding decisions, service reports and policy records</a></div><div><p class="hap-kicker">Search by program</p><a data-filter="efsp" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22EFSP%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">Emergency Food and Shelter Program (EFSP)</a><a data-filter="operating" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22%5C%22Operating%20Fund%5C%22%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">Public Housing Operating Fund</a><a href="december-evidence.html#archive">Detailed archive and citations</a></div></section>'''

GUIDE = '''<div class="hap-guide">
<p class="hap-kicker"><a href="library.html">Research Library</a> / December 2026</p>
<h1>Funding decisions, service reports and policy records</h1>
<p class="hap-intro">Start with a program or place. Search includes earlier years and shared sources. Each record gives its own dates and evidence.</p>
<div class="hap-columns">
<section><h2>Emergency food and shelter</h2><p>Compare county allocations for phases 41–43 of the Emergency Food and Shelter Program. An allocation alone cannot show who received a payment.</p>
<a data-filter="ep" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22EFSP%22%2C%22region%22%3A%22Tucson%20%26%20Pima%20County%22%2C%22type%22%3A%22Funding%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">Pima County allocations</a><a data-filter="em" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22EFSP%22%2C%22region%22%3A%22Phoenix%20%26%20Maricopa%20County%22%2C%22type%22%3A%22Funding%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">Maricopa County allocations</a><a data-filter="es" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22EFSP%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22Sources%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">EFSP source records</a><a data-filter="efsp" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22EFSP%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">All EFSP records</a></section>
<section><h2>Public housing operations</h2><p>Read HUD’s Operating Fund commitments by housing agency. Each cumulative figure already includes its monthly amount.</p>
<a data-filter="opd" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22Funding%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22Public%20Housing%20Operating%20Fund%20%E2%80%A2%20ALN%2014.850%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">December 2026 obligations</a><a data-filter="ops" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22%5C%22Operating%20Fund%5C%22%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22Sources%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">Operating Fund source records</a><a data-filter="operating" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22%5C%22Operating%20Fund%5C%22%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">All Operating Fund records</a></section>
</div>
<section class="hap-row"><h2>Services by region</h2><p>Find shelter services, spending and reported results. A shelter visit and a move into permanent housing measure different things.</p>
<div><a data-filter="sp" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22shelter%22%2C%22region%22%3A%22Tucson%20%26%20Pima%20County%22%2C%22type%22%3A%22%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">Tucson &amp; Pima shelter records</a><a data-filter="sm" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22shelter%22%2C%22region%22%3A%22Phoenix%20%26%20Maricopa%20County%22%2C%22type%22%3A%22%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">Phoenix &amp; Maricopa shelter records</a></div></section>
<section class="hap-row"><h2>Other programs</h2><div><a data-filter="vash" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22Funding%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22HUD-VASH%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">Veteran housing (HUD-VASH)</a><a data-filter="fss" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22Funding%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22Family%20Self-Sufficiency%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">Family Self-Sufficiency</a><a data-filter="ross" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22Funding%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22ROSS%20service%20coordinators%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">ROSS service coordinators</a><a data-filter="soar" href="search.html#hap-search=%7B%22version%22%3A1%2C%22surface%22%3A%22unified-search%22%2C%22state%22%3A%7B%22q%22%3A%22%22%2C%22region%22%3A%22%22%2C%22type%22%3A%22Funding%22%2C%22year%22%3A%22%22%2C%22program%22%3A%22ROSS%20for%20Education%20%E2%80%A2%20Project%20SOAR%22%2C%22stage%22%3A%22%22%2C%22facet%22%3A%22%22%2C%22subject%22%3A%22%22%2C%22page%22%3A1%2C%22size%22%3A6%7D%7D">Project SOAR</a></div></section>
<p><a href="search.html">Search all records</a> · <a href="point-in-time.html">Point-in-Time counts</a> · <a href="research.html#standards">How we evaluate evidence</a></p>
<p class="hap-tip">For a saved record link, go straight to its citation. To browse offline or print the full evidence, expand the archive below.</p>
</div>'''
