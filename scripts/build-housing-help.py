#!/usr/bin/env python3
"""Render reviewed resource additions without changing provider eligibility or availability."""
from html import escape
from pathlib import Path
import json
import re
from reader_help_content import load, render_help, mountain_view

ROOT = Path(__file__).resolve().parents[1]
resources = json.loads((ROOT / 'data/housing-help-resources.json').read_text())
inline_content = load(ROOT)
for scope, filename in [('tucson', 'housing-help.html'), ('phoenix', 'phoenix/housing-help.html')]:
    cards = []
    for resource in resources:
        if scope not in resource['scopes']:
            continue
        links = ' · '.join(f'<a href="{escape(link["url"], quote=True)}">{escape(link["title"])}</a>' for link in resource['links'])
        paragraphs = ''.join(f'<p>{escape(text)}</p>' for text in resource['description'])
        cards.append(f'<article class="resource" id="{escape(resource["id"])}"><p class="tag">{escape(resource["service_type"])}</p><h3>{escape(resource["name"])}</h3>{paragraphs}<p>{escape(resource["limitation"])}</p><p>{links}</p><p class="small">{escape(resource["check_label"])}</p></article>')
    if scope == 'tucson':
        cards.append((ROOT / '_data/tucson_weatherization_and_vail_resources.html').read_text().rstrip())
    section = '<section id="reviewed-resource-additions"><h2>More resource contacts</h2>' + ''.join(cards) + '</section>'
    path = ROOT / filename
    text = path.read_text()
    pattern = r'<section id="reviewed-resource-additions">.*?</section>'
    if re.search(pattern, text, re.S):
        text = re.sub(pattern, lambda match: section, text, flags=re.S)
    else:
        text = text.replace('</main>', section + '</main>')
    path.write_text(render_help(text, scope, inline_content))
# The same referral appears in the Habitat profile, including its print view.
# It is separate from the Casitas application and has no funding or question key.
search = ROOT / 'search.html'
text = search.read_text()
start = '<template id="mountain-view-referral">'
fragment = start + mountain_view(inline_content) + '</template>'
# Place the template before the synchronous directory and Search scripts.
marker = '<!-- UNIFIED SEARCH START -->'
assert text.count(marker) == 1 and text.count(start) <= 1
text = re.sub(re.escape(start) + '.*?</template>', '', text, count=1, flags=re.S)
search.write_text(text.replace(marker, fragment + marker))
print('Rendered individually qualified housing-help resource additions for both regions.')
