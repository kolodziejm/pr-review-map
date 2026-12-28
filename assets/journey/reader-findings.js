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
 return item.status==='added'&&typeof item.added?.body==='string'&&!!item.added.body.trim()
}
function readerText(f,mode){
 const item=readerItem(f),g=readerGuide(f)
 if(item.text[mode]!==undefined)return item.text[mode]
 if(mode==='question')return g.question||''
 if(mode==='fix')return g.request||''
 const i=Number(mode.slice(3))
 return g.alternatives[i]||f.alternatives?.[i]?.action||''
}
function readerChoose(f,mode){
 const item=readerItem(f),body=readerText(f,mode)
 item.text ||= {};item.text[mode]=body;item.mode=mode
 item.status=body.trim()?'added':'open'
 item.added=body.trim()?{mode,body:body.trim()}:null
}
function readerFindingOrder(){
 const rank=f=>f.kind==='Risk'?({High:0,Medium:1,Low:2}[f.level]??3):4
 return readerPROrder().flatMap(p=>findings.map((item,i)=>({item,i})).filter(({item})=>readerFindingPr(item)===p.id)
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
function readerContextIntro(f,c){
 const route={'Normal use':'common','Occasional use':'unusual','Edge case':'edge'}[c.usage]
 const method=/simulat/i.test(c.evidence)?'lab':/review|code/i.test(c.evidence)?'code':'check'
 const choices=c.choices?.length?'<dl class="ctx-settings">'+c.choices.map(([name,meaning])=>'<div><dt>'+e(name)+'</dt><dd>'+e(meaning)+'</dd></div>').join('')+'</dl>':''
 const rows=c.example.map(([action,result],i)=>'<li><span class="ctx-num" aria-hidden="true">'+(i+1)+'</span><div class="ctx-action">'+e(action)+'</div><div class="ctx-result">'+e(result)+'</div></li>').join('')
 const impact=f.level?e(f.level)+' potential impact':'Decision needed'
 return '<div class="ctx-intro"><p class="ctx-goal">'+e(c.goal)+'</p>'+choices+
   '<div class="ctx-scan"><section aria-label="How this can happen"><h2 title="Estimate for this workflow, not measured usage">'+readerContextMark(route)+e(c.usage)+'</h2><p>'+e(c.trigger)+'</p></section>'+
   '<section aria-label="What was checked"><h2>'+readerContextMark(method)+e(c.evidence)+'</h2><p>'+e(c.proof)+'</p></section></div>'+
   '<section class="ctx-case"><h2>'+e(c.exampleTitle||'Example')+'</h2><ol>'+rows+'</ol>'+
   '<div class="ctx-impact"><div>'+readerContextMark('flag')+'<strong>'+impact+'</strong>'+(f.when?'<span>'+e(f.when)+'</span>':'')+'</div><p>'+e(c.impact)+'</p></div></section></div>'
}
function readerContextRow(f){
 const c=readerFindingContext(f)
 if(!c)return e(f.title)
 const method=/simulat/i.test(c.evidence)?'Simulation':/browser/i.test(c.evidence)?'Browser review':/request test/i.test(c.evidence)?'Request test':/requirements|wording/i.test(c.evidence)?'Rule review':/review|code/i.test(c.evidence)?'Code review':c.evidence
 return '<span class="ctx-link">'+e(c.shortTitle)+'<small title="'+e(c.usage+' · '+c.evidence)+'">'+e(c.usage.replace('Occasional use','Occasional')+' · '+method)+'</small></span>'
}
function readerFindingRail(i,list){
 const active=readerFindingPr(findings[i])
 const glyph=readerFindingGlyph
 return '<aside class="reader-finding-rail lab-rail rm-rail"><details class="contents" '+(matchMedia('(min-width:851px)').matches?'open':'')+'><summary>Findings · '+list.filter(({item})=>readerItem(item).status==='open').length+' open '+glyph('down')+'</summary>'+
 readerPROrder().map(p=>{
   const group=list.filter(({item})=>readerFindingPr(item)===p.id)
   if(!group.length)return ''
   return '<details class="rail-group" '+(p.id===active?'open':'')+'><summary>'+e(prLabel(p))+' · '+e(p.short||p.title)+'</summary>'+
    group.map(({item:f,i:n})=>{const status=readerItem(f).status
      return '<a href="#reader/review/'+n+'" class="reader-row lab-row lab-'+e(status)+(i===n?' active':'')+'" '+(i===n?'aria-current="page"':'')+'><span aria-label="'+e(status)+'">'+glyph(status)+'</span>'+readerContextRow(f)+'</a>'
    }).join('')+'</details>'
 }).join('')+'</details><a class="reader-queue lab-queue" href="#reader/decision">'+glyph('added')+'My review <b>'+readerReviewCount()+'</b></a></aside>'
}
function readerFindingEvidence(f){
 const g=readerGuide(f),glyph=readerFindingGlyph
 const maxSpan=g.timeline?.length===2?Math.max(...g.timeline.map(row=>Number(row.span)||1)):0
 const timeline=maxSpan?'<div class="reader-timeline lab-dates">'+g.timeline.map(row=>
   '<div><span>'+e(row.label)+'</span><div class="lab-axis"><strong>'+e(row.start)+'</strong><i>'+e(row.span)+' days</i></div><strong>'+e(row.end)+'</strong></div>').join('')+'</div>':''
 const control=typeof verificationControl==='function'?verificationControl(f.id):''
 const check=data.v2.checks?.find(c=>c.findingId===f.id), status=check?.status||'unverified'
 const badge=status==='passed'?'Check passed':status==='failed'?'Check failed':'Needs verification'
 return (readerFindingContext(f)?'':(f.context?'<p class="lead lab-lead">'+rich(f.context)+'</p>':'')+timeline+
  (!timeline&&f.examples?.[0]?.input?'<section class="reader-example lab-example"><strong>Example</strong><p>'+rich(f.examples[0].input)+'</p></section>':'')+
  '<p class="lab-impact"><b>'+(f.kind==='Risk'?'What could go wrong':'Why it matters')+'</b> · '+rich(f.body)+'</p>')+
  '<section class="reader-evidence lab-evidence"><div class="lab-heading"><h2>How to verify</h2><span class="lab-tag is-'+e(status)+'">'+glyph(status==='passed'?'check':'info')+badge+'</span></div><p class="lab-method">'+rich(g.status)+'</p>'+
   (g.surface?'<p class="lab-method"><b>Surface</b> · '+rich(g.surface)+'</p>':'')+
   (g.setup?'<p class="lab-method"><b>Setup</b> · '+rich(g.setup)+'</p>':'')+
   (g.steps.length?'<ol>'+g.steps.map(s=>'<li>'+rich(s)+'</li>').join('')+'</ol>':'')+
   (g.expected?'<div class="lab-expected"><b>Expected</b><span>'+rich(g.expected)+'</span></div>':'')+
   (g.limit?'<p class="lab-method"><b>Limit</b> · '+rich(g.limit)+'</p>':'')+control+
   '<div class="lab-source">'+readerDiff(f,'Inspect code · '+(fileMap.get(f.file)?.path||f.file).split('/').pop()+':'+f.line)+'</div></section>'
}
function readerFindingComposer(f){
 const item=readerItem(f),mode=item.mode||'',active=['later','dismissed'].includes(item.status)?item.status:mode,glyph=readerFindingGlyph
 const choices=[['question','Question','question'],['fix','Suggested fix','fix'],['later','Save for later','later'],['dismissed','Dismiss','dismissed']]
 const buttons='<div class="reader-decisions lab-decisions" role="group" aria-label="Review decision">'+choices.map(([key,label,icon])=>'<button type="button" class="reader-choice lab-btn" data-reader-decision="'+key+'" aria-pressed="'+(active===key)+'">'+glyph(icon)+'<span>'+label+'</span></button>').join('')+'</div>'
 const clear='<button type="button" class="reader-clear lab-btn" data-reader-decision="open">Clear decision</button>'
 const nav='<a href="#reader/decision">My review '+glyph('arrow')+'</a>'
 let info='',editor=''
 if(item.status==='later'||item.status==='dismissed'){
   info='<p>'+(item.status==='later'?'Saved for later locally. No comment is included.':'Dismissed. No comment is included.')+' '+nav+'</p>'+clear
 }else if(!mode){
   info='<p>Questions and suggested fixes go straight to My review.</p>'
 }else{
   const body=readerText(f,mode),included=!!body.trim()
   editor='<div class="reader-editor lab-editor"><div class="reader-editor-head lab-editor-head"><span class="reader-inclusion lab-inclusion">'+
    (included?glyph('check')+'<a href="#reader/decision">Included in My review</a>':'Not included · Enter a comment to add it to My review.')+'</span>'+clear+'</div>'+
    '<label for="reader-comment">'+e(mode==='question'?'Question':mode==='fix'?'Suggested fix':'Alternative')+' for the author · '+e(readerPRName(readerFindingPr(f)))+'</label>'+
    '<textarea id="reader-comment" rows="4">'+e(body)+'</textarea><small>Edits are saved automatically.</small>'+
    (item.recovered?.[mode]?'<button type="button" class="reader-recover lab-btn lab-recover" data-reader-decision="recover">Restore unsaved edit</button>':'')+'</div>'
 }
 return '<section class="reader-work lab-work"><h2>Your decision</h2>'+buttons+'<div class="reader-decision-info lab-decision-info">'+info+'</div>'+editor+
 '<details class="reader-private lab-note" '+(item.note?'open':'')+'><summary>'+glyph('lock')+'Private note '+glyph('down')+'</summary><label for="reader-private-note">Saved in this browser only. Never included in the review.</label><textarea id="reader-private-note" rows="2">'+e(item.note||'')+'</textarea></details></section>'
}
function readerReview(index){
 const list=readerFindingOrder(),i=findings[index]?index:(list.find(({item})=>readerItem(item).status==='open')?.i??list[0]?.i),f=findings[i]
 if(!f)return '<div class="reader-empty"><h1>Findings</h1><p>No findings recorded.</p>'+readerLink('decision','My review')+'</div>'
 const item=readerItem(f),pos=list.findIndex(x=>x.i===i),glyph=readerFindingGlyph
 const next=list.slice(pos+1).concat(list.slice(0,pos)).find(({item})=>readerItem(item).status==='open')
 const alternatives=(f.alternatives||[]).map((a,n)=>'<div class="reader-alt lab-alt"><h4>'+rich(a.action)+'</h4><p>'+rich(a.tradeoff)+'</p>'+
   (a.verify?'<p><b>Check</b> · '+rich(a.verify)+'</p>':'')+
   '<button type="button" class="lab-btn lab-outline" data-reader-decision="alt'+n+'">'+(item.mode==='alt'+n&&readerIncluded(f)?'Included in My review':f.alternatives.length>1?'Use this option':'Use this alternative')+'</button></div>').join('')
 const rec=f.recommendation||f.why,context=readerFindingContext(f)
 return '<div class="reader-finding-layout lab-page">'+readerFindingRail(i,list)+'<article class="reader-finding lab-review'+(context?' ctx-finding':'')+'" data-reader-finding="'+i+'">'+
  (context?'<div class="ctx-intro ctx-title"><div class="ctx-kicker">'+e(readerPRName(readerFindingPr(f)))+' <span aria-hidden="true">/</span> '+e(byPR.get(readerFindingPr(f))?.short||'')+'</div><h1>'+e(f.title)+'</h1></div>'+readerContextIntro(f,context):'<div class="eyebrow">'+e(readerPRName(readerFindingPr(f)))+' · '+e(f.when||f.kind)+' <span class="reader-severity">'+e(f.level||f.kind)+'</span></div><h1>'+rich(f.title)+'</h1>')+readerFindingEvidence(f)+
  '<section class="reader-recommendation lab-rec"><h2>'+(f.recommendation?'Recommendation':'Decision to make')+'</h2><p>'+rich(rec||f.body)+'</p>'+
   (f.recommendation&&f.why?'<p class="lab-why">'+rich(f.why)+'</p>':'')+
   (alternatives?'<details class="reader-alternatives lab-alts" '+(item.mode?.startsWith('alt')?'open':'')+'><summary>'+glyph('down')+'Compare '+(f.alternatives.length===1?'another approach':f.alternatives.length+' approaches')+'</summary>'+alternatives+'</details>':'')+'</section>'+
  readerFindingComposer(f)+'<div class="reader-finding-end end">'+(f.stories?.length?readerLink('read/'+f.stories[0],'Read the story','plain'):'')+
   (next?readerLink('review/'+next.i,'Next open finding'):readerLink('decision','My review'))+'</div>'+
  '<div class="reader-finding-links">'+readerOpen('findings/'+i,'Original finding')+readerOpen('review','Hunk review')+readerOpen('checks','Verification')+'</div>'+
  '<div class="reader-live" aria-live="polite"></div></article></div>'
}
function readerRefreshFinding(i){
 const header=document.querySelector('.rm-reader .rm-bar')
 if(header){const t=document.createElement('template');t.innerHTML=readerHeader('review');header.replaceWith(t.content)}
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
   const story=f.stories?.length?readerLink('read/'+f.stories[0],'Read the story','plain'):''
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
 }else if(['question','fix'].includes(action)||/^alt\d+$/.test(action)){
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
