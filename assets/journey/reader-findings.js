/* Guided findings keep public comment text separate from private notes. */
const readerFindingGlyph = k => {
  const paths = {
    later:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3M12 15v2"/>',
    added:'<path d="M5 5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 3V7a2 2 0 0 1 1-2z"/><path d="m9 12 2 2 5-5"/>',
    dismissed:'<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>',
    open:'<circle cx="12" cy="12" r="6"/>',
    arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
    down:'<path d="m6 9 6 6 6-6"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    check:'<path d="m5 12 4 4 10-10"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.4"/>',
    explain:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.4"/>',
    fix:'<path d="M15 5 19 9M3 21l5-1 13-13a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16z"/>',
    question:'<path d="M8 9a4 4 0 1 1 5 4l-1 1v1m0 3v.2"/><circle cx="12" cy="12" r="10"/>'
  }
  return '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+paths[k]+'</svg>'
}

function readerGuide(f){
 const g=f.reviewGuide||{},plan=f.verificationPlan||{}
 const alternatives=Array.isArray(g.alternativeRequests)?g.alternativeRequests:[]
 const steps=Array.isArray(plan.steps)&&plan.steps.length?plan.steps:
   Array.isArray(g.steps)&&g.steps.length?g.steps:f.verify?[f.verify]:[]
 const question=g.question||(peer&&f.comment?f.comment:'Could we verify this behavior? '+(f.verify||f.title))
 const request=g.request||(peer&&f.comment?f.comment:f.recommendation||'')
 return {question,request,steps,expected:plan.expected||g.expected||'',status:plan.evidence||g.status||f.evidenceMethod||'Evidence method not recorded',
   surface:plan.surface,setup:plan.setup,limit:plan.limit,alternatives,timeline:g.timeline}
}
function readerItem(f){
 if(state.readerItems[f.id]){const item=state.readerItems[f.id];item.text ||= {};return item}
 const item={status:'open',text:{},added:null,note:state.notes[f.id]||''}
 // Import explicit legacy selections only. Unselected edits remain private.
 const choice=state.decisions[f.id]
 if(peer&&!state.included[f.id]&&typeof state.edits[f.id]==='string'&&state.edits[f.id].trim())
   item.recovered={question:state.edits[f.id]}
 if(peer&&state.included[f.id]){
   const body=state.edits[f.id]??f.comment??''
   if(body.trim()){item.mode='question';item.text.question=body;item.added={mode:'question',body:body.trim()};item.status='added'}
 }else if(!peer&&choice){
   if(choice==='defer'||choice==='dismiss')item.status=choice==='defer'?'later':'dismissed'
   else{
     const mode=choice==='alternative'?'alt'+(state.alt[f.id]||0):choice==='accept'?'fix':choice==='question'?'question':null
     const g=readerGuide(f),body=mode==='fix'?g.request:mode==='question'?g.question:mode?.startsWith('alt')?(g.alternatives[Number(mode.slice(3))]||f.alternatives?.[Number(mode.slice(3))]?.action||''):''
     if(mode&&body?.trim()){item.mode=mode;item.text[mode]=body;item.added={mode,body:body.trim()};item.status='added'}
   }
 }
 state.readerItems[f.id]=item
 return item
}
function readerIncluded(f){
 const item=readerItem(f)
 return readerActive(f)&&item.status==='added'&&typeof item.added?.body==='string'&&!!item.added.body.trim()
}
function readerText(f,mode){
 const item=readerItem(f),g=readerGuide(f)
 if(item.text[mode]!==undefined)return item.text[mode]
 if(mode==='question')return g.question||''
 if(mode==='fix')return g.request||''
 if(/^choice\d+$/.test(mode))return f.workspace?.choices?.[Number(mode.slice(6))]?.comment||''
 if(mode==='explain')return 'I don’t understand this finding yet. Please explain it in plain language using one concrete example. Show the input, the action, the expected result and the actual or possible result, and why it matters. Explain only for now and wait for my decision.'
 const i=Number(mode.slice(3))
 return g.alternatives[i]||f.alternatives?.[i]?.action||''
}
function readerChoose(f,mode){
 const item=readerItem(f),body=readerText(f,mode)
 item.text ||= {};item.text[mode]=body;item.mode=mode
 item.status=body.trim()?'added':'open'
 item.added=body.trim()?{mode,body:body.trim()}:null
}
// The verification ledger is authoritative when supplied. Excluded candidates
// remain available in history, but can never enter the review draft.
function readerLedger(){return Array.isArray(data.v2?.verificationHistory)?data.v2.verificationHistory:null}
function readerRecord(f){return readerLedger()?.find(r=>r.id===f.id)}
function readerActive(f){return !['ruled-out','duplicate'].includes(readerRecord(f)?.outcome)}
const readerOutcomeNames={confirmed:'Confirmed issue','pre-existing':'Pre-existing',decision:'Decision needed',
 inconclusive:'Inconclusive',blocked:'Blocked · Unable to verify','ruled-out':'Ruled out',duplicate:'Duplicate'}
function readerVerificationSummary(){
 const ledger=readerLedger()
 if(!ledger)return ''
 const counts=['confirmed','pre-existing','decision','inconclusive','blocked'].map(key=>{
   const n=ledger.filter(r=>r.outcome===key&&findings.some(f=>f.id===r.id)).length
   const label={confirmed:n===1?'Confirmed issue':'Confirmed issues','pre-existing':n===1?'Pre-existing issue':'Pre-existing issues',decision:n===1?'Decision needed':'Decisions needed',inconclusive:'Inconclusive',blocked:'Blocked · Unable to verify'}[key]
   return '<div class="vr-total vr-'+key+'"><strong>'+n+'</strong><span>'+label+'</span></div>'
 }).join('')
 return '<section class="vr-summary" aria-label="Verification outcomes"><h2>Findings by verification outcome</h2><div class="vr-totals">'+counts+'</div></section>'
}
function readerRecordDetails(r,compact=false){
 return '<dl class="vr-details">'+[[compact?'': 'Method',compact?'':r.method],['Evidence',r.evidence],['Reviewed revision',r.head],['Base revision',r.base],['Comparison',r.comparison],['Next step',r.next]].filter(([,v])=>v).map(([k,v])=>'<div><dt>'+e(k)+'</dt><dd>'+e(v)+'</dd></div>').join('')+'</dl>'
}
function readerVerificationResult(f){
 const r=readerRecord(f)
 if(!r)return ''
 return '<section class="vr-result" aria-label="Verification result"><h2><span class="vr-badge vr-'+e(r.outcome)+'">'+e(readerOutcomeNames[r.outcome]||r.outcome)+'</span></h2>'+readerRecordDetails(r,true)+'</section>'
}
function readerVerificationHistory(){
 const rows=readerLedger()?.filter(r=>['ruled-out','duplicate'].includes(r.outcome))||[]
 if(!rows.length)return ''
 return '<details class="vr-history"><summary>Verification history · '+rows.length+' excluded '+(rows.length===1?'candidate':'candidates')+'</summary>'+
 '<p>These candidates are excluded from active findings and My review.</p>'+rows.map(r=>{
   const original=findings.findIndex(f=>f.id===r.duplicateOf&&readerActive(f))
   return '<details class="vr-history-row"><summary><span class="vr-badge">'+e(readerOutcomeNames[r.outcome]||r.outcome)+'</span> '+e(r.title)+'</summary>'+
    (byPR.has(r.pr)?'<p>'+prReference(byPR.get(r.pr))+'</p>':'')+readerRecordDetails(r)+(r.duplicateOf?'<p>Original: '+(original>=0?'<a href="#reader/review/'+original+'">'+e(findings[original].title)+'</a>':e(r.duplicateOf))+'</p>':'')+'</details>'
 }).join('')+'</details>'
}
function readerFindingOrder(){
 const rank=f=>f.kind==='Risk'?({High:0,Medium:1,Low:2}[f.level]??3):4
 return readerPROrder().flatMap(p=>findings.map((item,i)=>({item,i})).filter(({item})=>readerActive(item)&&readerFindingPr(item)===p.id)
   .sort((a,b)=>rank(a.item)-rank(b.item)||a.i-b.i))
}
function readerDecisionButton(mode,label,glyph,active){
 return '<button type="button" class="reader-choice" data-reader-decision="'+e(mode)+'" aria-pressed="'+active+'">'+readerIcon(glyph)+'<span>'+e(label)+'</span></button>'
}
// Optional author-supplied context. Invalid or older guides use the original view.
function readerFindingContext(f){
 const c=f?.reviewGuide?.context
 const fields=['shortTitle','goal','usage','trigger','evidence','proof','impact']
 const pair=a=>Array.isArray(a)&&a.length===2&&a.every(x=>typeof x==='string')
 if(!c||!fields.every(k=>typeof c[k]==='string'&&c[k].trim())||
    !['Normal use','Occasional use','Edge case'].includes(c.usage)||
    !Array.isArray(c.example)||!c.example.length||!c.example.every(pair)||
    (c.choices!==undefined&&(!Array.isArray(c.choices)||!c.choices.every(pair))))return null
 return c
}
function readerContextMark(kind){
 const paths={
  common:'M3 12h18m-6-6 6 6-6 6',
  unusual:'M3 7h3c6 0 6 10 12 10h3m-4-4 4 4-4 4M3 17h3c2 0 3-1 4-2m4-6c1-1 2-2 4-2h3m-4-4 4 4-4 4',
  edge:'M6 20V4m0 12c0-6 12-3 12-9V4m-3 3 3-3 3 3M3 7l3-3 3 3',
  lab:'M9 3h6m-5 0v7l-6 9a1.4 1.4 0 0 0 1.3 2h13.4a1.4 1.4 0 0 0 1.3-2l-6-9V3M7 15h10',
  code:'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  check:'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l3 3 5-6',
  flag:'M5 21V4c4-3 10 3 15 0v10c-5 3-11-3-15 0'
 }
 return '<svg class="ctx-icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[kind]+'"/></svg>'
}
// A sequence reads from top to bottom. Choice comparisons remain separate from
// the editable answer that the reviewer can include in My review.
function readerContextIntro(f,c){
 const trigger=c?.trigger||f.context
 const impact=f.workspace?.consequence||c?.impact||f.body
 const additional=[c?.impact,f.body].filter((v,i,a)=>typeof v==='string'&&v.trim()&&v!==impact&&v!==trigger&&a.indexOf(v)===i)
 const choices=c?.choices?.length?'<section class="reader-comparison"><h3>Compare the options</h3><dl class="ctx-settings">'+c.choices.map(([name,meaning])=>'<div><dt>'+e(name)+'</dt><dd>'+e(meaning)+'</dd></div>').join('')+'</dl></section>':''
 const rows=Array.isArray(c?.example)?c.example.filter(a=>Array.isArray(a)&&a.length===2):[]
 const exampleTitle=readerSameHeading(c?.exampleTitle,f.workspace?.title||f.title)?'Example':c?.exampleTitle||'Concrete example'
 const example=rows.length?'<section class="ctx-case reader-case"><h2>'+e(exampleTitle)+'</h2><ol>'+rows.map(([action,result],i)=>'<li><span class="ctx-num" aria-hidden="true">'+(i+1)+'</span><div><div class="ctx-action">'+e(action)+'</div><div class="ctx-result">'+e(result)+'</div></div></li>').join('')+'</ol></section>':''
 return '<div class="reader-case-intro">'+(c?.goal?'<p class="ctx-goal">'+e(c.goal)+'</p>':'')+
   '<section class="reader-consequence"><h2>What could happen</h2>'+(trigger?'<p>'+rich(trigger)+'</p>':'')+
   (impact?'<p><b>Impact</b> · '+rich(impact)+'</p>':'')+additional.map(v=>'<p>'+rich(v)+'</p>').join('')+'</section>'+example+choices+'</div>'
}
function readerScope(f){
 const g=readerGuide(f),c=f.reviewGuide?.context||{},record=readerRecord(f)
 const label=record?readerOutcomeNames[record.outcome]||record.outcome:c.evidence||g.status
 const proof=record?.evidence||c.proof||f.evidenceDetail
 const limit=g.limit
 return '<section class="reader-scope"><h2>What was checked</h2>'+
   (label?'<p class="reader-scope-label">'+e(label)+'</p>':'')+
   (!record&&g.status&&g.status!==label?'<p>'+rich(g.status)+'</p>':'')+
   (proof?'<p>'+rich(proof)+'</p>':'')+
   (limit?'<p><b>Limits</b> · '+rich(limit)+'</p>':'')+
   (record?'<details class="reader-scope-more"><summary>Verification evidence and revisions</summary>'+readerRecordDetails(record,true)+'</details>':'')+
   (readerFindingContext(f)?'<details class="reader-context-more"><summary>Explain evidence labels</summary>'+readerDetailLabels(f)+'</details>':'')+
   (readerFindingContext(f)?'':'<div class="lab-source">'+readerDiff(f,'Inspect code · '+(fileMap.get(f.file)?.path||f.file).split('/').pop()+':'+f.line)+'</div>')+'</section>'
}
// Evidence describes the scope of a check, never the severity or frequency of a risk.
function readerFindingLabels(f){
 const c=f.reviewGuide?.context||{}, checks=(data.v2.checks||[]).filter(x=>x.findingId===f.id)
 const failed=checks.find(x=>x.status==='failed'&&!/simulat/i.test(x.method||''))||checks.find(x=>x.status==='failed')
 const passed=!failed&&checks.find(x=>x.status==='passed')
 const simulated=failed&&/simulat/i.test(failed.method||'')
 const usage=['Normal use','Occasional use','Edge case'].includes(c.usage)?c.usage:'Usage not assessed'
 const method=String(c.evidence||f.evidenceMethod||checks[0]?.method||'')
 const code=/^(?:phone |static |database )?code review(?: · existing risk)?$/i.test(method)||/^(?:static inspection|code inspection)$/i.test(method)
 const sim=/simulat/i.test(method),codeAndTests=/code and test/i.test(method)
 const record=readerRecord(f)
 const label=record?readerOutcomeNames[record.outcome]||record.outcome:simulated?'Reproduced in simulation · App unverified':
   failed?'Check failed · Scope limited':
   passed&&/simulat/i.test(passed.method||'')?'Simulation passed · Scope limited':
   passed?'Check passed · Scope limited':
   codeAndTests?'Code and tests inspected':
   code?(f.kind==='Risk'?'Potential issue · Code inspection only':'Code inspection only'):
   sim?'Simulation only · App unverified':
   method||'Evidence not recorded'
 const usageHelp=usage==='Normal use'?'An everyday action can trigger this. Frequency is estimated from the workflow.':
   usage==='Occasional use'?'This is an expected action that people might take from time to time. Frequency is estimated.':
   usage==='Edge case'?'This takes unusual conditions, timing or a particular sequence of actions. Frequency is estimated.':
   'The report does not classify how often this workflow occurs.'
 const evidenceHelp=record?([record.method,record.evidence,record.outcome==='blocked'?'The required verification could not be completed.':''].filter(Boolean).join(' · ')||'See the verification result for the recorded evidence.'):failed?(simulated?'The problem occurred with simulated inputs. The result in the running app could still differ.':'A check failed. See How to verify for the exact steps and expected result.'):
   passed&&/simulat/i.test(passed.method||'')?'The simulation produced the expected result for the inputs tested. The full workflow may still need checking.':
   passed?'A linked check passed only within its recorded scope. See How to verify for limits.':
   codeAndTests?'The code and existing tests were inspected. Inspection alone does not establish a failure in the running app.':
   /database/i.test(method)?'The database change was inspected. A rollback or migration rehearsal may still be needed.':
   code?'Reading the code suggests this could happen. The reviewer has yet to confirm it in the running app.':
   /request/i.test(method)?'The request shape was checked. This does not confirm the external service or the resulting user experience.':
   /browser/i.test(method)?'The browser review covers only the pages and states inspected. Check the evidence for limits.':
   sim?'A simulation checks the modeled behavior. It does not verify the app or saved data.':
   /test/i.test(method)?'Automated tests cover their stated cases. Other paths and the running app may remain unverified.':
   /wording|requirement/i.test(method)?'The written rules or wording were compared. Runtime behavior remains unverified.':
   method?'The report records this evidence method. See How to verify for its scope and limits.':'No evidence method was recorded.'
 return {usage,label,usageHelp,evidenceHelp,usageIcon:({'Normal use':'common','Occasional use':'unusual','Edge case':'edge'})[usage]||'check',
   evidenceIcon:simulated||sim?'lab':code?'code':'check'}
}
let readerHelpId=0
function readerLabelHelp(label,help,icon,kind){
 const id='reader-label-help-'+(++readerHelpId)
 return '<span class="ctx-label-help ctx-label-'+kind+'" data-icon="'+icon+'"><button type="button" class="ctx-label-button" aria-expanded="false" aria-describedby="'+id+'" aria-controls="'+id+'">'+readerContextMark(icon)+'<span>'+e(label)+'</span></button><span class="ctx-help-text" id="'+id+'" role="tooltip">'+e(help)+'</span></span>'
}
// A fixed tooltip stays inside the viewport even in the scrolling findings rail.
function readerCloseHelp(){
 document.querySelectorAll('.ctx-label-help[data-visible]').forEach(h=>{
   delete h.dataset.visible
   h.querySelector('button').setAttribute('aria-expanded','false')
 })
}
function readerShowHelp(button){
 const host=button.closest('.ctx-label-help'),tip=host?.querySelector('.ctx-help-text')
 if(!tip||host.dataset.dismissed||host.dataset.visible)return
 readerCloseHelp()
 host.dataset.visible='true'
 const r=button.getBoundingClientRect(),t=tip.getBoundingClientRect(),gap=8
 tip.style.left=Math.max(gap,Math.min(r.left,window.innerWidth-t.width-gap))+'px'
 tip.style.top=(r.bottom+gap+t.height<=window.innerHeight? r.bottom+gap:Math.max(gap,r.top-t.height-gap))+'px'
}
document.addEventListener('pointerover',ev=>{
 const b=ev.target.closest('.ctx-label-button')
 if(b&&ev.pointerType!=='touch')readerShowHelp(b)
})
document.addEventListener('pointerout',ev=>{
 const h=ev.target.closest('.ctx-label-help')
 if(!h||h.contains(ev.relatedTarget))return
 delete h.dataset.dismissed
 if(h.querySelector('button').getAttribute('aria-expanded')!=='true'&&!h.contains(document.activeElement))delete h.dataset.visible
})
document.addEventListener('focusin',ev=>{
 if(ev.target.matches('.ctx-label-button'))readerShowHelp(ev.target)
})
document.addEventListener('focusout',ev=>{
 const h=ev.target.closest('.ctx-label-help')
 if(!h||h.contains(ev.relatedTarget))return
 delete h.dataset.dismissed
 if(h.querySelector('button').getAttribute('aria-expanded')!=='true')delete h.dataset.visible
})
document.addEventListener('click',ev=>{
 const button=ev.target.closest('.ctx-label-button')
 const wasOpen=button?.getAttribute('aria-expanded')==='true'
 readerCloseHelp()
 if(button&&!wasOpen){
   delete button.closest('.ctx-label-help').dataset.dismissed
   readerShowHelp(button);button.setAttribute('aria-expanded','true')
 }
})
document.addEventListener('keydown',ev=>{
 if(ev.key!=='Escape')return
 document.querySelectorAll('.ctx-label-help[data-visible]').forEach(h=>{h.dataset.dismissed='true'})
 readerCloseHelp()
})
window.addEventListener('resize',readerCloseHelp)
window.addEventListener('scroll',readerCloseHelp,true)
function readerContextRow(f){
 return '<span class="ctx-link">'+e(readerFindingContext(f)?.shortTitle||f.title)+'</span>'
}
function readerRowLabels(f){
 const l=readerFindingLabels(f)
 return '<div class="ctx-row-labels">'+readerLabelHelp(l.usage,l.usageHelp,l.usageIcon,'usage')+
   readerLabelHelp(l.label,l.evidenceHelp,l.evidenceIcon,'evidence')+'</div>'
}
function readerDetailLabels(f){
 const l=readerFindingLabels(f)
 const c=f.reviewGuide?.context||{}
 return '<div class="ctx-detail-labels ctx-scan"><section aria-label="How this can happen"><span class="ctx-dimension">How this can happen</span>'+readerLabelHelp(l.usage,l.usageHelp,l.usageIcon,'usage')+
   (c.trigger?'<p>'+e(c.trigger)+'</p>':'')+'</section><section aria-label="What was checked"><span class="ctx-dimension">What was checked</span>'+readerLabelHelp(readerRecord(f)?.method||l.label,l.evidenceHelp,l.evidenceIcon,'evidence')+
   (!readerRecord(f)&&(c.proof||f.evidenceDetail)?'<p>'+e(c.proof||f.evidenceDetail)+'</p>':'')+'</section></div>'
}
function readerFindingRail(i,list){
 const active=readerFindingPr(findings[i])
 const glyph=readerFindingGlyph
 return '<aside class="reader-finding-rail lab-rail rm-rail"><details class="contents" '+(matchMedia('(min-width:851px)').matches?'open':'')+'><summary>Findings · '+list.filter(({item})=>readerItem(item).status==='open').length+' open '+glyph('down')+'</summary>'+
 readerPROrder().map(p=>{
   const group=list.filter(({item})=>readerActive(item)&&readerFindingPr(item)===p.id)
   if(!group.length)return ''
   return '<details class="rail-group" '+(p.id===active?'open':'')+'><summary>'+prReference(p)+' · '+e(p.short||p.title)+'</summary>'+
    group.map(({item:f,i:n})=>{const status=readerItem(f).status
      return '<div class="ctx-row-wrap"><a href="#reader/review/'+n+'" class="reader-row lab-row lab-'+e(status)+(i===n?' active':'')+'" '+(i===n?'aria-current="page"':'')+'><span aria-label="'+e(status)+'">'+glyph(status)+'</span>'+readerContextRow(f)+'</a>'+readerRowLabels(f)+'</div>'
    }).join('')+'</details>'
 }).join('')+'</details><a class="reader-queue lab-queue" href="#reader/decision">'+glyph('added')+'My review <b>'+readerReviewCount()+'</b></a></aside>'
}
function readerFindingEvidence(f){
 const g=readerGuide(f),glyph=readerFindingGlyph,context=readerFindingContext(f)
 const maxSpan=g.timeline?.length===2?Math.max(...g.timeline.map(row=>Number(row.span)||1)):0
 const timeline=maxSpan?'<div class="reader-timeline lab-dates">'+g.timeline.map(row=>
   '<div><span>'+e(row.label)+'</span><div class="lab-axis"><strong>'+e(row.start)+'</strong><i>'+e(row.span)+' days</i></div><strong>'+e(row.end)+'</strong></div>').join('')+'</div>':''
 const record=readerRecord(f)
 const control=typeof verificationControl==='function'&&(!readerLedger()||['inconclusive','blocked'].includes(record?.outcome))?verificationControl(f.id):''
 const check=data.v2.checks?.find(c=>c.findingId===f.id), status=check?.status||'unverified'
 const badge=record?(readerOutcomeNames[record.outcome]||record.outcome):status==='passed'?'Check passed':status==='failed'?'Check failed':'Needs verification'
 const source=readerDiff(f,'Inspect code · '+(fileMap.get(f.file)?.path||f.file).split('/').pop()+':'+f.line)
 // Use all authored examples when a guided context is unavailable.
 const examples=!context?.example?.length&&!timeline&&Array.isArray(f.examples)?readerFindingExamples(f.examples,f.workspace?.title||f.title):''
 const intro=readerContextIntro(f,f.reviewGuide?.context||{})
 return intro+timeline+examples+readerScope(f)+
   '<section class="reader-evidence lab-evidence"><div class="lab-heading"><h2>How to verify</h2><span class="lab-tag is-'+e(record?record.outcome:status)+'">'+glyph((record?record.outcome==='confirmed':status==='passed')?'check':'info')+e(badge)+'</span></div>'+
   (g.surface?'<p class="lab-method"><b>Surface</b> · '+rich(g.surface)+'</p>':'')+
   (g.setup?'<p class="lab-method"><b>Setup</b> · '+rich(g.setup)+'</p>':'')+
   (g.steps.length?'<ol>'+g.steps.map(s=>'<li>'+rich(s)+'</li>').join('')+'</ol>':'')+
   (g.expected?'<div class="lab-expected"><b>Expected</b><span>'+rich(g.expected)+'</span></div>':'')+
   (g.limit?'<p class="lab-method"><b>Limit</b> · '+rich(g.limit)+'</p>':'')+control+
   '<div class="lab-source">'+source+'</div></section>'
}
function readerFindingComposer(f){
 const item=readerItem(f),mode=item.mode||'',active=['later','dismissed'].includes(item.status)?item.status:mode,glyph=readerFindingGlyph
 const answers=Array.isArray(f.workspace?.choices)?f.workspace.choices.filter(x=>typeof x.label==='string'&&typeof x.comment==='string'):[]
 const answerButtons=answers.length?'<div class="reader-answer-options"><p>'+e(f.workspace?.question||'Choose an answer')+'</p><div>'+answers.map((answer,n)=>'<button type="button" class="reader-choice lab-btn" data-reader-decision="choice'+n+'" aria-pressed="'+(mode==='choice'+n&&item.status==='added')+'">'+glyph('check')+'<span>'+e(answer.label)+'</span></button>').join('')+'</div><small>Choosing an answer adds an editable comment to My review.</small></div>':''
 const choices=[['question','Question','question'],['fix','Suggested fix','fix'],['explain','Explain simply','explain'],['later','Save for later','later'],['dismissed','Dismiss','dismissed']]
 const choiceButton=([key,label,icon])=>'<button type="button" class="reader-choice lab-btn" data-reader-decision="'+key+'" aria-pressed="'+(active===key)+'">'+glyph(icon)+'<span>'+label+'</span></button>'
 const buttons='<div class="reader-decisions lab-decisions" role="group" aria-label="Review decision"><div class="reader-choice-group reader-choice-comments">'+choices.slice(0,3).map(choiceButton).join('')+'</div><div class="reader-choice-group reader-choice-local">'+choices.slice(3).map(choiceButton).join('')+'</div></div>'
 const clear='<button type="button" class="reader-clear lab-btn" data-reader-decision="open">Clear decision</button>'
 const nav='<a href="#reader/decision">My review '+glyph('arrow')+'</a>'
 let info='',editor=''
 if(item.status==='later'||item.status==='dismissed'){
   info='<p>'+(item.status==='later'?'Saved for later locally. No comment is included.':'Dismissed. No comment is included.')+' '+nav+'</p>'+clear
 }else if(!mode){
   info='<p>Questions, suggested fixes and explanation requests go straight to My review.</p>'
 }else{
   const body=readerText(f,mode),included=!!body.trim()
   editor='<div class="reader-editor lab-editor"><div class="reader-editor-head lab-editor-head"><span class="reader-inclusion lab-inclusion">'+
    (included?glyph('check')+'<a href="#reader/decision">Included in My review</a>':'Not included · Enter a comment to add it to My review.')+'</span>'+clear+'</div>'+
    '<label for="reader-comment">'+e(mode.startsWith('choice')?'Decision':mode==='question'?'Question':mode==='fix'?'Suggested fix':mode==='explain'?'Explain simply':'Alternative')+(mode==='explain'?' · ':' for the author · ')+e(readerPRName(readerFindingPr(f)))+'</label>'+
    '<textarea id="reader-comment" rows="4">'+e(body)+'</textarea><small>Edits are saved automatically.</small>'+
    (item.recovered?.[mode]?'<button type="button" class="reader-recover lab-btn lab-recover" data-reader-decision="recover">Restore unsaved edit</button>':'')+'</div>'
 }
 return '<section class="reader-work lab-work"><h2>Your decision</h2>'+answerButtons+buttons+'<div class="reader-decision-info lab-decision-info">'+info+'</div>'+editor+
 '<details class="reader-private lab-note" '+(item.note?'open':'')+'><summary>'+glyph('lock')+'Private note '+glyph('down')+'</summary><label for="reader-private-note">Saved in this browser only. Never included in the review.</label><textarea id="reader-private-note" rows="2">'+e(item.note||'')+'</textarea></details></section>'
}
function readerRelatedStories(f){
 const rows=[...new Set(f.stories||[])].filter(i=>stories[i])
 return rows.length?'<section class="reader-related"><h2>Related scenarios</h2><div>'+rows.map(i=>'<a class="plain" href="'+e(wsURL('scenario',readerFindingPr(f),i))+'">'+e(stories[i].short||stories[i].title)+'</a>').join('')+'</div></section>':''
}
function readerReview(index){
 const list=readerFindingOrder(),i=findings[index]&&readerActive(findings[index])?index:(list.find(({item})=>readerItem(item).status==='open')?.i??list[0]?.i),f=findings[i]
 if(!f)return '<div class="reader-empty"><h1>Findings</h1>'+readerVerificationSummary()+'<p>No active findings recorded.</p>'+readerVerificationHistory()+'</div>'
 const item=readerItem(f),pos=list.findIndex(x=>x.i===i),glyph=readerFindingGlyph
 const next=list.slice(pos+1).concat(list.slice(0,pos)).find(({item})=>readerItem(item).status==='open')
 const alternatives=(f.alternatives||[]).map((a,n)=>'<div class="reader-alt lab-alt"><h4>'+rich(a.action)+'</h4><p>'+rich(a.tradeoff)+'</p>'+
   (a.verify?'<p><b>Check</b> · '+rich(a.verify)+'</p>':'')+
   '<button type="button" class="lab-btn lab-outline" data-reader-decision="alt'+n+'">'+(item.mode==='alt'+n&&readerIncluded(f)?'Included in My review':f.alternatives.length>1?'Use this option':'Use this alternative')+'</button></div>').join('')
 const rec=f.recommendation||f.why,context=f.reviewGuide?.context||{}
 return '<div class="reader-findings-page"><div class="reader-finding-layout lab-page">'+readerFindingRail(i,list)+'<article class="reader-finding lab-review'+(context?' ctx-finding':'')+'" data-reader-finding="'+i+'">'+
  (typeof readerWorkspaceBack==='function'?readerWorkspaceBack(f):'')+
  '<div class="ctx-intro ctx-title"><div class="ctx-kicker">'+prReference(readerFindingPr(f))+' <span aria-hidden="true">/</span> '+e(byPR.get(readerFindingPr(f))?.short||'')+' · '+e(f.when||f.kind)+'</div><h1>'+e(f.workspace?.title||f.title)+'</h1>'+
    '<p class="reader-detail-meta">'+e(f.type||f.kind)+(context.usage?' · '+e(context.usage):'')+(f.level?' · '+e(f.level)+' impact':'')+'</p></div>' +readerFindingEvidence(f)+
  '<section class="reader-recommendation lab-rec"><h2>'+(f.recommendation?'Recommendation':'Decision to make')+'</h2><p>'+rich(rec||f.body)+'</p>'+
   (f.recommendation&&f.why?'<p class="lab-why">'+rich(f.why)+'</p>':'')+
   (alternatives?'<details class="reader-alternatives lab-alts" '+(item.mode?.startsWith('alt')?'open':'')+'><summary>'+glyph('down')+'Compare '+(f.alternatives.length===1?'another approach':f.alternatives.length+' approaches')+'</summary>'+alternatives+'</details>':'')+'</section>'+
  readerRelatedStories(f)+readerFindingComposer(f)+'<div class="reader-finding-end end">'+''+
   (next?readerLink('review/'+next.i,'Next open finding'):readerLink('decision','My review'))+'</div>'+
  '<div class="reader-finding-links">'+readerOpen('findings/'+i,'Original finding')+readerOpen('review','Hunk review')+readerOpen('checks','Verification')+'</div>'+
  '<div class="reader-live" aria-live="polite"></div></article></div></div>'
}
function readerRefreshFinding(i){
 for(const count of document.querySelectorAll('.ws-side-link[href="#reader/decision"] small'))count.textContent=readerReviewCount()
 const rail=document.querySelector('.reader-finding-rail')
 if(rail){
   const open=[...rail.querySelectorAll('details')].map(d=>d.open),t=document.createElement('template')
   t.innerHTML=readerFindingRail(i,readerFindingOrder())
   t.content.querySelectorAll('details').forEach((d,n)=>{if(open[n]!==undefined)d.open=open[n]})
   rail.replaceWith(t.content)
 }
 const end=document.querySelector('.reader-finding-end'),list=readerFindingOrder(),pos=list.findIndex(x=>x.i===i)
 const next=list.slice(pos+1).concat(list.slice(0,pos)).find(({item})=>readerItem(item).status==='open'),f=findings[i]
 if(end&&f){
   const story=''
   end.innerHTML=story+(next?readerLink('review/'+next.i,'Next open finding'):readerLink('decision','My review'))
 }
}
document.addEventListener('input',ev=>{
 const el=ev.target,root=el.closest('[data-reader-finding]')
 if(!root||!['reader-comment','reader-private-note'].includes(el.id))return
 const i=+root.dataset.readerFinding,f=findings[i],item=readerItem(f)
 if(el.id==='reader-private-note'){item.note=el.value;save();return}
 if(!item.mode)return
 item.text ||= {};item.text[item.mode]=el.value
 if(item.recovered?.[item.mode]){delete item.recovered[item.mode];root.querySelector('.reader-recover')?.remove()}
 const body=el.value.trim(),before=item.status
 item.status=body?'added':'open';item.added=body?{mode:item.mode,body}:null
 save()
 const label=root.querySelector('.reader-inclusion')
 if(label)label.innerHTML=body?'<a href="#reader/decision">Included in My review</a>':'Not included · Enter a comment to add it to My review.'
 if(before!==item.status){readerRefreshFinding(i);root.querySelector('.reader-live').textContent=body?'Included in My review.':'Removed from My review until a comment is entered.'}
})
document.addEventListener('click',ev=>{
 const button=ev.target.closest('[data-reader-decision]'),root=button?.closest('[data-reader-finding]')
 if(!root)return
 const i=+root.dataset.readerFinding,f=findings[i],item=readerItem(f),action=button.dataset.readerDecision
 if(action==='recover'){
   const mode=item.mode,body=mode&&item.recovered?.[mode]
   if(!body)return
   item.text ||= {};item.text[mode]=body;delete item.recovered[mode]
   item.status=body.trim()?'added':'open';item.added=body.trim()?{mode,body:body.trim()}:null
 }else if(['question','fix','explain'].includes(action)||/^alt\d+$/.test(action)||/^choice\d+$/.test(action)){
   readerChoose(f,action)
 }else if(['later','dismissed','open'].includes(action)){
   item.status=action;item.added=null;delete item.mode
 }else return
 save()
 const anchor=action.startsWith('alt')||action==='recover'?'.reader-recommendation':'.reader-work'
 const top=document.querySelector(anchor)?.getBoundingClientRect().top
 render(true)
 const next=document.querySelector(anchor)
 if(next&&top!==undefined)window.scrollBy(0,next.getBoundingClientRect().top-top)
 const focus=action==='recover'?'#reader-comment':action==='open'?'[data-reader-decision="question"]':'[data-reader-decision="'+action+'"]'
 document.querySelector(focus)?.focus({preventScroll:true})
})
