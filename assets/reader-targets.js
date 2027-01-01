/* Keep bookmarked stories and methods accessible inside native disclosures. */
(() => {
 function focusTarget() {
  let target;
  try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); }
  catch { return; }
  if (!target || !target.closest('main')) return;
  if (target.id === 'preservation-bond-costs') {
   const detail = target.querySelector('details');
   if (detail) detail.open = true;
  }
  for (let node = target; node; node = node.parentElement) {
   if (node.tagName === 'DETAILS') node.open = true;
  }
  if (!target.matches('input,button,a,select,textarea')) target.tabIndex = -1;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'start',behavior:'instant'});
 }
 window.addEventListener('hashchange', focusTarget);
 window.addEventListener('pageshow', event => { if (!event.persisted) focusTarget(); });
})();
