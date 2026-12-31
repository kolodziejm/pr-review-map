/* Guided workspace. Views derive their groups from the report and the reviewer's saved choices. */
const wsEncode=x=>encodeURIComponent(String(x))
const wsDecode=x=>{try{return decodeURIComponent(x||'')}catch{return ''}}
const wsURL=(kind,...parts)=>'#reader/'+[kind,...parts.map(wsEncode)].join('/')
const wsLabel=p=>p?.short||p?.title||p?.name||p?.id||'Pull request'
const wsQty=(n,s,p=s+'s')=>n+' '+(n===1?s:p)
const wsPr=f=>byPR.get(readerFindingPr(f))
const wsStageOrder=['Before merge','Before deployment','Before rollout','Follow-up']
const wsStageName=s=>s||'Follow-up'
const wsStageIcon=s=>({'Before merge':'branch','Before deployment':'layers2','Before rollout':'card','Follow-up':'clock'})[s]||'clock'
const wsStageRank=s=>wsStageOrder.includes(s)?wsStageOrder.indexOf(s):wsStageOrder.length
const wsWhen=f=>wsStageName(f.when)
const wsIsDecision=f=>f.type==='Product'||readerRecord(f)?.outcome==='decision'||f.kind==='Decision'
const wsTitle=f=>f.workspace?.title||f.reviewGuide?.context?.shortTitle||f.title
const wsQuestion=f=>f.workspace?.question||f.reviewGuide?.question||wsTitle(f)
const wsImpact=f=>f.workspace?.consequence||f.reviewGuide?.context?.impact||f.body||f.context||''
const wsTopic=f=>f.workspace?.topic||f.topic||f.category||stories[(f.stories||[])[0]]?.short||stories[(f.stories||[])[0]]?.title||fileMap.get(f.file)?.layer||'Other technical work'
const wsActive=()=>findings.map((f,i)=>({f,i})).filter(({f})=>readerActive(f))
const wsRows=(id,stage,topic)=>wsActive().filter(({f})=>readerFindingPr(f)===id&&(!stage||wsWhen(f)===stage)&&(!topic||wsTopic(f)===topic))
const wsStages=id=>[...new Set(wsRows(id).map(({f})=>wsWhen(f)))].sort((a,b)=>wsStageRank(a)-wsStageRank(b))
const wsTopics=rows=>[...new Set(rows.filter(({f})=>!wsIsDecision(f)).map(({f})=>wsTopic(f)))]
const wsTitleStage=(id,stage)=>wsRows(id,stage).find(({f})=>f.workspace?.stageLabel)?.f.workspace.stageLabel||stage
const wsPending=({f})=>!['dismissed'].includes(readerItem(f).status)
const wsPersonal=()=>state.readerPrCompleted||(state.readerPrCompleted=Object.create(null))
const wsFinished=id=>!!wsPersonal()[id]
const wsRemaining=id=>wsRows(id,'Before merge').filter(wsPending)
const wsStatus=f=>({open:'To review',added:'In My review',later:'Saved for later',dismissed:'Dismissed'})[readerItem(f).status]||'To review'
const wsIcon=name=>icon(({now:'home',reminders:'bell',review:'note',history:'clock',change:'branch',stage:'layers2',topic:'layers2',decision:'chat',file:'file',story:'book',goal:'compass',merge:'branch',deploy:'layers',rollout:'card',follow:'clock',next:'right',back:'back',check:'check',search:'search',folder:'layers2'})[name]||name in paths&&name||'file')
const wsLink=(url,label,cls='ws-link')=>'<a class="'+cls+'" href="'+e(url)+'">'+label+'</a>'
const wsBackLink=(url,label)=>'<a class="ws-back" data-ws-back href="'+e(url)+'">'+wsIcon('back')+e(label)+'</a>'
const wsOrigins=new Map(),wsScroll=new Map()
let wsLastHash=location.hash||'#reader',wsPendingRestore=null
function readerWorkspaceBack(f){
 const current=location.hash,origin=wsOrigins.get(current),id=readerFindingPr(f)
 if(origin?.hash&&origin.hash!==current){
   const label=origin.kind==='scenario'||origin.kind==='story'?'Back to scenario':origin.kind==='topic'?'Back to category':origin.kind==='stage'?'Back to stage':origin.kind==='reminders'?'Back to reminders':origin.kind==='history'?'Back to history':origin.kind==='review'?'Back to findings':origin.kind==='reader'?'Back to dashboard':'Back to change'
   return wsBackLink(origin.hash,label)
 }
 return wsBackLink(id?wsURL('change',id):'#reader','Back to change')
}
document.addEventListener('click',ev=>{
 const a=ev.target.closest('a[href^="#reader"]')
 if(!a||ev.defaultPrevented||ev.metaKey||ev.ctrlKey||ev.shiftKey||ev.altKey)return
 const dest=a.getAttribute('href'),from=location.hash||'#reader'
 if(!dest||dest===from)return
 wsScroll.set(from,window.scrollY)
 if(a.hasAttribute('data-ws-back'))wsPendingRestore=dest
 else{
  const kind=from.split('/')[1]||'reader'
  wsOrigins.set(dest,{hash:from,kind})
  wsPendingRestore=null
 }
},true)
window.addEventListener('hashchange',()=>{
 const next=location.hash,origin=wsOrigins.get(wsLastHash)
 if(wsPendingRestore===next||origin?.hash===next){
   const y=wsScroll.get(next)||0
   requestAnimationFrame(()=>window.scrollTo(0,y))
 }
 wsPendingRestore=null;wsLastHash=next
})
function wsSideLink(url,label,glyph,active,count){
 return '<a href="'+e(url)+'" class="ws-side-link" '+(active?'aria-current="page"':'')+'>'+wsIcon(glyph)+'<span>'+e(label)+'</span>'+(count===undefined?'':'<small>'+count+'</small>')+'</a>'
}
function readerWorkspaceSidebar(){
 const route=location.hash||'#reader',parts=route.split('/'),kind=parts[1]||'reader',id=wsDecode(parts[2])
 const later=wsActive().filter(({f})=>readerItem(f).status==='later').length
 const entries=[['#reader','Now','now',kind==='reader'],[wsURL('reminders'),'Reminders','reminders',kind==='reminders',later],
  [wsURL('decision'),'My review','review',kind==='decision',readerReviewCount()],[wsURL('history'),'History','history',kind==='history']]
 const activeId=['change','stage','topic','goal','scenarios','scenario','files'].includes(kind)?id:kind==='review'&&findings[Number(id)]?readerFindingPr(findings[Number(id)]):kind==='story'?data.v2?.reader?.chapters?.find(c=>c.story===Number(id))?.pr:null
 const nav='<nav aria-label="My workspace">'+entries.map(a=>wsSideLink(...a)).join('')+
 '<div class="ws-side-heading">Changes</div>'+readerPROrder().map(p=>wsSideLink(wsURL('change',p.id),wsLabel(p),'change',activeId===p.id)).join('')+'</nav>'
 return '<aside class="ws-sidebar" aria-label="Workspace navigation"><div class="ws-brand">'+icon('logo')+'<b>Review map</b></div>'+nav+'</aside>'+
 '<details class="ws-mobile-nav"><summary>'+icon('menu')+' Review map · Navigation</summary>'+nav+'</details>'
}
function readerWorkspaceHeader(){
 const [,kind,id]=location.hash.split('/'),p=byPR.get(wsDecode(id)),label=kind==='reader'||!kind?'Now':
  kind==='reminders'?'Reminders':kind==='decision'?'My review':kind==='history'?'History':p?wsLabel(p):
  kind==='review'&&findings[Number(id)]?'Finding':kind==='story'?'Scenario':'Review'
 return '<header class="ws-top"><div class="ws-crumb">'+wsLink('#reader','Workspace','ws-crumb-link')+wsIcon('next')+'<span>'+e(label)+'</span></div>'+
 '<div class="ws-tools"><button id="search" aria-label="Search">'+icon('search')+'<span>Search</span></button><button id="theme" class="square" aria-label="Toggle dark mode">'+icon(state.dark?'sun':'moon')+'</button></div></header>'
}
function wsRow(url,title,subtitle,glyph='file',trailing=''){
 return '<a class="ws-row" href="'+e(url)+'"><span class="ws-row-icon">'+wsIcon(glyph)+'</span><span class="ws-row-copy"><strong>'+e(title)+'</strong>'+(subtitle?'<small>'+e(subtitle)+'</small>':'')+'</span>'+(trailing?'<span class="ws-row-meta">'+e(trailing)+'</span>':'')+wsIcon('next')+'</a>'
}
function wsSection(title,body,desc=''){
 return '<section class="ws-section"><h2>'+e(title)+'</h2>'+(desc?'<p class="ws-sub">'+e(desc)+'</p>':'')+body+'</section>'
}
function wsFindingRow({f,i},mode='title'){
 const label=mode==='question'?wsQuestion(f):wsTitle(f)
 return wsRow(wsURL('review',i),label,readerItem(f).status==='open'?'':wsStatus(f),wsIsDecision(f)?'decision':'file')
}
function wsCounts(rows){
 const d=rows.filter(({f})=>wsIsDecision(f)).length,t=rows.length-d
 return [d?wsQty(d,'decision'):null,t?wsQty(t,'technical item'):null].filter(Boolean).join(' · ')||'No open items'
}
function wsHero(row,context=''){
 if(!row)return ''
 const {f,i}=row
 return '<section class="ws-hero"><div class="ws-eyebrow">'+e(context||'Before merge')+(row.p?' · '+prReference(row.p):'')+'</div><h2>'+e(wsIsDecision(f)?wsQuestion(f):wsTitle(f))+'</h2>'+
 (wsImpact(f)?'<p>'+rich(wsImpact(f))+'</p>':'')+'<div class="ws-hero-actions">'+
 wsLink(wsURL('review',i),'Review finding '+wsIcon('next'),'ws-primary')+
 '<span class="ws-status">'+e(wsStatus(f))+'</span></div></section>'
}
function readerWorkspaceNow(){
 const all=readerPROrder(),merge=all.flatMap(p=>wsRemaining(p.id).map(r=>({...r,p})))
 const decisions=merge.filter(({f})=>wsIsDecision(f)&&readerItem(f).status==='open'),first=decisions[0]
 const technical=merge.filter(({f})=>!wsIsDecision(f))
 const cards=all.filter(p=>wsRemaining(p.id).length).map(p=>{
   const rows=wsRemaining(p.id),first=rows.find(({f})=>wsIsDecision(f))||rows[0]
   return '<div class="ws-change-row"><div><h3>'+e(wsLabel(p))+'</h3><div class="ws-pr-meta">'+prReference(p)+' · '+e(wsCounts(rows))+(wsFinished(p.id)?' · My review complete':'')+'</div>'+
   (first&&rows.length===1&&first.i!==decisions[0]?.i?wsLink(wsURL('review',first.i),e(wsIsDecision(first.f)?wsQuestion(first.f):wsTitle(first.f)),'ws-inline'):'')+'</div>'+wsLink(wsURL('change',p.id),'Open change '+wsIcon('next'),'ws-secondary')+'</div>'
 }).join('')
 return '<div class="ws-page"><h1>Now</h1><p class="ws-lead">'+e(wsQty(decisions.length,'decision')+' for you · '+wsQty(technical.length,'technical item')+' before merge')+'</p>'+
 (first?wsHero(first,'Next decision'):'')+
 wsSection('Changes before merge',cards?'<div class="ws-card-list">'+cards+'</div>':'<p class="ws-sub">No open items before merge. Check later stages in each change.</p>')+
 (prs.length>1&&data.v2?.reader?.relations?.length?readerRelations():'')+
 '<p class="ws-footnote">Finishing your review does not approve a merge or deployment.</p></div>'
}
function readerWorkspaceChange(p){
 const id=p.id,merge=wsRows(id,'Before merge'),later=wsStages(id).filter(s=>s!=='Before merge')
 const hero=merge.filter(wsPending).find(({f})=>wsIsDecision(f))||merge.filter(wsPending)[0]
 const extra=merge.filter(r=>wsPending(r)&&r!==hero)
 const stageRows=later.map(s=>{
   const rows=wsRows(id,s).filter(wsPending)
   if(!rows.length)return ''
   const url=rows.length===1?wsURL('review',rows[0].i):wsURL('stage',id,s)
   return wsRow(url,wsTitleStage(id,s),wsCounts(rows)+(rows.length===1?' · '+wsTitle(rows[0].f):''),wsStageIcon(s))
 }).join('')
 const intent=p.intent||{},goal=intent.goal||p.goal||p.summary||p.description||p.title
 const scenarios=wsScenarios(id),files=prFiles(id)
 return '<div class="ws-page">'+wsBackLink('#reader','Back to dashboard')+'<div class="ws-eyebrow">Change</div><h1>'+e(wsLabel(p))+'</h1>'+
 (goal?'<p class="ws-lead">'+rich(goal)+'</p>':'')+
 '<div class="ws-actions">'+prReference(p)+(scenarios.length?wsLink(wsURL('scenarios',id),wsIcon('story')+'Scenarios · '+scenarios.length,'ws-secondary'):'')+
 wsLink(wsURL('files',id),wsIcon('file')+'Changed files · '+files.length,'ws-secondary')+'</div>'+
 (hero?wsHero(hero):wsSection('Before merge','<p class="ws-sub">No open findings before merge.</p>'))+
 (extra.length?wsSection('Other items before merge',extra.map(r=>wsFindingRow(r,wsIsDecision(r.f)?'question':'title')).join('')):'')+
 (stageRows?wsSection('Later stages',stageRows,'Merging the PR does not approve later stages.'):'')+
 wsSection('About this change',wsRow(wsURL('goal',id),'Goal and code','What changes and where it is implemented','goal')+wsRow(wsURL('findings',id),'All findings',wsQty(wsRows(id).length,'finding'),'decision'))+
 (wsRows(id).some(({f})=>readerItem(f).status==='dismissed')?wsSection('Dismissed',wsRow(wsURL('dismissed',id),'Dismissed findings','Restore an item if you want to review it again','history')):'')+
 wsSection('My review','<p class="ws-sub">'+(wsFinished(id)?'Your review is complete. Technical work remains independent.':'Technical items remain open when you finish your own review.')+'</p>'+
 '<button type="button" class="ws-secondary" data-ws-complete="'+e(id)+'">'+(wsFinished(id)?'Reopen my review':'Finish my review')+'</button>')+'</div>'
}
function readerWorkspaceStage(id,stage,topic){
 const p=byPR.get(id)
 if(!p)return readerWorkspaceNow()
 const rows=wsRows(id,stage,topic).filter(wsPending),decisions=rows.filter(({f})=>wsIsDecision(f)),technical=rows.filter(({f})=>!wsIsDecision(f))
 const topics=wsTopics(rows),title=topic||wsTitleStage(id,stage)
 const body=topic?technical.map(r=>wsFindingRow(r)).join(''):
  (decisions.length?wsSection('Decisions · '+decisions.length,decisions.map(r=>wsFindingRow(r,'question')).join('')):'')+
  (technical.length?wsSection('Technical items · '+technical.length,topics.map(t=>{
   const n=technical.filter(({f})=>wsTopic(f)===t).length
   return wsRow(wsURL('topic',id,stage,t),t,wsQty(n,'technical item'),'folder')
  }).join('')):'')
 return '<div class="ws-page">'+wsBackLink(topic?wsURL('stage',id,stage):wsURL('change',id),topic?'Back to stage':'Back to change')+
 '<div class="ws-eyebrow">'+e(wsLabel(p))+' · '+prReference(p)+'</div><h1>'+e(title)+'</h1>'+
 (body||'<p class="ws-sub">No open items in this stage.</p>')+'</div>'
}
function wsScenarios(id){return (data.v2?.reader?.chapters||[]).filter(c=>stories[c.story]&&(c.pr===id||scope(c.story,id).length))}
function readerWorkspaceScenarios(id){
 const p=byPR.get(id);if(!p)return readerWorkspaceNow()
 return '<div class="ws-page">'+wsBackLink(wsURL('change',id),'Back to change')+'<div class="ws-eyebrow">'+prReference(p)+'</div><h1>Scenarios</h1>'+
 wsScenarios(id).map(c=>wsRow(wsURL('scenario',id,c.story),stories[c.story].short||stories[c.story].title,'','story')).join('')+'</div>'
}
function readerWorkspaceGoal(id){
 const p=byPR.get(id);if(!p)return readerWorkspaceNow()
 const d=p.intent||p
 return '<div class="ws-page">'+wsBackLink(wsURL('change',id),'Back to change')+'<div class="ws-eyebrow">'+prReference(p)+'</div><h1>Goal and code</h1>'+
 '<p class="ws-lead">'+rich(d.goal||d.description||p.summary||p.title||'')+'</p>'+
 (d.evidence?wsSection('What the patch shows','<p>'+rich(d.evidence)+'</p>'):'')+
 (d.layers?.length?wsSection('Code areas',layerCards(d)):'')+
 wsSection('Explore',wsRow(wsURL('files',id),'Changed files',wsQty(prFiles(id).length,'file'),'file')+
 (wsScenarios(id).length?wsRow(wsURL('scenarios',id),'Scenarios',wsQty(wsScenarios(id).length,'scenario'),'story'):''))+'</div>'
}
function wsQueueRow(r,dismissed){return '<div class="ws-queue-row">'+wsFindingRow(r)+'<button type="button" class="ws-secondary" data-ws-restore="'+r.i+'">'+(dismissed?'Restore finding':'Remove reminder')+'</button></div>'}
function readerWorkspaceReminders(dismissed=false,id){
 const rows=wsActive().filter(({f})=>readerItem(f).status===(dismissed?'dismissed':'later')&&(!id||readerFindingPr(f)===id))
 return '<div class="ws-page">'+(id?wsBackLink(wsURL('change',id),'Back to change'):'')+
 '<h1 tabindex="-1">' +(dismissed?'Dismissed findings':'Reminders')+'</h1><p class="ws-sub">'+
 (dismissed?'Dismissed findings remain available to restore.':'Saved for later in this review. These items stay out of My review.')+'</p>'+
 (rows.length?rows.map(r=>wsQueueRow(r,dismissed)).join(''):'<p class="ws-sub">Nothing saved here yet.</p>')+
 (dismissed?'<p class="ws-footnote">Open a finding and clear its decision to restore it.</p>':'')+'</div>'
}
function wsDate(value){const d=new Date(value);return value&&Number.isFinite(d.getTime())?d.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):''}
function readerWorkspaceHistory(){
 let related=[]
 try{related=window.parent!==window?window.parent.reviewStore?.relatedReviews?.()||[]:[]}catch{}
 const links=related.map(r=>'<div class="ws-history-row"><strong>'+e(r.title)+'</strong><small>'+e(wsDate(r.updatedAt||r.createdAt))+'</small>'+
 (typeof r.reviewUrl==='string'&&/^\/reviews\/[a-f0-9]+$/.test(r.reviewUrl)?'<a href="'+e(r.reviewUrl)+'" target="_top">Open snapshot '+wsIcon('next')+'</a>':'')+'</div>').join('')
 const dismissed=wsActive().filter(({f})=>readerItem(f).status==='dismissed')
 return '<div class="ws-page"><h1>History</h1>'+wsSection('Related snapshots',links||'<p class="ws-sub">No related snapshots available in this view.</p>',
 'Each snapshot keeps its own review decisions and evidence.')+
 wsSection('Dismissed findings',dismissed.length?dismissed.map(r=>wsQueueRow(r,true)).join(''):'<p class="ws-sub">No dismissed findings in this snapshot.</p>')+
 wsSection('Verification history',readerVerificationSummary()+readerVerificationHistory())+'</div>'
}
function readerWorkspaceFindings(id){
 const list=wsActive().filter(({f})=>!id||readerFindingPr(f)===id)
 return '<div class="ws-page"><h1>Findings</h1><p class="ws-sub">Findings are grouped by pull request and stage.</p>'+
 readerPROrder().filter(p=>!id||p.id===id).map(p=>{
   const rows=list.filter(({f})=>readerFindingPr(f)===p.id)
   if(!rows.length)return ''
   return wsSection(wsLabel(p),wsStages(p.id).map(stage=>{
     const items=rows.filter(({f})=>wsWhen(f)===stage)
     return '<h3 class="ws-list-heading">'+e(stage)+'</h3>'+items.map(r=>wsFindingRow(r,wsIsDecision(r.f)?'question':'title')).join('')
   }).join(''))
 }).join('')+(list.length?'':'<p class="ws-sub">No findings in this view.</p>')+'</div>'
}
function readerWorkspacePage(kind,parts){
 const id=wsDecode(parts[2]),stage=wsDecode(parts[3]),topic=wsDecode(parts[4]),p=byPR.get(id)
 if(kind==='findings')return readerWorkspaceFindings(p?.id)
 if(kind==='change'&&p)return readerWorkspaceChange(p)
 if(kind==='stage'&&p)return readerWorkspaceStage(id,stage)
 if(kind==='topic'&&p)return readerWorkspaceStage(id,stage,topic)
 if(kind==='scenarios'&&p)return readerWorkspaceScenarios(id)
 if(kind==='scenario'&&p&&stories[Number(parts[3])]&&wsScenarios(id).some(c=>c.story===Number(parts[3])))return readerStory(Number(parts[3]),id)
 if(kind==='goal'&&p)return readerWorkspaceGoal(id)
 if(kind==='files'&&p)return '<div class="ws-page">'+wsBackLink(wsURL('change',id),'Back to change')+filesPage(id,true)+'</div>'
 if(kind==='reminders')return readerWorkspaceReminders()
 if(kind==='dismissed')return readerWorkspaceReminders(true,p?id:undefined)
 if(kind==='history')return readerWorkspaceHistory()
 return readerWorkspaceNow()
}
document.addEventListener('click',ev=>{
 const b=ev.target.closest('[data-ws-complete]')
 if(!b)return
 const id=b.dataset.wsComplete
 if(!byPR.has(id))return
 if(wsFinished(id))delete wsPersonal()[id];else wsPersonal()[id]=true
 save();render(true)
 document.querySelector('[data-ws-complete]')?.focus({preventScroll:true})
})

document.addEventListener('click',ev=>{
 const b=ev.target.closest('[data-ws-restore]')
 if(!b)return
 const f=findings[Number(b.dataset.wsRestore)]
 if(!f)return
 const item=readerItem(f)
 if(!['later','dismissed'].includes(item.status))return
 item.status='open';item.added=null;delete item.mode
 save();render(true)
 document.querySelector('.ws-page h1')?.focus({preventScroll:true})
})
