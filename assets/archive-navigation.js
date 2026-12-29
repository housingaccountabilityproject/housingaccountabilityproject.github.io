(() => {
 const archive=document.getElementById('archive');
 function reveal(){
  let id;
  try {id=decodeURIComponent(location.hash.slice(1))} catch {return}
  if (!id) return;
  const node=document.getElementById(id);
  if (!node || !archive.contains(node)) return;
  archive.open=true;
  const dest=node===archive ? archive.querySelector('summary') : node;
  if (node!==archive) dest.tabIndex=-1;
  dest.focus({preventScroll:true});
  dest.scrollIntoView({block:'start',behavior:'instant'});
 }
 window.addEventListener('hashchange',reveal);
 window.addEventListener('pageshow',reveal);
 reveal();
})();
