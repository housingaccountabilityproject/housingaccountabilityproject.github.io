const panel=document.querySelector('.archive-filter');
const input=document.getElementById('archive-filter');
const rows=[...document.querySelectorAll('.unified-updates > li')];
const status=document.getElementById('archive-filter-count');
panel.hidden=false;
function filter(){
 const terms=input.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
 let n=0;
 for(const row of rows){
  const text=row.textContent.toLowerCase();
  row.hidden=!terms.every(term=>text.includes(term));
  if(!row.hidden)n++;
 }
 status.textContent=n+' of '+rows.length+' updates shown';
}
input.addEventListener('input',filter);filter();
