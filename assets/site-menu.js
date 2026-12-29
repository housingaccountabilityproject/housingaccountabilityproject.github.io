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
