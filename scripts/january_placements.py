"""Render current questions beside related evidence, with dated addenda outside the journal."""
from html import escape
from html.parser import HTMLParser
from pathlib import Path
from posixpath import dirname, relpath
import re


# Numbers refer to the question register. Groups are intentional: one project
# can raise multiple questions, and a question can apply to several projects.
TARGETS = {
    'archive-tucson.html': {
        'main': (21,),
    },
    'evidence.html': {
        'q-015': (15,),
        'q-013': (13,),
        'q-008': (8,),
        'q-011': (11,),
        'q-009': (9,),
        'q-005': (5,),
        'q-007': (7,),
        'q-020': (20,),
        'q-018': (18,),
        'q-001': (1,),
        'q-002': (2,),
        'q-003': (3,),
        'q-004': (4,),
        'q-006': (6,),
        'q-010': (10,),
        'q-012': (12,),
        'q-014': (14,),
        'q-016': (16,),
        'q-017': (17,),
        'q-019': (19,),
        'src-099': (15,),
        'src-076': (13,),
        'src-065': (9,),
        'src-040': (14, 19, 20),
        'src-083': (20,),
    },
    'findings.html': {
        'f-003': (9, 15),
        'f-002': (9,),
        'f-001': (6,),
        'f-005': (5,),
        'f-009': (11,),
        'f-007': (7,),
        'f-008': (8,),
        'f-006': (1,),
        'f-012': (38,),
    },
    'funding-explorer.html': {
        'craycroft-financing-2026': (13,),
        'coc-request-2026': (14, 19),
        'fund-pub-001': (1,),
        'fund-pub-002': (6,),
        'fund-pub-003': (2,),
        'fund-pub-004': (11,),
        'fund-pub-005': (11,),
        'fund-pub-006': (4,),
        'fund-pub-007': (10,),
        'federal-allocations-2026': (12,),
    },
    'housing-projects.html': {
        'project-evidence-timeline': (15, 16),
        'craycroft-review-2026': (15,),
        'project-pub-001': (9,),
        'county-one-stop-outcomes-2026': (23,),
        'el-portal-review-2026': (16,),
        'project-pub-002': (9, 15),
        'housing-first-outcomes-2026': (17,),
        'project-pub-005': (38,),
    },
    'phoenix/capital-fund.html': {
        'PHX-CFP-WEB-004': (28, 29, 30),
    },
    'phoenix/index.html': {
        'guide-questions': (24, 26, 27),
        'questions': (24, 25, 26, 27),
    },
    'phoenix/projects.html': {
        'project-bell': (31, 32, 33, 34, 36, 37),
        'project-moreland': (26, 27),
        'project-pueblo': (26,),
        'project-la-victoria-commons': (24,),
        'project-phoenix-manor': (25,),
    },
    'phoenix/projects/25th-at-bell.html': {
        'sources': (31, 32, 33, 34, 36, 37),
    },
    'reports/tucson-housing-funding-outcomes-2026.html': {
        'report': (5, 16),
    },
    'research-updates.html': {
        'county-housing-fy27-q1-2026-11-06': (21,),
        'current-research-status': (5, 22, 15, 16),
        'craycroft-towers-board-action-2026-11-18': (15,),
        'craycroft-council-vote-2026-11-09': (15,),
        'records-clarified-2026-11-07': (8, 20, 15, 16, 6),
        'payments-projects-outcomes-2026-11-07': (10, 9, 4),
        'audit-corrections-2026-11-06': (6, 15, 16),
        'privacy-correction-2026-11-06': (16, 8, 9, 12, 15, 17, 1, 5, 18, 20),
        'verified-funding-2026-11-05': (7, 12),
        'cdbg-review-2026-11-05': (7, 1),
        'research-review-2026-11-04': (7,),
        'audit-2026-11-03': (7, 12),
        'cdbg-reconciliation': (7,),
        'open-questions': (7, 9),
    },
    'tucson/index.html': {
        'latest-updates': (21,),
    },
}

JOURNAL = 'research-updates.html'
PROJECTS = 'phoenix/projects.html'
BELL = 'phoenix/projects/25th-at-bell.html'
COUNTY = 'county-housing-fy27-q1-2026-11-06'


def record(questions, number):
    row = questions[f'Q-{number:03}']
    if "answer" in row:
        return row
    return dict(row, answer=' '.join(row["paragraphs"]))


def link(page, question, label='Evidence and source notes'):
    path = relpath(question['path'].lstrip('/'), dirname(page) or '.')
    return f'<a href="{escape(path)}">{escape(label)}</a>'


def update(page, anchor, numbers, questions):
    """Link each addendum to the single maintained source list for this question."""
    parts = [f'<aside class="january-followup" data-followup-for="{anchor}" data-feed-exclude="true">']
    for number in numbers:
        q = record(questions, number)
        label = q.get('gapLabel', 'Still open')
        # Keep the full comparison table and detailed source locators on the
        # question. Reproduce the clarifications that change interpretation.
        context = ''.join(p for p in q.get('context', []) if p.startswith('<p>') and '<a ' not in p)
        parts.append(
            f'<details><summary>Follow-up · {escape(q["date"])} · {q["id"]} · {escape(q["title"])}</summary>'
            f'<p>{escape(q["answer"])}</p>{context}<p><strong>{escape(label)}</strong> · {escape(q["gap"])}</p>'
            f'{link(page, q)}</details>'
        )
    result = ''.join(parts) + '</aside>'
    if page == 'archive-tucson.html' or anchor in ('el-portal-review-2026', 'craycroft-review-2026'):
        # Keep the annotation visible without nesting another disclosure.
        result = result.replace('<details><summary>', '<h4>').replace('</summary>', '</h4>').replace('</details>', '')
    return result


class Bounds(HTMLParser):
    """Find exact source spans. Do not reserialize articles, links or embedded data."""
    def __init__(self, raw, ids):
        super().__init__()
        self.ids = ids
        self.starts = [0] + [m.end() for m in re.finditer('\n', raw)]
        self.active = {}
        self.found = {}
        self.feed(raw)
        self.close()
        if set(ids) != self.found.keys():
            raise ValueError(f'Check missing January targets: {set(ids) - self.found.keys()}')

    def source_index(self):
        row, col = self.getpos()
        return self.starts[row - 1] + col

    def handle_starttag(self, tag, attrs):
        for item in self.active.values():
            if tag == item[0]:
                item[1] += 1
        anchor = dict(attrs).get('id')
        if anchor in self.ids:
            if anchor in self.found or anchor in self.active:
                raise ValueError(f'Duplicate placement target: {anchor}')
            self.active[anchor] = [tag, 1, self.source_index() + len(self.get_starttag_text())]

    def handle_endtag(self, tag):
        for anchor, item in list(self.active.items()):
            if tag == item[0]:
                item[1] -= 1
                if item[1] == 0:
                    self.found[anchor] = (item[2], self.source_index(), self.source_index() + len(tag) + 3)
                    del self.active[anchor]


def replace_one(pattern, raw, change):
    matches = list(re.finditer(pattern, raw, re.S))
    if len(matches) != 1:
        raise ValueError(f'Expected a single match for {pattern!r}, got {len(matches)}')
    match = matches[0]
    return raw[:match.start()] + change(match) + raw[match.end():]


def evidence_row(body, q):
    """Keep every original citation and the earlier record with the same row bookmark."""
    cells = re.findall(r'<td>(.*?)</td>', body, re.S)
    if len(cells) != 4:
        raise ValueError('Evidence table schema changed')
    heading, sources, answer, next_step = cells
    old = re.search(r'<details class="prior-evidence"><summary>Earlier wording</summary>(.*)</details>$', answer, re.S)
    earlier = old[1] if old else f'{heading.partition("</strong>")[0]}</strong>{answer}<div>{next_step}</div>'
    heading = replace_one(r'<strong>.*?</strong>', heading, lambda m: f'<strong>{escape(q["title"])}</strong>')
    context = ''.join(p for p in q.get('context', []) if p.startswith('<p>') and '<a ' not in p)
    answer = (f'<strong>{escape(q["date"])}</strong><p>{escape(q["answer"])}</p>{context}'
              f'<details class="prior-evidence"><summary>Earlier wording</summary>{earlier}</details>')
    next_step = f'{escape(q["gap"])}<p>{link("evidence.html", q)}</p>'
    values = iter([heading, sources, answer, next_step])
    return re.sub(r'<td>.*?</td>', lambda m: f'<td>{next(values)}</td>', body, flags=re.S)


def phoenix_cards(raw, page, numbers, questions, pattern, guide=False):
    """Keep card order, source locators and the count used by the Phoenix index."""
    if len(re.findall(pattern, raw, re.S)) != len(numbers):
        raise ValueError(f'Phoenix question list changed on {page}')
    order = iter(numbers)

    def render(match):
        q = record(questions, next(order))
        card = match[0]
        card = replace_one(r'<h3>.*?</h3>', card, lambda m: f'<h3>{escape(q["title"])}</h3>')
        extra = '' if guide else (f'<div class="question-next">{escape(q["gap"])}</div>'
                                  f'<div class="question-source">{escape(q["date"])} · {link(page, q)}</div>')
        return replace_one(r'<p>.*?</p>(?:<div class="question-next">.*?</div><div class="question-source">.*?</div>)?',
                           card, lambda m: f'<p>{escape(q["answer"])}</p>{extra}')

    return re.sub(pattern, render, raw, flags=re.S)


def render(page, raw, questions):
    targets = TARGETS[page]
    raw = re.sub(r'<aside class="january-followup" data-followup-for="[^"]+" data-feed-exclude="true">.*?</aside>',
                 '', raw, flags=re.S)
    if page == BELL:
        raw = phoenix_cards(raw, page, targets['sources'], questions, r'<article class="unknown">.*?</article>')
        raw = raw.replace('Questions by topic</summary>', 'Questions by topic · January 1, 2027</summary>')
        raw = raw.replace('Signed agreements, amendments and unit schedules</strong> to match HOME and ARPA designations and establish restriction start dates, terms and expiry.',
                          'Unit schedules and amendments</strong> to check overlap between HOME and ARPA designations and determine how long each restriction applies.')
        raw = raw.replace('A certificate of occupancy would answer a different question.',
                          'The two certificates cover 53 apartments without establishing move-ins.')
        q = record(questions, 37)
        raw = replace_one(r'<p class="brief-date">Research snapshot · November 8, 2026</p>(?:<p class="certificate-update">.*?</p>)?',
                          raw, lambda m: f'<p class="brief-date">Research snapshot · November 8, 2026</p>'
                          f'<p class="certificate-update"><strong>{escape(q["date"])}</strong> · {escape(q["answer"])} '
                          f'{link(page, q, "Certificate records")}</p>')
    elif page == 'phoenix/capital-fund.html':
        raw = replace_one(r'<ul class="needed-list">.*?</ul>', raw, lambda m:
                          phoenix_cards(m[0], page, (28, 29, 30), questions, r'<li>.*?</li>'))

    spans = Bounds(raw, targets).found
    edits = []
    for anchor, numbers in targets.items():
        start, end, after = spans[anchor]
        body = raw[start:end]
        note = update(page, anchor, numbers, questions)
        if page == JOURNAL or anchor == 'craycroft-review-2026':
            # Preserve the complete original article and feed dates. The journal
            # shows only the article selected by the reader and its adjacent note.
            # lxml serializes an article's closing whitespace in the Atom feed.
            after += len(raw[after:]) - len(raw[after:].lstrip())
            edits.append((after, after, note))
        elif page == 'evidence.html':
            if anchor.startswith('q-'):
                body = evidence_row(body, record(questions, numbers[0]))
            else:
                before, end_cell, tail = body.rpartition('</td>')
                if not end_cell:
                    raise ValueError(f'Missing source cell for {anchor}')
                body = before + note + end_cell + tail
            edits.append((start, end, body))
        elif page == 'phoenix/index.html':
            guide = anchor == 'guide-questions'
            pattern = r'<article>.*?</article>' if guide else r'<article class="question-item">.*?</article>'
            edits.append((start, end, phoenix_cards(body, page, numbers, questions, pattern, guide)))
        elif page == 'archive-tucson.html':
            # The County story already has one disclosure in the archive.
            item = replace_one(f'<li data-update-summary="{COUNTY}".*?</li>', body,
                               lambda m: m[0].replace('</div></details></li>', note + '</div></details></li>'))
            if note not in item:
                raise ValueError('Missing County archive disclosure')
            edits.append((start, end, item))
        elif page == 'tucson/index.html':
            item = replace_one(r'<li>(?:(?!</li>).)*#' + COUNTY + '.*?</li>', body,
                               lambda m: m[0][:-5] + note + '</li>')
            edits.append((start, end, item))
        elif anchor == 'project-evidence-timeline':
            # This section contains both el-portal-review-2026 and craycroft-review-2026.
            # Their addenda already cover both milestones without duplicating the text.
            for child in ('el-portal-review-2026', 'craycroft-review-2026'):
                if not start < spans[child][0] < end:
                    raise ValueError('Milestones no longer inside the project timeline')
        elif page == BELL:
            if body.count('<article class="unknown">') != len(numbers):
                raise ValueError('Bell questions no longer in the evidence appendix')
        elif page == PROJECTS or anchor.startswith('project-pub-'):
            # Keep direct links and source chronology together on the project cards.
            where = start + body.index('<details')
            edits.append((where, where, note))
        else:
            edits.append((end, end, note))

    for start, end, fragment in sorted(edits, reverse=True):
        raw = raw[:start] + fragment + raw[end:]
    return raw


def apply_project_followups(root: Path, questions: dict):
    """Reapply project placements when the Phoenix connections builder emits this page."""
    path = root / PROJECTS
    from january_questions import style
    path.write_text(style(render(PROJECTS, path.read_text(), questions), 1))


def apply(root: Path, questions: dict):
    for page in TARGETS:
        path = root / page
        before = path.read_text()
        from january_questions import style
        after = style(render(page, before, questions),page.count('/'))
        if after != before:
            path.write_text(after)
