/* Reorganize the canonical edition in memory. Leave the source and no-script reading path intact. */
(() => {
'use strict';
const main = document.querySelector('main.region-landing');
const sheet = document.querySelector('link[href*="assets/regional-clean.css"]');
if (!main || !sheet) return;
if (sheet.sheet) enhance();
else sheet.addEventListener('load', enhance, {once:true});
function enhance() {
const tu = document.body.classList.contains('tucson');
const $ = selector => document.querySelector(selector);
const all = selector => Array.from(document.querySelectorAll(selector));
const get = a => a.getAttribute('href');
function link(a, label) {
  const copy = a.cloneNode(false);
  copy.innerHTML = label || a.innerHTML;
  copy.removeAttribute('class');
  return copy.outerHTML;
}
function row(title, body, id = '', extra = '') {
  return '<details class="row '+extra+'" '+(id?'id="'+id+'"':'')+'><summary>'+title+'</summary><div class="inside">'+body+'</div></details>';
}
const icon=path=>'<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
const landscape='<svg class="sun" aria-hidden="true" viewBox="0 0 300 90"><circle cx="'+(tu?193:225)+'" cy="42" r="27" fill="#d67b51"/><path fill="#e5c2a4" d="M0 89l41-13 34-8 20-8 18 1 38-15 18-2 14 6 35 7 15-9 20-5 15 6 32 7v34Z"/><path fill="#95af9e" d="M0 90l60-9 27-8 24-12 19 3 16 6 26-7 25 1 39-14 14 1 17-17 9 8 6-1 18-12v61Z"/><path fill="#62887e" d="M49 90l27-6 63-9 16-6 52 6 48-13 17-1 28-11v40Z"/><g fill="#205553">'+(tu?'<path d="M72 90l51-7 19-1 29-7 30 3 30-4 30 4 39-10v22Z"/><path d="M138 84v-9h14v-4h10v11zm32-1V65h6v-4h4v-7h3v7h4v4h5v15zm25-4V69h5q6-14 12 0h5v11zm27 1v-8h10v8z"/><path d="M260 81V33m0 30q-13 0-13-10v-8m13 8q10 0 10-9v-4M114 86V62m0 13q-6 0-6-5v-3" stroke="#205553" stroke-width="4" stroke-linecap="round" fill="none"/>':'<path d="M60 90l47-8h15V66h7v13h5V55h9v23h7V38h11v29h7V49h6v-6h6v31h6V58h12v21h8V63h15v16h9V68h9v9h17l44-9v22Z"/><path d="M154 44v18m21-13v12m17 2v12" stroke="#c8d5bc" stroke-width="2"/>')+'</g></svg>';
const title=$('h1').innerHTML,help=$('.landing-help-link'),search=$('#regional-records>p a'),stories=all('.hap-pick'),story=(e,i)=>'<a class="'+(i?'short':'feature')+'" href="'+get(e.querySelector('h3 a'))+'"><span class="rubric">'+e.querySelector('small').innerHTML+'</span><h3>'+e.querySelector('h3 a').innerHTML+'</h3>'+(i?'<span class="arrow" aria-hidden="true">→</span>':'<p>'+e.querySelector('p').innerHTML+'</p><span class="read">Read the story &nbsp;→</span>')+'</a>';

const questions = all('#open-questions article').map(article => {
  const ref = article.querySelector('h3 a');
  const n = article.querySelector('.meta').textContent.split(' ')[0];
  const title = '<span><small>'+n+'</small>'+ref.innerHTML.replace(/ →$/, '')+'</span>';
  const body = article.querySelector('p:not(.meta)').outerHTML
    + article.querySelector('details div').innerHTML
    + '<h3>'+link(ref,'Full question '+n+' →')+'</h3>';
  const copy = article.cloneNode(false);
  copy.innerHTML = row(title, body, '', 'story-sources');
  return copy.outerHTML;
}).join('');
const more=tu?row('Bond proposal &amp; county updates',row('Tucson’s $15 million preservation proposal',$('#preservation-bond-costs').innerHTML,'preservation-bond-costs')+row('Q-040 · USDA repair grant',$('#pima-hpg').innerHTML.replace(/<h3>.*?<\/h3>/,''),'pima-hpg')+row('Q-021 · County averages',$('#pima-averages').innerHTML.replace(/<h3>.*?<\/h3>/,''),'pima-averages')+'<p id="followups">'+$('#followups').innerHTML.replace(/<h3>.*?<\/h3>/,'')+'</p>'):'';
const resources=row('Reports &amp; official records','<div class="links">'+link($('.identity .paths a:nth-child(3)'))+link($('#regional-records section a'),'Point-in-Time counts and reports')+link($('#regional-records section p:nth-of-type(2) a'),'December funding and evidence')+link($('.report-nav a'),'HAP 2026 Year-End Report')+ '<a href="#full-edition">All three stories and source excerpts</a></div>','regional-records')+row('Search by record type','<div class="links">'+link(search,'All records for this region')+all('#regional-records nav a').map(a=>a.outerHTML).join('')+link($('.identity .paths a:nth-child(2)'),'Search within regional questions')+'</div>');

function archive(selector) {
  return all(selector).map(article => {
    const copy = article.cloneNode(true);
    const heading = copy.querySelector('h2,h3');
    const ref = heading.querySelector('a');
    const label = ref ? ref.innerHTML : heading.innerHTML;
    heading.innerHTML = ref ? link(ref, 'Read the original →') : '';
    heading.className = 'original';
    if (ref) copy.append(heading);
    else heading.remove();
    copy.innerHTML = row(label, copy.innerHTML);
    return copy.outerHTML;
  }).join('');
}
const past = archive('.storygrid article.lead') + '<div class="landing-reading">'
  + archive('.landing-reading>article')+'</div>'+archive('.landing-earlier>article');
const bottom = row('Earlier reporting','<section id="keep-reading">'+past
  + $('.landing-archived-lead').outerHTML + link($('#keep-reading header a'),'Browse the full archive →')+'</section>','latest');
const library='<section class="resources"><h2>Explore the region</h2>'+more+resources+bottom+'</section>';

const reader = $('#full-edition');
const next = document.createElement('template');
next.innerHTML='<div id="front"><div class="intro"><h1>'+title+'</h1><nav id="edition-links" class="actions" aria-label="Regional tools">'+link(search,icon('<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>')+'Search region')+link(help,icon('<path d="M2 11 12 3l10 8m-17-2v12h5v-7h4v7h5V9"/>')+'Housing help')+'</nav>'+landscape+'</div><section id="stories-20261231"><div class="sectionline"><h2>Latest stories</h2><time datetime="2026-12-31">December 31, 2026</time></div><div class="newsgrid">'+story(stories[0],0)+'<div class="others">'+story(stories[1],1)+story(stories[2],2)+'</div></div></section><div class="deeper"><section id="open-questions" class="landing-watch"><h2 id="all-regional-questions">Things We’re Following</h2>'+questions+link($('#open-questions header a'),'All '+(tu?'27':'13')+' regional questions →')+'</section>'+library+'</div></div><div id="reading" hidden><a class="return" href="#stories-20261231">← Back to '+title+'</a></div>';

const front = next.content.querySelector('#front');
const reading = next.content.querySelector('#reading');
if (!front || !reading || !reader || stories.length !== 3) return;
const footer = $('footer'), utility = $('.hap-utility');
if (!footer || !utility) return;
for (const l of all('link[rel="stylesheet"]')) {
  if (/\/(editorial|region-landing|reader-paths|edition-notes|january-regions)\.css($|[?])/.test(l.href)) l.disabled = true;
}
sheet.media = 'all';
reading.append(reader);
main.className = 'clean';
main.replaceChildren(next.content);
footer.replaceChildren(utility);
footer.insertAdjacentHTML('beforeend','<a href="#main">Back to top ↑</a>');

// Native links retain browser Back/Forward, copyable bookmarks and new tabs.
// Reveal hidden articles before reader-targets focuses the bookmarked child.
function display() {
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { id = ''; }
  const target = document.getElementById(id);
  const active = !!target && reading.contains(target);
  front.hidden = active;
  reading.hidden = !active;
  if (active) {
    const base = id.split('-')[0];
    for (const child of all('.regional-report > *')) {
      child.hidden = target !== reader && child.id !== base && child.id !== base+'-docs';
    }
  }
}
display();
window.addEventListener('hashchange', display, true);
window.addEventListener('pageshow', display, true);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !reading.hidden && !$('.hap-menu-toggle[aria-expanded=true], .hap-dropdown[open]')) {
    location.hash = 'stories-20261231';
  }
}, true);
if (location.hash && document.readyState==='complete') {
  const target = document.querySelector(':target');
  if (target) {
    for (let el=target; el; el=el.parentNode) if (el.tagName==='DETAILS') el.open=true;
    target.scrollIntoView();
  }
}
}
})();
