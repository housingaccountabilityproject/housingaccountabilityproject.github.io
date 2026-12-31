/* The archive is also the full print source. Never duplicate record elements. */
(() => {
 const archive = document.getElementById('archive');
 function reveal() {
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
  const node = document.getElementById(id);
  if (!node || !archive.contains(node)) return;
  archive.open = true;
  const dest = node === archive ? archive.querySelector('summary') : node;
  if (node !== archive) dest.tabIndex = -1;
  dest.focus({preventScroll:true});
  dest.scrollIntoView({block:'start',behavior:'instant'});
 }
 const print = document.querySelector('.evidence-tools button');
 print.hidden = false;
 print.addEventListener('click', () => window.print());
 let wasOpen;
 window.addEventListener('beforeprint', () => {
  wasOpen = archive.open;
  archive.open = true;
 });
 window.addEventListener('afterprint', () => {
  if (wasOpen !== undefined) archive.open = wasOpen;
  wasOpen = undefined;
 });
 window.addEventListener('hashchange', reveal);
 window.addEventListener('pageshow', reveal);
 document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (a && a.hash === location.hash) reveal();
 });
 reveal();
})();
