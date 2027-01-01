#!/usr/bin/env python3
"""Rebuild January pages and derived records from their public editorial inputs."""
import subprocess
import sys
from january_questions import ROOT, load, render_tucson, style, archive_notes
from january_placements import apply as place_questions


def run(name):
    subprocess.run([sys.executable, 'scripts/'+name+'.py'], cwd=ROOT, check=True)


def build():
    questions = load()
    render_tucson(ROOT,questions)
    for name in ['build-funding-browser-periods','build-phoenix-records','build-phoenix-connections','build-phoenix-project-pages',
                 'build-housing-help','build-regional-editions']:
        run(name)
    place_questions(ROOT,questions)
    archive = ROOT/'december-evidence.html'
    archive.write_text(archive_notes(ROOT, archive.read_text()))
    for name in ('contact','glossary','housing-help','privacy','research','search'):
        path = ROOT/(name+'.html')
        path.write_text(style(path.read_text()))
    for name in ('build-reader-data','build-search-source-urls','build-category-search','build-unified-search'):
        run(name)


if __name__=='__main__':
    build()
