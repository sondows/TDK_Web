import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
const cases=[
  ['REG-POT','kds-addon-completion.integration.mjs','--pot-controls','--browser'],
  ['REG-TABLE','kds-addon-completion.integration.mjs','--table-controls','--browser'],
  ['REG-BUNDLE','kds-addon-completion.integration.mjs','--bundle-parsing'],
  ['REG-COMPLETE','kds-addon-completion.integration.mjs','--completion-policy'],
  ['REG-TOFU','kds-addon-completion.integration.mjs','--real-tofu','--browser'],
  ['REG-CON','kds-addon-completion.integration.mjs','--immediate-diagnostics'],
  ['REG-TABS','kds-addon-completion.integration.mjs','--tab-counts'],
  ['REG-UI','kds-box-palettes.mjs'],
  ['QR-E2E','qr-auth-off-http.integration.mjs','--kds-e2e','--browser'],
];
const results=[];
async function command(args){
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,args,{windowsHide:true,env:process.env});let output='';
    child.stdout.on('data',chunk=>{output+=chunk;});child.stderr.on('data',chunk=>{output+=chunk;});
    child.once('error',reject);child.once('close',code=>resolve({code,output}));
  });
}
for(const [id,file,...args]of cases){
  console.log('START',id,new Date().toISOString());
  const started=Date.now(),r=await command(['tests/'+file,...args]);
  await writeFile(`.codex-backups/tdkon-e2e-${id}.log`,r.output);
  const status=r.code===0?'PASS':/DevTools timeout|Chrome timed out/.test(r.output)?'BLOCKED':'FAIL';
  results.push({id,command:[file,...args],status,exitCode:r.code,durationMs:Date.now()-started,
    evidence:r.output.split(/\r?\n/).filter(line=>line.startsWith('PASS')||line.includes('integration PASS')||line.includes('restored')).slice(-12)});
  console.log(status,id,JSON.stringify(results.at(-1)));
  await writeFile('.codex-backups/tdkon-e2e-regression-results.json',JSON.stringify(results,null,2));
  // Never start another DB mutation scenario while the preceding fixture is not restored.
  const audit=await command(['tests/tdkon-e2e-audit.mjs']);
  await writeFile(`.codex-backups/tdkon-e2e-${id}-audit.log`,audit.output);
  if(audit.code!==0){console.log('STOP baseline mismatch after',id);process.exitCode=1;break;}
  console.log('PASS baseline after',id);
}
