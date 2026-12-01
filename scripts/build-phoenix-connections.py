#!/usr/bin/env python3
"""Render project and evidence-gap navigation using explicit, reviewed relationships."""
from html import escape
from pathlib import Path
import json
from phoenix_navigation import navigation
from city_layout import apply as city_layout
from city_reader_guide import project_facts

ROOT = Path(__file__).resolve().parents[1]
CANONICAL_ORIGIN = json.loads((ROOT / '_data/canonical_origin.json').read_text())['origin']


def record_links(ids, records):
    return '<ul class="connection-links">' + ''.join(
        f'<li><a href="records.html#{escape(rid)}">{escape(records[rid]["title"])}</a>'
        f'<span>{escape(rid)}</span></li>' for rid in ids
    ) + '</ul>'


def catalog_card(project, earlier):
    profile = project['catalog']
    key = 'project-' + escape(project['id'])
    paragraphs = ''.join(f'<p>{escape(text)}</p>' for text in profile['details'])
    links = ''.join(f'<li><a href="{escape(url, quote=True)}">{escape(label)}</a></li>'
                    for label, url in profile['sources'])
    return (f'<article class="project-directory-card" id="{key}" data-connection-entry="" '
            f'data-group="{escape(project["kind"])}" data-project-stages="{escape(profile["stages"])}" data-catalog-profile="">'
            f'<a href="#{key}" class="city-project-permalink">Direct link</a><h2>{escape(project["name"])}</h2>'
            f'{project_facts(profile)}<p class="city-project-caution">{escape(profile["caution"])}</p>'
            f'<a href="{escape(profile["sources"][0][1], quote=True)}" class="record-reading city-text-link">Read the source →</a>'
            f'<details class="city-project-details"><summary>Dates, funding &amp; sources</summary>'
            f'{paragraphs}<ul class="connection-links">{links}</ul>{earlier}</details></article>')


def shell(filename, title, intro, body):
    original = (ROOT / 'phoenix/index.html').read_text()
    header = '<header' + original.split('<header', 1)[1].split('</header>', 1)[0] + '</header>'
    header = header.replace(' aria-current="page"', '').replace('href="#sources"', 'href="index.html#sources"')
    footer = '<footer' + original.split('<footer', 1)[1]
    extra_styles = '<link rel="stylesheet" href="../assets/arizona-cdbg-allocations.css">' if filename == 'projects.html' else ''
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)} | Housing Accountability Project</title>
<meta name="description" content="{escape(intro, quote=True)}">
<link rel="canonical" href="{CANONICAL_ORIGIN}/phoenix/{filename}">
<link rel="icon" href="../assets/phoenix-review/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="../assets/phoenix-review/style.css"><link rel="stylesheet" href="../assets/research-detail.css">
<link rel="stylesheet" href="../assets/phoenix-records.css"><link rel="stylesheet" href="../assets/search-print.css"><link rel="stylesheet" href="../assets/phoenix-connections.css">
<link rel="stylesheet" href="../assets/search-text.css"><script src="../assets/search-text.js" defer></script><script src="../assets/search-print.js" defer></script><script src="../assets/phoenix-connections.js" defer></script><link rel="stylesheet" href="../assets/phoenix-reference.css"><script src="../assets/phoenix-reference.js" defer></script>{extra_styles}</head>
<body id="top" class="research-detail"><a class="skip" href="#main">Skip to content</a>{header}
<main id="main" tabindex="-1"><div class="wrap breadcrumbs"><a href="../index.html">Research areas</a> / <a href="index.html">Phoenix</a> / {escape(title)}</div>
{navigation(filename)}<section class="wrap connections-intro"><span class="eyebrow accent">Phoenix / Connected evidence</span><h1>{escape(title)}</h1><p class="hero-intro">{escape(intro)}</p><p class="connection-snapshot">Original research snapshot: November 8, 2026. Later findings retain their own source dates.</p></section>
{body}</main>{footer}'''


def filters(label, options):
    options_html = ''.join(f'<option value="{escape(key)}">{escape(value)}</option>' for key, value in options)
    return f'''<form class="record-filters connection-filters" role="search" aria-label="{escape(label)}" hidden>
<div class="record-query"><label for="connection-query">Search {escape(label)}</label><input id="connection-query" type="search" autocomplete="off" aria-controls="connection-results" placeholder="Project name, record ID or evidence needed"></div>
<div><label for="connection-filter">Show</label><select id="connection-filter" aria-controls="connection-results"><option value="">All entries</option>{options_html}</select></div>
<button type="reset">Clear filters</button></form>'''


def project_jumps(projects):
    """Link to the existing project anchors in reader-facing name order."""
    ordered = sorted(projects, key=lambda project: project['name'].casefold())
    links = ''.join(f'<li><a href="#project-{escape(project["id"], quote=True)}">'
                    f'{escape(project["name"])}</a></li>' for project in ordered)
    return ('<nav aria-label="Project jump list"><details class="project-jump-list">'
            '<summary>Find a project by name</summary>'
            '<p>Project milestones describe what the cited records document. '
            'Check Housing Help for current application information.</p>'
            f'<ul>{links}</ul></details></nav>\n')


def workspace(controls, cards, count, before_results=''):
    return f'''<section class="wrap connection-workspace" aria-label="Browse connected evidence">{controls}
<noscript><p>All entries are available below. Use your browser’s Find command to search without JavaScript.</p></noscript>
{before_results}<p id="connection-count" role="status" aria-live="polite" aria-atomic="true">{count} entries</p>
<p id="connection-empty" hidden>No entries match. Try a broader search or clear the filters.</p>
<div class="search-print-toolbar"><button type="button" id="print-search-results" hidden>Print search results</button><p>Prints all matching entries with connected evidence expanded. Save a PDF from the print dialog.</p></div><div id="connection-results">{''.join(cards)}</div><p class="records-download"><a href="../data/phoenix-connections.json" download>Download project, question and comparison relationships (JSON)</a></p></section>'''


def comparisons(data, records):
    cards = []
    for comparison in data['comparisons']:
        panels = []
        for statement in comparison['statements']:
            record = records[statement['record_id']]
            assert set(statement['source_ids']) <= set(record['source_ids'])
            summary = ''.join(f'<p>{escape(p)}</p>' for p in record['summary'])
            limitations = ''.join(f'<p>{escape(p)}</p>' for p in record['limitations'])
            citations = [c for c in record.get('citations', []) if set(c['source_ids']) & set(statement['source_ids'])]
            links = ''.join(f'<li><a href="{escape(c["url"], quote=True)}">{escape(c["title"])}</a><p>{escape(c["locator"])}</p></li>' for c in citations)
            assert citations
            panels.append(f'''<section class="comparison-statement"><h3>{escape(statement['label'])}</h3><p class="comparison-date"><strong>{escape(statement['date_label'])}</strong><br>{escape(statement['date_text'])}</p><div class="comparison-quote">{summary}</div><div class="connection-limit">{limitations}</div><ul class="connection-links">{links}</ul><a class="comparison-context" href="{escape(record['page_url'], quote=True)}">Read the original explanation · {escape(record['id'])}</a></section>''')
        search = json.dumps(comparison, ensure_ascii=False) + ' '.join(' '.join(records[s['record_id']]['summary']) for s in comparison['statements'])
        related = ''.join(f'<li><a href="questions.html#need-{escape(qid)}">{escape(records[qid]["title"])}</a></li>' for qid in comparison['question_ids'])
        cards.append(f'''<article class="source-comparison" id="comparison-{escape(comparison['id'])}" data-connection-entry data-group="{escape(comparison['group'])}" data-search="{escape(search, quote=True)}"><div class="directory-heading"><span>{escape(comparison['scope'])}</span><a href="#comparison-{escape(comparison['id'])}">Direct link</a></div><h2>{escape(comparison['title'])}</h2><p class="comparison-status">Unresolved in the published research snapshot</p><div class="comparison-statements">{''.join(panels)}</div><div class="comparison-explanation"><section><h3>How the statements differ</h3><p>{escape(comparison['difference'])}</p></section><section><h3>What remains unresolved</h3><p>{escape(comparison['unresolved'])}</p></section><section><h3>Evidence needed</h3><p>{escape(comparison['needed'])}</p><ul class="connection-links">{related}</ul></section></div></article>''')
    intro = 'Read the dated statements side by side, follow their sources, and see what evidence would explain the difference.'
    note = '<section class="connections-note"><div class="wrap"><h2>A comparison keeps both statements visible.</h2><p>A later report or file-update label does not by itself reconcile the records or replace an earlier statement. Dates below identify the kind of date each source supplies.</p></div></section>'
    controls = filters('Phoenix source comparisons', [('bell', '25th @ Bell ARPA'), ('capital', 'Public Housing Capital Fund')])
    (ROOT / 'phoenix/comparisons.html').write_text(city_layout(shell('comparisons.html', 'Dated source comparisons', intro, note + workspace(controls, cards, len(cards))), 'phoenix/comparisons.html'))


def build():
    data = json.loads((ROOT / 'data/phoenix-connections.json').read_text())
    index = json.loads((ROOT / 'data/phoenix-records.json').read_text())
    assert data['research_snapshot'] == index['research_snapshot']
    records = {r['id']: r for r in index['records']}
    assert len({p['id'] for p in data['projects']}) == len(data['projects'])
    mapped = {q['question_id'] for q in data['question_connections']}
    assert len(mapped) == len(data['question_connections'])
    assert mapped == {r['id'] for r in index['records'] if r['kind'] in ['question', 'needed']}
    cards = []
    for project in data['projects']:
        assert all(rid in records for rid in [*project['record_ids'], *project['question_ids']])
        assert all(o['record_id'] in project['record_ids'] for o in project['observations'])
        if 'catalog' in project and not project['record_ids'] and not project['question_ids']:
            cards.append(catalog_card(project, ''))
            continue
        kind = 'Development' if project['kind'] == 'development' else 'Neighborhood planning area'
        observations = ''.join(
            f'<li><h3>{escape(o["label"])}</h3><p>{escape(o["text"])}</p>'
            f'<a href="records.html#{escape(o["record_id"])}">Read the record · {escape(o["record_id"])}</a></li>'
            for o in project['observations']
        )
        linked = record_links(project['record_ids'], records)
        questions = record_links(project['question_ids'], records)
        if project['question_ids']:
            questions = f'<details><summary>Related published questions</summary>{questions}</details>'
        else:
            questions = '<p class="project-coverage">The publication has no separate project-specific question entry for this development or area. The <a href="questions.html">broader Phoenix questions</a> remain open.</p>'
        if 'catalog' in project:
            earlier = (f'<details class="city-project-details"><summary>Earlier CAPER and connected evidence (Pueblo Apartments)</summary>'
                       f'<p>{escape(project["description"])}</p><ul class="project-observations">{observations}</ul>'
                       f'<div class="connection-limit"><strong>Keep in mind</strong><p>{escape(project["limits"])}</p></div>'
                       f'<details><summary>Connected evidence ({len(project["record_ids"])})</summary>{linked}</details>{questions}</details>')
            cards.append(catalog_card(project, earlier))
            continue
        search = json.dumps(project, ensure_ascii=False) + ' ' + ' '.join(records[rid]['title'] for rid in project['record_ids'])
        cards.append(f'''<article class="project-directory-card" id="project-{escape(project['id'])}" data-connection-entry data-group="{escape(project['kind'])}" data-search="{escape(search, quote=True)}">
<div class="directory-heading"><span>{kind}</span><a href="#project-{escape(project['id'])}">Direct link</a></div><h2>{escape(project['name'])}</h2><p>{escape(project['description'])}</p>
<ul class="project-observations">{observations}</ul><div class="connection-limit"><strong>Keep in mind</strong><p>{escape(project['limits'])}</p></div>
<details><summary>Connected evidence ({len(project['record_ids'])})</summary>{linked}</details>{questions}
<a class="record-reading" href="{escape(project['detail_url'], quote=True)}">Read the published context <span aria-hidden="true">→</span></a></article>''')
    introduction = 'Follow a development across phases, funding records and reported results. Each observation keeps its own date and evidence status.'
    development_count = sum(project['kind'] == 'development' for project in data['projects'])
    note = f'''<section class="connections-note"><div class="wrap"><h2>One place can appear in several records.</h2><p>{development_count} developments and one neighborhood planning area are listed here. They are a selected research set, not a complete Phoenix inventory. Phase, inventory, designation and completion figures are not additive.</p></div></section>'''
    note += '''<section class="connections-note" id="city-home-contract-completions" aria-labelledby="city-home-contract-completions-title"><div class="wrap">
<h2 id="city-home-contract-completions-title">Two Phoenix housing projects: What the City certified</h2>
<p>Phoenix certified that Phoenix Scholar House, a 56-home development, met the terms of its City HOME development loan agreement as of October 26, 2026. The certificate was recorded November 6, 2026. <a href="https://apps-secure.phoenix.gov/PublicRecordsSearch/Home/RenderPDF/?id=Gki72MrYkHRZQ5ofb0Qw9knNVDoaYq60m0rWk52DQhQ%3D">City certificate of completion, p. 1 (20260641371)</a>.</p>
<p>The City separately certified contractual completion for La Esperanza Terrace as of January 12, 2026. The certificate covers 96 homes and was recorded January 29, 2026. <a href="https://apps-secure.phoenix.gov/PublicRecordsSearch/Home/RenderPDF/?id=n3t8IFi4DcAQsaHFlzG7Do73KflUroVAHoBo4qAasZg%3D">City certificate of completion, p. 1 (20260052973)</a> <a href="#project-la-esperanza-terrace">Read the La Esperanza Terrace project card</a>.</p>
<p>These certificates document completion under the respective City agreements. They do not establish final payments, HUD financial closeout, current occupancy or apartment availability.</p>
</div></section>'''
    note += (ROOT / '_data/goodyear_action_plan_feature.html').read_text()
    controls = filters('Phoenix projects', [('development', 'Developments'), ('planning-area', 'Neighborhood planning areas')])
    note += '''<section class="connections-note" id="laveen-commons-preliminary-bond-financing" aria-labelledby="laveen-commons-title"><div class="wrap">
<h2 id="laveen-commons-title">Laveen Commons: Up to $40 million in preliminary bond financing</h2>
<p>On November 19, the Phoenix Industrial Development Authority gave preliminary approval to up to $40 million in bond financing for Laveen Commons at 7260 South 59th Avenue. This is a separate project from <a href="records.html#PHX-WEB-034">Laveen Park Place</a>. The approval does not show that bonds were issued, financing closed, or homes were delivered.</p>
<p><a href="https://phoenixida.com/wp-content/uploads/2026/11/11192026-Board-of-Directors-Meeting-Results_POSTED.pdf#page=2">Board results, page 2, item 6 (PDF)</a></p>
</div></section>'''
    (ROOT / 'phoenix/projects.html').write_text(city_layout(shell('projects.html', 'Projects & phases', introduction, note + workspace(controls, cards, len(cards), project_jumps(data['projects']))), 'phoenix/projects.html'))

    cards = []
    for entry in data['question_connections']:
        question = records[entry['question_id']]
        assert question['kind'] in ['question', 'needed']
        assert all(rid in records for rid in entry['record_ids'])
        linked = record_links(entry['record_ids'], records)
        comparison_links = ''.join(f'<p><a href="comparisons.html#comparison-{escape(c["id"])}">Compare the dated source statements</a></p>' for c in data['comparisons'] if entry['question_id'] in c['question_ids'])
        query = json.dumps(entry, ensure_ascii=False) + ' ' + question['title'] + ' ' + ' '.join(question['summary'])
        question_text = ''.join(f'<p>{escape(p)}</p>' for p in question['summary'])
        cards.append(f'''<article class="evidence-question" id="need-{escape(question['id'])}" data-connection-entry data-group="{escape(entry['group'])}" data-search="{escape(query, quote=True)}">
<header class="question-heading"><span>{escape(entry['scope'])}</span><h2>{escape(question['title'])}</h2>{question_text}<a href="records.html#{escape(question['id'])}">Read the published question or evidence need</a><a class="question-permalink" href="#need-{escape(question['id'])}">Direct link</a></header>
<div class="question-evidence"><h3>Evidence needed</h3><p>{escape(entry['evidence_needed'])}</p><details><summary>Relevant published records</summary>{linked}</details></div>
<div class="question-outcome"><h3>What it would clarify</h3><p>{escape(entry['would_clarify'])}</p>{comparison_links}</div></article>''')
    introduction = 'See the open question, the records needed to investigate it, and what those records could establish.'
    note = '''<section class="connections-note"><div class="wrap"><h2>Research gaps, with a path to better evidence.</h2><p>These are 10 published questions and three Capital Fund evidence needs. This is not a log of submitted or received records requests. The answers remain unverified; missing evidence alone is not a finding of misuse. Each related record retains its own project and program scope.</p></div></section>'''
    controls = filters('Phoenix evidence needs', [('project', 'General project questions'), ('funding', 'General funding questions'), ('bell', '25th @ Bell'), ('capital', 'Public Housing Capital Fund')])
    (ROOT / 'phoenix/questions.html').write_text(city_layout(shell('questions.html', 'Questions & evidence', introduction, note + workspace(controls, cards, len(cards))), 'phoenix/questions.html'))
    comparisons(data, records)
    print(f'Built connected Phoenix pages: {len(data["projects"])} directory entries and {len(cards)} evidence needs.')


if __name__ == '__main__':
    build()
