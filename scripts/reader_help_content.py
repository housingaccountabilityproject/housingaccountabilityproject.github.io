"""Render the reviewed inline reader-help copy without adding indexed cards."""
from html import escape
from html.parser import HTMLParser
import json
from pathlib import Path


class _ElementSpan(HTMLParser):
    def __init__(self, text, attribute, value):
        super().__init__(convert_charrefs=False)
        self.text = text
        self.attribute, self.value = attribute, value
        self.offsets = [0]
        for line in text.splitlines(keepends=True):
            self.offsets.append(self.offsets[-1] + len(line))
        self.stack, self.matches = [], []
        self.feed(text)

    def position(self):
        line, column = self.getpos()
        return self.offsets[line - 1] + column

    def handle_starttag(self, tag, attrs):
        if tag in {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
                   'link', 'meta', 'param', 'source', 'track', 'wbr'}:
            return
        self.stack.append((tag, self.position(), dict(attrs).get(self.attribute) == self.value))

    def handle_startendtag(self, tag, attrs):
        pass

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                _, start, match = self.stack[i]
                if match:
                    self.matches.append((start, self.text.index('>', self.position()) + 1))
                del self.stack[i:]
                return


def span(text, attribute, value):
    matches = _ElementSpan(text, attribute, value).matches
    if len(matches) != 1:
        raise ValueError(f'Expected one {attribute}={value!r}; found {len(matches)}')
    return matches[0]


def load(root):
    return json.loads((Path(root) / 'data/housing-help-inline.json').read_text())


def _remove(text, element_id):
    matches = _ElementSpan(text, 'id', element_id).matches
    if not matches:
        return text
    if len(matches) != 1:
        raise ValueError(f'Duplicate reviewed help anchor: {element_id}')
    start, end = matches[0]
    return text[:start] + text[end:]


def _append_card(text, title, fragment):
    marker = '<h2>' + title + '</h2>'
    if text.count(marker) != 1:
        raise ValueError(f'Ambiguous help card: {title}')
    end = text.index('</article>', text.index(marker))
    return text[:end] + fragment + text[end:]


def mountain_view(content):
    item = content['mountain_view']
    links = ' · '.join(f'<a href="{escape(url)}">{escape(name)}</a>' for name, url in item['links'])
    return ('<div id="mountain-view-homeownership">'
            f'<h3>{escape(item["title"])}</h3><p>{escape(item["description"])}</p>'
            f'<p>{escape(item["timing"])}</p><p>{links}</p></div>')


def render_help(text, scope, content):
    fragments = content['fragments']
    for element_id in content['help_anchors']:
        text = _remove(text, element_id)
    start = text.index('<nav class="help-task-jumps')
    end = text.index('</nav>', start) + len('</nav>')
    notice = ('<section class="reference-notice ' + ('wrap' if scope == 'phoenix' else 'city-wrap')
              + '" id="dated-help-updates"><h2>Dated help updates</h2>'
              + fragments['realpage'] + (fragments['211-tucson'] + fragments.get('january-id-event', '') + mountain_view(content)
                                        if scope == 'tucson' else '')
              + content['shared_caveat'] + '</section>')
    text = text[:end] + (fragments['hub'] if scope == 'phoenix' else '') + notice + text[end:]
    if scope == 'phoenix':
        for title, names in content['phoenix_cards'].items():
            text = _append_card(text, title, ''.join(fragments[name] for name in names))
        _, end = span(text, 'id', 'resource-wvhac')
        closing = text.rfind('</article>', 0, end)
        text = text[:closing] + fragments['surprise-crossref'] + text[closing:]
    else:
        print_script = '<script defer src="assets/general-page-print-links.js"></script>'
        if print_script not in text:
            text = text.replace('</head>', print_script + '</head>', 1)
        start, end = span(text, 'id', 'casitas-on-park-homeownership')
        text = text[:start] + fragments['casitas'] + text[end:]
        marker = '>City of Tucson Community Resources</a></h3>'
        if text.count(marker) != 1:
            raise ValueError('Ambiguous Tucson community resource article')
        end = text.index('</article>', text.index(marker))
        text = text[:end] + fragments.get('identity-tucson', '') + text[end:]
    return text


def render_phoenix_link(text, content):
    text = _remove(text, 'official-phoenix-records-link')
    # Remove only the separator owned by this renderer, preserving original markup.
    text = text.replace('</a> </p><p class="muted">Projects, funding',
                        '</a></p><p class="muted">Projects, funding', 1)
    marker = 'data-filter="phoenix"'
    start = text.index(marker)
    end = text.index('</a>', start) + len('</a>')
    return text[:end] + ' ' + content['fragments']['edition-link'] + text[end:]


def render_records_guide(text, content):
    text = _remove(text, 'official-phoenix-records')
    _, end = span(text, 'aria-labelledby', 'library-by-region')
    return text[:end] + content['fragments']['official-guide'] + text[end:]
