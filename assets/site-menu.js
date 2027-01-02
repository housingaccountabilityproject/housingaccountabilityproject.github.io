(() => {
  const head=document.querySelector('.hap-menu-head');if(!head)return;
  const button=head.querySelector('.hap-menu-toggle'), nav=head.querySelector('.hap-primary');
  const dropdowns=[...nav.querySelectorAll('details')];
  const mobile=matchMedia('(max-width:1060px)');
  head.classList.add('hap-enhanced');
  const close=()=>{button.setAttribute('aria-expanded','false');dropdowns.forEach(d=>d.open=false)};
  button.addEventListener('click',()=>{if(button.getAttribute('aria-expanded')==='true')close();else button.setAttribute('aria-expanded','true')});
  dropdowns.forEach(d=>d.addEventListener('toggle',()=>{if(d.open)dropdowns.filter(other=>other!==d).forEach(other=>other.open=false)}));
  document.addEventListener('click',e=>{if(!head.contains(e.target))close()});
  document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;const open=dropdowns.find(d=>d.open);if(open){open.open=false;open.querySelector('summary').focus();return}if(mobile.matches&&button.getAttribute('aria-expanded')==='true'){close();button.focus()}});
  head.addEventListener('focusout',e=>{if(e.relatedTarget && !head.contains(e.relatedTarget))close()});
  nav.addEventListener('focusin',e=>{dropdowns.forEach(d=>{if(!d.contains(e.target))d.open=false})});
  mobile.addEventListener('change',close);
})();

// Keep the original printed motto in articles and reports that already contain it.
(() => {
  if (document.getElementById('hap-motto')) return;
  const words = 'Public Funding Deserves Public Understanding';
  const bar = document.createElement('div');
  bar.id = 'hap-motto';
  bar.className = 'hap-motto-bar';
  document.body.classList.add('hap-motto-room');
  document.documentElement.classList.add('hap-motto-viewport');
  const motto = document.createElement('em');
  motto.textContent = '“' + words + '”';
  bar.append(motto);
  for (const el of document.querySelectorAll('main em, main strong, h3, .hero-slogan')) {
    if (el.textContent.trim().replace(/^[“]|[.”]$/g, '').toLowerCase() === words.toLowerCase()) {
      el.classList.add('hap-motto-original');
      bar.classList.add('hap-motto-screen');
    }
  }
  document.body.append(bar);
  const fit = () => {
    if (bar.offsetHeight) document.documentElement.style.setProperty('--motto-h', bar.offsetHeight + 'px');
  };
  fit();
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(bar);
  else window.addEventListener('resize', fit);
})();
