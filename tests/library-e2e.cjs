'use strict';
// Local end-to-end smoke test. Uses synthetic reports, a private temporary
// library and isolated Chrome profiles. No GitHub access or system clipboard.
const {findChrome, launch, sleep} = require('./pr_review_map_browser/lib.js');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'review-library-e2e-'));
fs.chmodSync(tmp, 0o700);
const env = {...process.env, PR_REVIEW_MAP_HOME:path.join(tmp, 'library'), PYTHONDONTWRITEBYTECODE:'1'};
const cli = (...args) => {
  const r = spawnSync(path.join(root, 'bin/pr-review-map'), args, {cwd:root, env, encoding:'utf8', timeout:45000});
  if (r.error || r.status !== 0) throw new Error('CLI ' + args.join(' ') + ': ' + (r.error || r.stderr || r.stdout));
  return r.stdout;
};
const urlFrom = text => {
  const match = text.match(/http:\/\/127\.0\.0\.1:\d+\/?/);
  if (!match) throw new Error('No local URL in CLI output: ' + text);
  return match[0].replace(/\/$/, '');
};
async function until(fn, message, attempts=100) {
  for (let i=0; i<attempts; i++) {
    try { const result=await fn(); if (result) return result; } catch {}
    await sleep(100);
  }
  throw new Error('Timed out: ' + message);
}
async function json(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + url);
  return response.json();
}
function fixture() {
  const dest=path.join(tmp, 'fixtures');
  const r=spawnSync(process.env.PYTHON || 'python3', ['-B', path.join(__dirname,'pr_review_map_browser/fixtures.py'), 'build', dest, 'guided'],
    {cwd:root,env,encoding:'utf8',timeout:90000});
  if (r.error || r.status !== 0) throw new Error('Fixture build failed: ' + (r.error || r.stderr));
  const folder=path.join(dest, 'guided');
  const make=(name,title) => {
    const out=path.join(tmp,name); fs.mkdirSync(out);
    for (const [source,target] of [['stack-v2-graph.json','graphs.json'],['diffs.json','diffs.json'],['stack-v2-reader.json','scenarios.json']])
      fs.copyFileSync(path.join(folder,source),path.join(out,target));
    const narrative='<header><h1>'+title+'</h1><p class="sub">Synthetic review.</p></header>\n' +
      '<!-- review-map:graph -->\n<section id="brief"><h2>Brief</h2><p>Review the catalog change.</p></section>\n';
    fs.writeFileSync(path.join(out,'narrative.html'),narrative);
    return out;
  };
  const ledger=path.join(tmp,'ledger');fs.mkdirSync(ledger);
  for (const [source,target] of [['graphs.json','graphs.json'],['diffs.json','diffs.json']])
    fs.copyFileSync(path.join(folder,'peer',source),path.join(ledger,target));
  fs.copyFileSync(path.join(folder,'ledger-reader.json'),path.join(ledger,'scenarios.json'));
  fs.writeFileSync(path.join(ledger,'narrative.html'),'<header><h1>Verification ledger review</h1></header>\n<!-- review-map:graph -->\n<section id="brief"><h2>Brief</h2><p>Verify the boundary.</p></section>\n');
  return [make('catalog','Catalog service review'),make('checkout','Checkout boundary review'),ledger];
}
(async()=>{
  let browser, running=false;
  try {
    let base=urlFrom(cli('open','--no-open')); running=true;
    browser=await launch(findChrome().path,tmp,{offline:true});
    const ev=s=>browser.ev(s);
    const click=sel=>ev('document.querySelector('+JSON.stringify(sel)+').click()');
    const frame=s=>ev('(()=>{const d=document.querySelector("#journey-frame").contentDocument;const w=d.defaultView;return '+s+'})()');
    const frameAct=async s=>{const r=await frame(s);await sleep(100);return r};
    const shot=async name=>{
      const dir=process.env.PR_REVIEW_MAP_SHOTS;
      if(dir){fs.mkdirSync(dir,{recursive:true});await browser.screenshot(path.join(dir,name+'.png'))}
    };
    await browser.viewport(1440,900,false);
    await browser.open(base+'/');
    await until(()=>ev('!!document.querySelector(".empty")'),'empty library');
    assert((await ev('document.querySelector(".command").textContent')).includes('pr-review-map open <folder>'));
    await shot('library-empty');
    assert.equal((await json(base+'/api/reviews')).reviews.length,0);
    const [first,second,ledger]=fixture();
    assert.equal(urlFrom(cli('open',first,'--no-open')),base);
    assert.equal(urlFrom(cli('open',second,'--no-open')),base);
    const initial=await json(base+'/api/reviews');
    assert.equal(initial.reviews.length,2);
    await ev('setTimeout(()=>location.reload(),0);true');
    await until(()=>ev('document.querySelectorAll(".review-row").length===2'),'two library rows');
    await ev('(()=>{const n=document.querySelector("#review-search");n.value="Catalog service";n.dispatchEvent(new Event("input",{bubbles:true}))})()');
    assert.equal(await ev('document.querySelectorAll(".review-row").length'),1);
    await ev('(()=>{const n=document.querySelector("#review-search");n.value="";n.dispatchEvent(new Event("input",{bubbles:true}));const s=document.querySelector("#status-filter");s.value="complete";s.dispatchEvent(new Event("change",{bubbles:true}))})()');
    assert.equal(await ev('document.querySelectorAll(".review-row").length'),0);
    await ev('(()=>{const s=document.querySelector("#status-filter");s.value="all";s.dispatchEvent(new Event("change",{bubbles:true}))})()');
    const review=initial.reviews.find(r=>r.title==='Catalog service review');
    assert(review,'catalog review is registered');
    await ev('(()=>{const a=[...document.querySelectorAll(".review-row h3 a")].find(a=>a.getAttribute("href")==='+JSON.stringify(review.reviewUrl)+');a.click();return true})()');
    await until(()=>frame('!!d.querySelector(".rm-reader")'),'guided report');
    await frameAct('(d.location.hash="#reader/review/1",true)');
    await until(()=>frame('!!d.querySelector("[data-reader-decision=question]")'),'finding controls');
    await frameAct('(d.querySelector("[data-reader-decision=question]").click(),true)');
    const comment='Synthetic public question for the local library';
    const note='PRIVATE local-only note 73bd9e';
    for(const [sel,value] of [['#reader-comment',comment],['#reader-private-note',note]]){
      await frameAct('(()=>{const n=d.querySelector('+JSON.stringify(sel)+');n.value='+JSON.stringify(value)+';n.dispatchEvent(new w.Event("input",{bubbles:true}));return true})()');
    }
    await frameAct('(d.querySelector("[data-reader-decision=explain]").click(),true)');
    await frameAct('(()=>{const n=d.querySelector("#reader-comment");n.value="Explain synthetic example only";n.dispatchEvent(new w.Event("input",{bubbles:true}));return true})()');
    assert(await frame('w.readerMarkdown().includes("For this finding, explain only") && !w.readerMarkdown().includes('+JSON.stringify(comment)+')'));
    // A line in the full diff can be the only additional review
    // comment. It remains editable in My review and survives a server restart.
    const graph=JSON.parse(fs.readFileSync(path.join(first,'graphs.json'),'utf8'));
    const diffs=JSON.parse(fs.readFileSync(path.join(first,'diffs.json'),'utf8'));
    const changed=graph.prs.flatMap(p=>p.nodes.flatMap(n=>(diffs[n.id]||[]).map(f=>({pr:p.key,...f}))))
      .find(f=>f.diff?.split('\n').some(l=>l.startsWith('+')&&!l.startsWith('+++')));
    assert(changed,'Synthetic fixture must contain an added line');
    await frameAct('(w.openFile('+JSON.stringify(changed.pr+':'+changed.path)+',"","new"),true)');
    await until(()=>frame('!!d.querySelector(".dialogBody [data-manual-open][data-side=new]")'),'old diff line');
    await frameAct('(d.querySelector(".dialogBody [data-manual-open][data-side=new]").click(),true)');
    await frameAct('(()=>{const n=d.querySelector("[data-manual-key]");n.value="Synthetic line note";n.dispatchEvent(new w.Event("input",{bubbles:true}));d.querySelector("#close").click();d.location.hash="#reader/decision";return true})()');
    await until(()=>frame('!!d.querySelector("[data-reader-line-edit]")'),'line in My review');
    assert(await frame('w.readerMarkdown().includes("Synthetic line note")'));
    await frameAct('(d.querySelector("[data-reader-line-edit]").click(),true)');
    await frameAct('(()=>{const n=d.querySelector("#reader-line-edit");n.value="Edited synthetic line note";n.dispatchEvent(new w.Event("input",{bubbles:true}));d.querySelector("[data-reader-line-save]").click();return true})()');
    await until(()=>frame('w.readerMarkdown().includes("Edited synthetic line note")'),'edited line in review');
    await frameAct('(d.location.hash="#reader/review/1",true)');
    await until(()=>frame('d.location.hash==="#reader/review/1"'),'resume finding before restart');
    await until(()=>ev('document.querySelector("[data-web-save-status]")?.dataset.kind==="saved"'),'save status');
    await until(async()=>JSON.stringify(await json(base+'/api/reviews/'+review.id+'/state')).includes(note),'SQLite save');
    cli('stop'); running=false;
    await browser.close();browser=null;
    base=urlFrom(cli('open','--no-open'));running=true;
    browser=await launch(findChrome().path,tmp,{offline:true});
    await browser.viewport(1440,900,false);
    await browser.open(base+'/');
    await until(()=>ev('!!document.querySelector(".continue .primary")'),'continue card after restart');
    await shot('library-desktop');
    await click('.continue .primary');
    await until(()=>frame('d.location.hash==="#reader/review/1"&&!!d.querySelector("[data-reader-decision=question]")'),'resume finding');
    assert.equal(await frame('d.querySelector("#reader-comment").value'),'Explain synthetic example only');
    assert.equal(await frame('d.querySelector("#reader-private-note").value'),note);
    await frameAct('(d.location.hash="#reader/decision",true)');
    await until(()=>frame('!!d.querySelector("[data-reader-line-remove]")'),'persisted line note');
    assert(await frame('w.readerMarkdown().includes("Edited synthetic line note")'));
    await frameAct('(d.querySelector("[data-reader-line-remove]").click(),true)');
    assert(!(await frame('w.readerMarkdown().includes("Edited synthetic line note")')));
    await frameAct('(d.location.hash="#reader/review/1",true)');

    await browser.open(base+review.reviewUrl+'#reader/review/0');
    await until(()=>frame('d.location.hash==="#reader/review/0"&&!!d.querySelector(".reader-work")'),'explicit finding link overrides saved route');
    const exported=await fetch(base+review.exportUrl);
    assert(exported.ok,'export response');
    const html=await exported.text();
    assert(!html.includes(note),'private note leaked into export');
    const file=path.join(tmp,'export.html');fs.writeFileSync(file,html);
    await browser.open('file://'+file);
    await until(()=>frame('!!d.querySelector(".rm-reader")'),'standalone export');
    assert(!(await ev('!!document.querySelector(".web-review-bar")')),'export should not need server adapter');
    await browser.open(base+'/');
    await until(()=>ev('!!document.querySelector(".continue")'),'library after export');
    await browser.viewport(390,844,false);await shot('library-phone');
    assert(await ev('document.documentElement.scrollWidth<=document.documentElement.clientWidth'),'phone overflow');
    await browser.viewport(320,740,true);
    assert(await ev('document.documentElement.scrollWidth<=document.documentElement.clientWidth'),'narrow overflow');
    await click('#theme-toggle');
    assert(await ev('["light","dark"].includes(document.documentElement.dataset.theme)'));
    assert.equal(urlFrom(cli('open',ledger,'--no-open','--require-verification')),base);
    const ledgerReview=(await json(base+'/api/reviews')).reviews.find(r=>r.title==='Verification ledger review');
    assert(ledgerReview,'verification ledger registered');
    await browser.viewport(1440,900,false);
    await browser.open(base+ledgerReview.reviewUrl+'#reader/review/3');
    await until(()=>frame('d.location.hash==="#reader/review/3"&&!!d.querySelector(".reader-scope")'),'ledger finding');
    assert(await frame('d.querySelector(".reader-scope").textContent.includes("Inconclusive")&&!!d.querySelector(".reader-evidence [data-verification-copy]")'));
    assert(await frame('d.querySelectorAll(".reader-finding-rail a.reader-row").length===5&&!d.querySelector(".vr-history")'));
    await frameAct('(d.querySelector("[data-reader-decision=question]").click(),true)');
    await frameAct('(()=>{const n=d.querySelector("#reader-private-note");n.value="PRIVATE ledger note";n.dispatchEvent(new w.Event("input",{bubbles:true}));return true})()');
    await until(async()=>JSON.stringify(await json(base+'/api/reviews/'+ledgerReview.id+'/state')).includes('PRIVATE ledger note'),'ledger save');
    const ledgerExport=await (await fetch(base+ledgerReview.exportUrl)).text();
    assert(!ledgerExport.includes('PRIVATE ledger note'),'ledger private note leaked');
    await frameAct('(d.location.hash="#reader/history",true)');
    await until(()=>frame('!!d.querySelector(".vr-history:not([open])")'),'ledger history');
    assert(await frame('d.querySelector(".vr-history").textContent.includes("excluded")&&!!d.querySelector(".vr-totals")'));
    await frameAct('(d.location.hash="#reader/review/3",true)');
    await until(()=>frame('!!d.querySelector(".reader-scope")'),'ledger finding restored');
    await until(()=>ev('document.querySelector("[data-web-save-status]")?.dataset.kind==="saved"'),'ledger route saved before export');
    const ledgerFile=path.join(tmp,'ledger-export.html');fs.writeFileSync(ledgerFile,ledgerExport);
    await browser.open('file://'+ledgerFile);
    await until(()=>frame('!!d.querySelector(".rm-reader")'),'standalone ledger');
    await frameAct('(d.location.hash="#reader/review/0",true)');
    await until(()=>frame('d.location.hash==="#reader/review/0"&&!!d.querySelector(".reader-scope")'),'exported ledger finding');
    assert(await frame('!d.querySelector(".reader-evidence [data-verification-copy]")&&!d.querySelector(".vr-history")'));
    await frameAct('(d.location.hash="#reader/history",true)');
    await until(()=>frame('!!d.querySelector(".vr-history:not([open])")'),'standalone history');
    assert(await frame('!!d.querySelector(".vr-totals")'));
    assert(!(await ev('!!document.querySelector(".web-review-bar")')),'ledger export should be standalone');
    assert.deepEqual(browser.errors,[]);
    console.log('Library E2E passed: launch, search/filter, SQLite save/restart/resume, private export, standalone and responsive UI.');
  } catch (error) {
    if (browser) {
      try { console.error('Browser diagnostics:', await browser.ev('({url:location.href,ready:document.readyState,body:document.body?.innerText.slice(0,800)})'), browser.errors); } catch {}
    }
    throw error;
  } finally {
    if(browser) await browser.close();
    if(running) {try {cli('stop')} catch(e) {console.error(e.message)}}
    fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  }
})().catch(err=>{console.error(err);process.exitCode=1});
