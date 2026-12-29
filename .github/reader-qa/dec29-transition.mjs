import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const raw=readFileSync(new URL('../../_data/dec29-reviewed-evidence.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'791290ca7a59234cfbf640998c80f33146b3085aeba92f8723ec2498bc9a497a');
const t=JSON.parse(raw);
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const pin=v=>createHash('sha256').update(JSON.stringify(sorted(v))).digest('hex');
export function predecessorBeforeDec29(rows){
 assert.equal(rows.length,2405);assert.equal(pin(rows),t.afterCoreSHA256,'exact approved P15–P21 rows');
 const result=new Map(rows.map(r=>[r.key,r]));
 for(const c of t.changes){assert.deepEqual(result.get(c.key),c.after,c.key);if(c.before===null)result.delete(c.key);else result.set(c.key,c.before)}
 const prior=[...result.values()];assert.equal(prior.length,2360);assert.equal(pin(prior),t.beforeCoreSHA256,'exact #211 predecessor');return prior;
}
