const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const events = {}
const context = vm.createContext({
  assert, console, Map, Set,
  document: {addEventListener: (name, fn) => (events[name] ||= []).push(fn), querySelector: () => null, querySelectorAll: () => []},
  window: {addEventListener: () => {}}, matchMedia: () => ({matches:true}),
})
vm.runInContext(`
const peer=null, data={v2:{checks:[],verificationHistory:[]}}, state={readerItems:{},notes:{},decisions:{},included:{},edits:{},manual:{},alt:{}};
const findings=[{id:'f1',title:'Original',kind:'Decision',type:'Decision',when:'Before merge',pr:'479',file:'f',line:9,stories:[0],body:'Impact',recommendation:'Default recommendation',
workspace:{title:'Choose a policy <safe>',question:'Which policy?',consequence:'The user sees a changed result.',choices:[{label:'First',comment:'Use first.'},{label:'Second',comment:'Use second.'}]},
reviewGuide:{context:{shortTitle:'Short',goal:'Goal',usage:'Normal use',trigger:'When saved',evidence:'Code review',proof:'Read the handler',impact:'Impact',exampleTitle:'Example',example:[['Save','Visible']]},steps:['Save'],expected:'Visible'}}];
const files=[{id:'f',path:'src/file.ts',pr:'479'}],fileMap=new Map(files.map(f=>[f.id,f]));
const prs=[{id:'479',short:'Task',title:'Task'}],byPR=new Map(prs.map(p=>[p.id,p])),stories=[{title:'Scenario'}];
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rich=e,prReference=p=>e(p.id),readerFindingPr=f=>f.pr,readerPROrder=()=>prs,readerDiff=()=>'<a>Inspect code</a>',readerLink=(r,t)=>'<a>'+e(t)+'</a>',readerOpen=()=>'',readerWorkspaceBack=()=>'<a>Back</a>',prMarkdown=p=>'#'+p.id,wsURL=(kind,pr,i)=>'#reader/'+kind+'/'+pr+'/'+i,save=()=>{},render=()=>{};
`,context)
context.window.parent=context.window
for (const name of ['examples.js','reader-findings.js','reader-draft.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/journey',name),'utf8'),context,{filename:name})
vm.runInContext(`
let html=readerReview(0);
assert.match(html,/Choose a policy &lt;safe&gt;/);
assert.match(html,/Which policy\?/);
assert.match(html,/data-reader-decision="choice1"/);
assert.match(html,/Read the handler/);
assert.match(html,/Inspect code/);
assert.match(html,/Related scenarios/);
assert.ok(html.includes('href="#reader/scenario/479/0"'));
assert.doesNotMatch(html,/Findings by verification outcome|Verification history/);
findings[0].reviewGuide.context.exampleTitle='choose a policy <safe>!';
html=readerReview(0);
assert.ok(html.includes('<h2>Example</h2>'));
assert.doesNotMatch(html,/<h2>choose a policy/i);
assert.equal(readerSameHeading('Title.',' title! '),true);
readerChoose(findings[0],'choice0');
readerChoose(findings[0],'choice1');
assert.equal(readerReviewCount(),1);
assert.match(readerMarkdown(),/Use second/);
assert.doesNotMatch(readerMarkdown(),/Use first/);
readerItem(findings[0]).text.choice1='Edited decision';
readerChoose(findings[0],'explain');
assert.match(readerMarkdown(),/Explain simply/);
readerChoose(findings[0],'choice1');
assert.match(readerMarkdown(),/Edited decision/);
const counters=[{textContent:'stale'},{textContent:'stale'}];
document.querySelectorAll=()=>counters;
readerRefreshFinding(0);
assert.deepEqual(counters.map(x=>x.textContent),[1,1]);
readerItem(findings[0]).status='open';readerItem(findings[0]).added=null;
readerRefreshFinding(0);
assert.deepEqual(counters.map(x=>x.textContent),[0,0]);
readerChoose(findings[0],'choice1');
readerRefreshFinding(0);
assert.deepEqual(counters.map(x=>x.textContent),[1,1]);
`,context)
const click = events.click.find(fn=>String(fn).includes("action.startsWith('alt')"))
assert.ok(click)
click({target:{closest:()=>({dataset:{readerDecision:'later'},closest:()=>({dataset:{readerFinding:'0'}})})}})
vm.runInContext(`assert.equal(readerReviewCount(),0);assert.equal(readerItem(findings[0]).status,'later');`,context)
click({target:{closest:()=>({dataset:{readerDecision:'dismissed'},closest:()=>({dataset:{readerFinding:'0'}})})}})
vm.runInContext(`assert.equal(readerItem(findings[0]).status,'dismissed');`,context)
console.log('Guided detail and decision tests passed')
