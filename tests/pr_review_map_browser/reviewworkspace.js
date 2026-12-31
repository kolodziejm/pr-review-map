'use strict';
// Workspace routes retain context and keep personal review separate from technical readiness.
module.exports={
 name:'reviewworkspace',weight:2,needs:['chrome'],
 async run(t){
  const B=t.B,F="document.querySelector('#journey-frame').contentDocument";
  const ev=expr=>B.ev(expr.replaceAll('$F',F));
  const wait=async hash=>{
   for(let i=0;i<80;i++){
    try{if(await ev(`$F.location.hash===${JSON.stringify(hash)}&&!!$F.querySelector('#content h1')`))return true}catch{}
    await new Promise(r=>setTimeout(r,50));
   }return false;
  };
  await B.open(t.url(t.fixtures,'guided','stack-v2-reader.html'));
  await wait('#reader');
  const go=async hash=>{await ev(`$F.location.hash=${JSON.stringify(hash)}`);return wait(hash)};
  const click=async selector=>{await ev(`$F.querySelector(${JSON.stringify(selector)}).click()`);await new Promise(r=>setTimeout(r,120))};
  t.check('dashboard links each change and review areas',await ev(`$F.querySelectorAll('.ws-sidebar a[href^="#reader/change/"]').length===3&&
    ['#reader/reminders','#reader/decision','#reader/history'].every(h=>!!$F.querySelector('.ws-sidebar a[href="'+h+'"]'))`));
  await go('#reader/change/A');
  t.check('change exposes scoped scenarios, files and personal completion',await ev(`['#reader/scenarios/A','#reader/files/A'].every(h=>!!$F.querySelector('a[href="'+h+'"]'))&&!!$F.querySelector('[data-ws-complete="A"]')`));
  await click('[data-ws-complete="A"]');
  t.check('finishing review can be reversed independently',await ev(`$F.querySelector('[data-ws-complete="A"]').textContent.includes('Reopen')`));
  await click('[data-ws-complete="A"]');
  await go('#reader/scenarios/A');
  t.check('scenario list links to scoped scenario',await ev(`!!$F.querySelector('a[href^="#reader/scenario/A/"]')`));
  await click('a[href^="#reader/scenario/A/"]');
  t.check('scenario includes return and scoped findings',await ev(`!!$F.querySelector('[data-ws-back][href="#reader/scenarios/A"]')&&
   !!$F.querySelector('.ws-section a[href^="#reader/review/"]')`));
  const finding=await ev(`$F.querySelector('.ws-section a[href^="#reader/review/"]').getAttribute('href')`);
  await click('.ws-section a[href^="#reader/review/"]');await wait(finding);
  t.check('finding returns to the originating scenario',await ev(`$F.querySelector('[data-ws-back]').textContent.includes('Back to scenario')`));
  await click('[data-reader-decision="later"]');
  await go('#reader/reminders');
  t.check('saved reminder is removable',await ev(`!!$F.querySelector('[data-ws-restore]')`));
  await click('[data-ws-restore]');
  t.check('removed reminder leaves queue',await ev(`!$F.querySelector('[data-ws-restore]')`));
  await go(finding);await click('[data-reader-decision="dismissed"]');
  await go('#reader/history');
  t.check('dismissed finding can be restored in history',await ev(`!!$F.querySelector('[data-ws-restore]')&&!!$F.querySelector('h2')`));
  await click('[data-ws-restore]');
  t.check('restored finding leaves dismissed list',await ev(`!$F.querySelector('[data-ws-restore]')`));
  t.check('legacy guide fingerprint remains unchanged without choices',await ev(`$F.defaultView.eval(
    "(() => {const f=findings[0];return state.readerGuideFingerprints[f.id]===fingerprint([f.context,f.reviewGuide,f.verificationPlan,f.evidenceMethod,f.evidenceDetail,f.verify,f.why,f.type,f.kind,f.level,f.when])})()"
  )`));
  await go('#reader/files/A');
  t.check('guided file list is scoped to the selected PR',await ev(`(() => {
    const ids=[...$F.querySelectorAll('#fileList [data-file]')].map(b=>b.dataset.file);
    return ids.length>0&&ids.every(id=>$F.defaultView.eval('fileMap.get('+JSON.stringify(id)+').pr')==='A');
  })()`));
  const path=await ev(`$F.defaultView.eval("prFiles('A')[0].path")`);
  await ev(`(() => {const n=$F.querySelector('#filter'),s=$F.querySelector('#status');
    n.value=${JSON.stringify(path)};n.dispatchEvent(new ($F.defaultView.Event)('input',{bubbles:true}));
    s.value='unread';s.dispatchEvent(new ($F.defaultView.Event)('change',{bubbles:true}));return true})()`);
  await click('#fileList [data-file]');
  await click('[data-read]');
  await click('#close');
  t.check('file filters survive marking a file reviewed',await ev(`$F.querySelector('#filter').value===${JSON.stringify(path)}&&
    $F.querySelector('#status').value==='unread'&&!$F.querySelector('#fileList [data-file]')`));
  const setup="findings.forEach(f=>f.when='Follow-up');findings.push({...findings[0],id:'synthetic-decision'});"+
    "[['Product','added'],['Product','later'],['Risk','open'],['Product','open']].forEach(([type,status],i)=>{"+
    "const f=findings[i];f.file=findings[0].file;f.when='Before merge';f.type=type;f.kind=type==='Product'?'Decision':'Risk';readerItem(f).status=status"+
    "});state.readerPrCompleted[readerFindingPr(findings[0])]=true";
  await ev(`$F.defaultView.eval(${JSON.stringify(setup)});true`);
  await go('#reader');
  await ev(`$F.defaultView.eval('render(true)');true`);
  t.check('completed personal review leaves technical work visible',await ev(`
    $F.querySelector('.ws-lead').textContent.includes('1 decision')&&
    $F.querySelector('.ws-lead').textContent.includes('1 technical item')&&
    $F.querySelector('.ws-card-list').textContent.includes('My review complete')&&
    $F.defaultView.eval("wsRemaining(readerFindingPr(findings[0])).some(({f})=>!wsIsDecision(f))")`));
  await B.viewport(390,844,true);
  await go('#reader/change/A');
  t.check('mobile navigation and change fit viewport',await ev(`!!$F.querySelector('.ws-mobile-nav summary')&&$F.documentElement.scrollWidth<=$F.defaultView.innerWidth`));
  // Reload the same synthetic report with reordered answer choices. A saved
  // index must never silently select the new answer at that index.
  const replaceChoices=async reversed=>{
    await B.ev(`(() => {
      const frame=document.querySelector('#journey-frame');
      window.__workspaceSource ||= frame.srcdoc;
      const doc=new DOMParser().parseFromString(window.__workspaceSource,'text/html');
      const block=doc.querySelector('#data'),data=JSON.parse(block.textContent);
      const choices=[{label:'First answer',comment:'Use first answer'},{label:'Second answer',comment:'Use second answer'}];
      if(${reversed})choices.reverse();
      data.findings[0].workspace={question:'Which answer?',choices};
      block.textContent=JSON.stringify(data).replace(/</g,String.fromCharCode(92)+'u003c');
      frame.srcdoc='<!doctype html>'+doc.documentElement.outerHTML;
    })()`);
    for(let i=0;i<80;i++){
      try{if(await ev(`$F.defaultView.eval("findings[0].workspace?.choices?.[0]?.label")==='${reversed?'Second answer':'First answer'}'&&!!$F.querySelector('#content h1')`))return}
      catch{}
      await new Promise(r=>setTimeout(r,50));
    }
    throw Error('Synthetic choice report did not reload');
  };
  await replaceChoices(false);
  await go('#reader/review/0');
  await click('[data-reader-decision="choice0"]');
  t.check('selected answer is recorded before reload',await ev(`$F.defaultView.eval("readerItem(findings[0]).added.body")==='Use first answer'`));
  await replaceChoices(true);
  await go('#reader/review/0');
  t.check('changed choice order archives the old answer and reopens the finding',await ev(`$F.defaultView.eval(
    "readerItem(findings[0]).status==='open'&&state.staleNotes.some(n=>n.reason==='finding guide changed'&&n.edit==='Use first answer')"
  )`));
  t.noErrors('workspace has no uncaught errors');
 }
};
