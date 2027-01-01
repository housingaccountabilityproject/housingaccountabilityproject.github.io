#!/usr/bin/env python3
"""Bounded assertions for the reviewed four-feature placement and retained data."""
from copy import deepcopy
from hashlib import sha256
from lxml import html, etree
from pathlib import Path
import json
import subprocess

ROOT = Path(__file__).resolve().parents[1]
FEATURES = json.loads((ROOT/'data/feature-articles.json').read_text())['features']
SOURCE_PINS = {
    'pima-safr': 'b2fd05029255acc2584be265556b9cf3f2d6e531a39ac1a457cf9d29a644aa4d',
    'pima-portfolio': 'f5c64a358afad02a61661031b761ab8c8459ac6b446e1dd18b1189a1506a9dc0',
    'phoenix-audit': 'ac6749ddecf46e898bcfc952d90ef8ec7c85635b1e055e339779457321758cc2',
    'phoenix-rio-fresco': '771ae726a3c2240b271b0f8b6d07f3254225741ad9f1e1706042fd8813e4fc2a',
}
assert set(FEATURES) == set(SOURCE_PINS)
for key, item in FEATURES.items():
    source = ROOT/item['markdown']
    assert sha256(source.read_bytes()).hexdigest() == SOURCE_PINS[key], key
    doc = html.parse(str(ROOT/item['path']))
    assert doc.xpath('//h1/text()') == [item['title']], key
    assert doc.xpath('//article[@id=$id]',id='feature-'+key), key
    assert doc.xpath('//a[@href=$href]',href=item['region']+'.html'), key
    assert all(url.startswith('https://') for url in doc.xpath('//article//a/@href'))
    assert doc.xpath('//link[@rel="canonical"]/@href') == ['https://housingaccountabilityproject.org/'+item['path']]
    assert doc.xpath('//main[@id="main"]') and doc.xpath('//a[@class="skip"]')
    assert '2026-12-28' in doc.xpath('//main//p[@class="edition-date"]')[0].text_content() or 'December 28, 2026' in doc.xpath('//main//p[@class="edition-date"]')[0].text_content()

home = html.parse(str(ROOT/'index.html'))
sections = home.xpath('//main/section')
first = [x.get('id') for x in sections]
assert first.index('featured-pima-safr') < next(i for i,x in enumerate(sections) if x.get('aria-labelledby')=='featured-coc-court-tracker-title') < first.index('featured-pima-portfolio')
assert first.index('featured-pima-portfolio') < first.index('research-areas')
for key, ident in [('pima-safr','featured-pima-safr'),('pima-portfolio','featured-pima-portfolio')]:
    item=FEATURES[key]
    assert home.xpath('//*[@id=$id]//a/@href',id=ident)==[item['path']]
    assert item['teaser'] in home.xpath('//*[@id=$id]',id=ident)[0].text_content()
assert home.xpath('//*[@aria-labelledby="featured-coc-court-tracker-title"]//h2/text()') == ['The $1.3 Billion Fight Over Homelessness Funding']

for region,lead,second,old in [('tucson','pima-safr','pima-portfolio','tucson-house'),('phoenix','phoenix-audit','phoenix-rio-fresco','approved-nov19-02')]:
    page=html.parse(str(ROOT/(region+'.html')))
    archive=html.parse(str(ROOT/('archive-'+region+'.html')))
    assert page.xpath('//article[@class="lead"]/@data-story')==[lead]
    assert page.xpath('//*[@class="landing-reading"]/article[1]/@data-story')==[second]
    assert len(archive.xpath('//*[@id=$id]',id=old))==1
    assert page.xpath('//*[@class="landing-help"]//a[@href=$href]',href='archive-'+region+'.html#'+old)
    assert page.xpath('//*[@class="landing-help"]//a[@href=$href]',href='housing-help.html' if region=='tucson' else 'phoenix/housing-help.html')
    prior=html.fromstring(subprocess.check_output(['git','show','HEAD:archive-'+region+'.html'],cwd=ROOT))
    old_row=archive.xpath('//*[@data-story=$id]',id=old)[0]
    assert etree.tostring(old_row)==etree.tostring(prior.xpath('//*[@data-story=$id]',id=old)[0]), ('historical archive text changed',old)

safr=html.parse(str(ROOT/FEATURES['pima-safr']['path'])).xpath('//article')[0].text_content()
portfolio=html.parse(str(ROOT/FEATURES['pima-portfolio']['path'])).xpath('//article')[0].text_content()
audit=html.parse(str(ROOT/FEATURES['phoenix-audit']['path'])).xpath('//article')[0].text_content()
rio=html.parse(str(ROOT/FEATURES['phoenix-rio-fresco']['path'])).xpath('//article')[0].text_content()
assert '96% of discharged patients received discharge referrals' in safr and 'permanent housing' in safr
assert 'portfolio total to February 2026' in portfolio and '1,857' in portfolio and '$45 below' in portfolio
assert len(html.parse(str(ROOT/FEATURES['pima-portfolio']['path'])).xpath('//article//table'))==2
assert '$2,975,127' in audit and '$766,648' in audit and 'not independent confirmation' in audit and 'December 31, 2026' in audit
assert '$23,875,929' in rio and '$1,021,327' in rio and 'not permanent housing placements' in rio
assert '480 distinct people' in rio and 'January 24, 2025' in rio
for bad in ['cleared provider payment verified','19 new households','discharged patients housed']:
    assert bad not in (safr+portfolio+audit+rio).lower()

index=(ROOT/'assets/unified-search-data.js').read_text()
rows=json.JSONDecoder().raw_decode(index.split('window.HAP_UNIFIED_RECORDS=',1)[1])[0]
passages=json.JSONDecoder().raw_decode(index.split('window.HAP_PUBLIC_PASSAGES=',1)[1])[0]['cards']
reg=json.JSONDecoder().raw_decode((ROOT/'assets/provider-registry.js').read_text().split('window.HAP_PROVIDER_REGISTRY=',1)[1])[0]
from _january_transition import verify_search, verify_registry
before=verify_search(index.encode()).decode()
prior=json.JSONDecoder().raw_decode(before.split('window.HAP_UNIFIED_RECORDS=',1)[1])[0]
assert len(prior)==2520 and [r['key'] for r in rows[:2520]]==[r['key'] for r in prior]
assert [(r['id'],r['scope'],r['type']) for r in rows[2520:]]==[(f'Q-0{n}','tucson','Questions') for n in (38,39,40)]
verify_registry((ROOT/'assets/provider-registry.js').read_bytes())
assert (len(rows),len(passages),len(reg['providers']),len(reg['links']),len({x['record'] for x in reg['links']}))==(2523,128,62,447,333)
assert not any(any(item['path'] in x.get('url','') for item in FEATURES.values()) for x in rows)
assert (ROOT/'feed.xml').read_bytes()==subprocess.check_output(['git','show','HEAD:feed.xml'],cwd=ROOT)
sitemap=(ROOT/'sitemap.xml').read_text()
assert all(sitemap.count('https://housingaccountabilityproject.org/'+item['path'])==1 for item in FEATURES.values())
print('PASS 4 exact feature source pins, dates and source distinctions; homepage and regional order; old archive text/anchors and help; 2,713 identities, 447 links; historic Atom unchanged.')
