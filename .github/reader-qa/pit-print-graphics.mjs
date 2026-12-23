import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
export async function verifyPITPrintGraphics(built,output){
 mkdirSync(output,{recursive:true});
 const server=spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1','--directory',built],{stdio:['ignore','pipe','ignore']});
 const [line]=await once(server.stdout,'data');const origin='http://127.0.0.1:'+String(line).match(/port (\d+)/)[1];
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 const results=[];
 try{
  const p=await browser.newPage({viewport:{width:1280,height:950}});await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await p.goto(origin+'/point-in-time.html');
  for(const backgrounds of [false,true]){
   const path=join(output,'pit-backgrounds-'+(backgrounds?'on':'off')+'.pdf');
   await p.pdf({path,format:'Letter',tagged:true,printBackground:backgrounds,displayHeaderFooter:false});
   const result=JSON.parse(execFileSync(process.env.PDF_TEST_PYTHON||'python3',[fileURLToPath(new URL('../../scripts/check-pit-pdf-graphics.py',import.meta.url)),path,join(built,'data/point-in-time-counts.json')],{encoding:'utf8'}));results.push({backgrounds,...result});
  }
  assert.deepEqual(results[0].bars,results[1].bars,'same bars with backgrounds disabled/enabled');
  assert.deepEqual(results[0].swatches,results[1].swatches,'same legend with backgrounds disabled/enabled');
  writeFileSync(join(output,'results.json'),JSON.stringify({status:'pass',results,native_dialog:false},null,2));
 }finally{await browser.close();server.kill();}
}
if(process.argv[1]===fileURLToPath(import.meta.url))await verifyPITPrintGraphics(...process.argv.slice(2));
