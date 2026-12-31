/* Only explicitly included comments appear in the review draft. Private notes stay local. */
function readerClassicLines(){
 try{return window.parent!==window?window.parent.reviewMapLineNotes:null}catch{return null}
}
// Both diff viewers keep their own notes. Read each store once and keep its
// identity so editing here updates the same comment in the original diff.
function readerLineRows(){
 const rows=[]
 for(const [key,value] of Object.entries(state.manual||{})){
   if(typeof value!=='string'||!value.trim())continue
   const [fileId,side,line]=splitNote(key),file=fileMap.get(fileId)
   if(!file||!['old','new'].includes(side)||!/^\d+$/.test(line)||+line<1)continue
   rows.push({key:'manual:'+key,source:'manual',id:key,pr:file.pr,path:file.path,file:fileId,
     side,a:+line,b:+line,kind:'question',body:value})
 }
 for(const n of readerClassicLines()?.list()||[]){
   const file=files.find(f=>f.pr===n.pr&&f.path===n.path)
   rows.push({key:'classic:'+n.id,source:'classic',id:n.id,pr:n.pr,path:n.path,file:file?.id,
     side:n.side,a:n.a,b:n.b,originalA:n.originalA,originalB:n.originalB,
     kind:n.kind,body:n.text,status:n.status,how:n.how})
 }
 return rows
}
function readerReviewCount(){return findings.filter(readerIncluded).length+readerLineRows().length}
function readerDraftGroups(){
 const groups=new Map()
 const groupFor=(id,path)=>{
   const pr=byPR.get(id)||{id,name:id,title:id}
   if(!groups.has(id))groups.set(id,{pr,files:new Map(),count:0})
   const group=groups.get(id)
   if(!group.files.has(path))group.files.set(path,[])
   group.count++
   return group.files.get(path)
 }
 for(const {item:f,i} of readerFindingOrder()){
   if(!readerIncluded(f))continue
   const pr=byPR.get(readerFindingPr(f))
   if(!pr)continue
   const path=fileMap.get(f.file)?.path||f.file.replace(/^[^:]+:/,'')
   const {mode,body}=readerItem(f).added
   groupFor(pr.id,path).push({i,f,body,kind:mode.startsWith('choice')?'Decision':mode==='question'?'Question':mode==='fix'?'Suggested fix':mode==='explain'?'Explain simply':'Alternative'})
 }
 for(const row of readerLineRows())groupFor(row.pr,row.path).push({...row,lineNote:true})
 const line=row=>row.lineNote?row.a:row.f.line
 for(const g of groups.values())for(const rows of g.files.values())rows.sort((a,b)=>line(a)-line(b))
 return [...groups.values()]
}
function readerLineLocation(row){
 const side=row.side==='old'?'Old':'New'
 return side+' line'+(row.a===row.b?' ':'s ')+row.a+(row.a===row.b?'':'–'+row.b)
}
function readerLineWarning(row){
 if(row.status==='moved'){
   const original=readerLineLocation({...row,a:row.originalA,b:row.originalB})
   return 'Moved from '+original+(row.how==='exact'?'.':'. The matching code also changed. Check the location.')
 }
 if(row.status==='stale')return 'Code at the original location changed or could not be matched. Verify this comment before acting.'
 if(row.status==='gone')return 'This file is no longer in the pull request. The location is from the earlier review.'
 return ''
}
// Keep the finding context separate from the editable request. Never use a
// suggested fix as context for an explanation.
function readerExplanationContext(f){
 const raw=readerFindingContext(f)?.impact||f.context||f.why||''
 if(typeof raw!=='string')return ''
 const line=raw.replace(/\s+/g,' ').trim()
 const sentence=line.match(/^.*?[.!?](?=\s|$)/)?.[0]||line
 return sentence.length<=220?sentence:sentence.slice(0,217).replace(/\s+\S*$/,'')+'…'
}
function readerMarkdown(){
 return readerDraftGroups().map(({pr,files})=>{
   const lines=['## '+prMarkdown(pr)+' · '+(pr.short||pr.title)]
   for(const [path,rows] of files){
     lines.push('### `'+path+'`')
     for(const row of rows){
       if(row.lineNote){
         lines.push('**'+readerLineLocation(row)+' · '+(row.kind||'Comment')+'**')
         if(readerLineWarning(row))lines.push('Location: '+readerLineWarning(row))
         lines.push(row.body.trim())
       }
       else {
         lines.push('**'+(row.f.side==='old'?'Old line ':'Line ')+row.f.line+' · '+row.kind+'**')
         if(row.kind==='Explain simply'){
           lines.push('Finding: '+row.f.title+' ('+row.f.id+'). For this finding, explain only and wait for my decision before making any changes.')
           const context=readerExplanationContext(row.f)
           if(context)lines.push('Context: '+context)
         }
         lines.push(row.body.trim())
       }
     }
   }
   return lines.join('\n\n')
 }).join('\n\n')
}
let readerDraftEdit=null,readerDraftUndo=null,readerDraftLineEdit=null
function readerDraftSnapshot(item){return JSON.stringify([item.status,item.mode||null,item.added||null,item.text||{}])}
function readerStaleDrafts(){
 const rows=(state.staleNotes||[]).filter(row=>row.readerDraft)
 if(!rows.length)return ''
 return '<section class="reader-stale-drafts"><h3>Earlier private drafts</h3>'+
   '<p>These drafts were kept when a finding or revision changed. Review them against the current code before reusing them. They are excluded from My review.</p>'+
   rows.map((row,i)=>{
     const draft=row.readerDraft,parts=[]
     if(draft.added?.body)parts.push('Previous included comment · '+(draft.added.mode||'comment')+'\n'+draft.added.body)
     for(const [mode,body] of Object.entries(draft.text||{}))if(body)parts.push('Draft · '+mode+'\n'+body)
     for(const [mode,body] of Object.entries(draft.recovered||{}))if(body)parts.push('Unsaved edit · '+mode+'\n'+body)
     if(draft.note)parts.push('Private note\n'+draft.note)
     return '<details class="reader-stale-draft"><summary>'+e(row.title||row.findingID)+' · '+e(row.reason)+'</summary>'+
       '<label for="reader-stale-text-'+i+'">Select any text to reuse manually</label><textarea class="reader-stale-text" id="reader-stale-text-'+i+'" readonly rows="6">'+e(parts.join('\n\n'))+'</textarea></details>'
   }).join('')+'</section>'
}
function readerDraftIcon(name){
  const paths={
    copy:'<rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M15 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h1"/>',
    file:'<path d="M5 3a1 1 0 0 1 1-1h8l5 5v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM14 2v6h5"/>',
    edit:'<path d="M15 5 19 9M3 21l5-1 13-13a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16z"/>',
    undo:'<path d="M4 10h10a6 6 0 0 1 0 12h-2M10 4l-6 6 6 6" transform="translate(0 -2)"/>',
    comment:'<path d="M4 3h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6 4V4a1 1 0 0 1 1-1Z"/><path d="M7 8h10M7 12h6"/>',
    branch:'<circle cx="6" cy="5" r="2.5"/><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M6 8v8m12 0V9a4 4 0 0 0-4-4h-3m3-3-3 3 3 3"/>'
  }
  return '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>'
}
function readerDraftLine(row){
 const editing=readerDraftLineEdit?.key===row.key
 const actions=readerDraftEdit||readerDraftLineEdit?'':'<div class="my-actions"><button type="button" data-reader-line-edit="'+e(row.key)+'">'+readerDraftIcon('edit')+'Edit</button><button type="button" data-reader-line-remove="'+e(row.key)+'">Remove</button></div>'
 const loc=row.file&&row.status!=='gone'?'<button type="button" data-reader-line-open="'+e(row.key)+'">'+e(row.status==='stale'?'View file · '+readerLineLocation(row)+' (original)':readerLineLocation(row))+'</button>':'<span>'+e(readerLineLocation(row))+'</span>'
 const content=editing?'<label for="reader-line-edit">Edit your comment</label><textarea id="reader-line-edit" rows="4">'+e(readerDraftLineEdit.text)+'</textarea>'+
   '<div class="my-edit-actions"><button type="button" class="my-solid" data-reader-line-save '+(readerDraftLineEdit.text.trim()?'':'disabled')+'>Save changes</button><button type="button" data-reader-line-cancel>Cancel</button></div>':
   '<div class="my-body">'+e(row.body)+'</div>'
 const warning=readerLineWarning(row)?'<p class="my-helper">'+e(readerLineWarning(row))+'</p>':''
 return '<div class="my-comment"><div class="my-comment-head"><span class="my-kind my-question">Line note</span>'+loc+actions+'</div>'+warning+content+'</div>'
}
function readerChangeLine(row,text){
 if(row.source==='classic')return text===null?readerClassicLines()?.remove(row.id):readerClassicLines()?.update(row.id,text)
 if(text===null)delete state.manual[row.id]
 else state.manual[row.id]=text
 save()
 return true
}
function readerLineSnapshot(row){return row?JSON.stringify([row.key,row.body,row.path,row.side,row.a,row.b]):''}
function readerDraftComment(row){
 const {i,f,body,kind}=row,editing=readerDraftEdit?.i===i
 const head='<div class="my-comment-head"><span class="my-kind '+(kind==='Question'?'my-question':'')+'">'+e(kind)+'</span>'+
   '<a href="#reader/review/'+i+'">'+(f.side==='old'?'Old line ':'Line ')+f.line+'</a>'+
   (!readerDraftEdit&&!readerDraftLineEdit?'<div class="my-actions"><button type="button" data-reader-edit="'+i+'">'+readerDraftIcon('edit')+'Edit</button><button type="button" data-reader-remove="'+i+'">Remove</button></div>':'')+'</div>'
 const content=editing?'<label for="reader-draft-edit">Edit your comment</label><textarea id="reader-draft-edit" rows="4">'+e(readerDraftEdit.text)+'</textarea>'+
   '<div class="my-edit-actions"><button type="button" class="my-solid" data-reader-save '+(readerDraftEdit.text.trim()?'':'disabled')+'>Save changes</button><button type="button" data-reader-cancel>Cancel</button></div>':
   '<div class="my-body">'+e(body)+'</div>'
 const context=kind==='Explain simply'?readerExplanationContext(f):''
 const finding=kind==='Explain simply'?'<div class="my-finding"><strong>'+e(f.title)+'</strong>'+(context?'<p>'+e(context)+'</p>':'')+'</div>':''
 return '<div class="my-comment" data-reader-row="'+i+'">'+head+finding+content+'</div>'
}
function readerDecision(){
 if(readerDraftLineEdit){
   const current=readerLineRows().find(row=>row.key===readerDraftLineEdit.key)
   if(readerLineSnapshot(current)!==readerDraftLineEdit.snapshot)readerDraftLineEdit=null
 }
 const groups=readerDraftGroups(),count=readerReviewCount(),all=readerFindingOrder()
 if(readerDraftEdit&&(!readerIncluded(findings[readerDraftEdit.i])||readerDraftSnapshot(readerItem(findings[readerDraftEdit.i]))!==readerDraftEdit.snapshot))readerDraftEdit=null
 if(readerDraftUndo&&readerDraftSnapshot(readerItem(findings[readerDraftUndo.i]))!==readerDraftUndo.after)readerDraftUndo=null
 const qty=(n,word)=>n+' '+word+(n===1?'':'s')
 const local=(status,label)=>{
   const rows=all.filter(({item})=>readerItem(item).status===status)
   return rows.length?'<details class="my-list" '+(status==='later'?'open':'')+'><summary>'+label+' ('+rows.length+')</summary>'+
     rows.map(({item:f,i})=>'<a href="#reader/review/'+i+'"><b>'+e(readerPRName(readerFindingPr(f)))+'</b><span>'+e(f.title)+'</span>'+readerDraftIcon('edit')+'</a>').join('')+'</details>':''
 }
 const body=groups.map(({pr,files,count})=>'<section class="my-group"><div class="my-group-heading"><h2><span>'+readerDraftIcon('branch')+prReference(pr)+'</span> '+e(pr.short||pr.title)+'</h2><small>'+qty(count,'comment')+'</small></div>'+
   [...files].map(([path,rows])=>'<section class="my-file"><h3>'+readerDraftIcon('file')+'<code>'+e(path)+'</code></h3>'+
      rows.map(row=>row.lineNote?readerDraftLine(row):readerDraftComment(row)).join('')+'</section>').join('')+'</section>').join('')
 const undo=readerDraftUndo?'<div class="my-removed" role="status">Comment removed. The finding is open again. <button type="button" data-reader-undo>'+readerDraftIcon('undo')+'Undo</button></div>':''
 const sub=count?qty(count,'comment')+(groups.length===1?' on '+prReference(groups[0].pr):' across '+qty(groups.length,'pull request')):'No comments added yet'
 const lists=local('later','Saved for later')+local('dismissed','Dismissed')
 return '<div class="reader-draft"><div class="my-head"><div><h1>My review</h1><p>'+sub+'</p></div>'+
   '<button type="button" class="my-solid my-copy" data-reader-copy '+(!count||readerDraftEdit||readerDraftLineEdit?'disabled':'')+'>'+readerDraftIcon('copy')+'Copy entire review</button></div>'+
   '<div class="my-feedback" role="status" aria-live="polite"></div>'+
   '<div class="reader-copy-fallback" hidden><label for="reader-copy-text">Select and copy the full review</label><textarea id="reader-copy-text" readonly rows="9"></textarea></div>'+
   (count?'<p class="my-helper">'+(readerDraftEdit||readerDraftLineEdit?'Save or cancel your changes before copying.':'Only the comments below are copied as Markdown. Nothing is posted to GitHub.')+'</p>':
    '<section class="my-empty reader-draft-empty"><span>'+readerDraftIcon('comment')+'</span><h2>Collect your comments here</h2><p>Choose a comment on a finding or add a line note in the diff. Your comments appear here.</p>'+readerLink('review','Go to findings','my-solid')+'</section>')+
   undo+body+
   (lists||state.staleNotes.some(row=>row.readerDraft)?'<aside class="my-local"><h2>'+readerDraftIcon('comment')+'Only for you</h2><p>These findings and your private notes stay out of the copied review.</p>'+lists+readerStaleDrafts()+'</aside>':'')+
   (count?'<footer>'+readerLink('review','Back to findings','plain')+'</footer>':'')+'</div>'
}
function readerDraftRefresh(selector){
 const row=document.querySelector(selector),top=row?.getBoundingClientRect().top
 render(true)
 const next=document.querySelector(selector)
 if(next&&top!==undefined)window.scrollBy(0,next.getBoundingClientRect().top-top)
 next?.focus({preventScroll:true})
}
document.addEventListener('input',ev=>{
 if(ev.target.id==='reader-line-edit'&&readerDraftLineEdit){
   readerDraftLineEdit.text=ev.target.value
   const saveButton=document.querySelector('[data-reader-line-save]')
   if(saveButton)saveButton.disabled=!readerDraftLineEdit.text.trim()
 }

 if(ev.target.id==='reader-draft-edit'&&readerDraftEdit){
   readerDraftEdit.text=ev.target.value
   const saveButton=document.querySelector('[data-reader-save]')
   if(saveButton)saveButton.disabled=!readerDraftEdit.text.trim()
 }
})
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('.reader-draft button')
 if(!b)return
 if(b.hasAttribute('data-reader-copy')){
   if(!readerReviewCount()||readerDraftEdit||readerDraftLineEdit)return
   const page=b.closest('.reader-draft'),wrap=page.querySelector('.reader-copy-fallback'),field=page.querySelector('#reader-copy-text'),feedback=page.querySelector('.my-feedback')
   const text=readerMarkdown()
   const copied=await copyReaderText(text,b,field,()=>{wrap.hidden=false},()=>{wrap.hidden=true})
   if(copied&&page.isConnected)feedback.textContent='Review copied to the clipboard.'
   return
 }
 if(b.hasAttribute('data-reader-line-edit')||b.hasAttribute('data-reader-line-remove')||
    b.hasAttribute('data-reader-line-save')||b.hasAttribute('data-reader-line-cancel')||b.hasAttribute('data-reader-line-open')){
   const key=b.dataset.readerLineEdit??b.dataset.readerLineRemove??b.dataset.readerLineOpen??readerDraftLineEdit?.key
   const row=readerLineRows().find(x=>x.key===key)
   if(b.hasAttribute('data-reader-line-open')&&row?.file){openFile(row.file,row.status==='stale'?'':String(row.a),row.side);return}
   if(b.hasAttribute('data-reader-line-edit')&&row){
     readerDraftLineEdit={key:row.key,text:row.body,snapshot:readerLineSnapshot(row)}
     readerDraftRefresh('#reader-line-edit');return
   }
   if(b.hasAttribute('data-reader-line-cancel')){readerDraftLineEdit=null;render(true);return}
   if(b.hasAttribute('data-reader-line-save')&&readerDraftLineEdit){
     if(row&&readerLineSnapshot(row)===readerDraftLineEdit.snapshot&&readerDraftLineEdit.text.trim())readerChangeLine(row,readerDraftLineEdit.text.trim())
     readerDraftLineEdit=null;render(true);return
   }
   if(b.hasAttribute('data-reader-line-remove')&&row){readerChangeLine(row,null);readerDraftLineEdit=null;render(true);return}
   return
 }
 const id=+(b.dataset.readerEdit??b.dataset.readerRemove??readerDraftEdit?.i??readerDraftUndo?.i??-1)
 const f=findings[id],item=f?readerItem(f):null
 if(b.hasAttribute('data-reader-edit')&&item&&readerIncluded(f)){
   readerDraftEdit={i:id,text:item.added.body,snapshot:readerDraftSnapshot(item)}
   readerDraftRefresh('#reader-draft-edit')
 }else if(b.hasAttribute('data-reader-save')&&readerDraftEdit&&item){
   if(readerDraftSnapshot(item)!==readerDraftEdit.snapshot||!readerDraftEdit.text.trim()){readerDraftEdit=null;render(true);return}
   const body=readerDraftEdit.text.trim(),mode=item.added.mode
   item.text[mode]=body;item.added={mode,body};item.mode=mode;item.status='added'
   readerDraftEdit=null;save();readerDraftRefresh('[data-reader-edit="'+id+'"]')
 }else if(b.hasAttribute('data-reader-cancel')){
   readerDraftEdit=null;render(true)
 }else if(b.hasAttribute('data-reader-remove')&&item&&readerIncluded(f)){
   const previous=JSON.parse(JSON.stringify(item))
   item.status='open';item.added=null;delete item.mode
   readerDraftUndo={i:id,previous,after:readerDraftSnapshot(item)}
   readerDraftEdit=null;save();render(true)
 }else if(b.hasAttribute('data-reader-undo')&&readerDraftUndo){
   const {i,previous,after}=readerDraftUndo,record=readerItem(findings[i])
   if(readerDraftSnapshot(record)===after){
     const note=record.note
     state.readerItems[findings[i].id]={...previous,note}
     save()
   }
   readerDraftUndo=null;render(true)
 }
})

try{
 if(window.parent!==window)window.parent.addEventListener('review-map:line-notes',()=>{
   if(location.hash==='#reader/decision'&&!readerDraftLineEdit&&!readerDraftEdit)render(true)
 })
}catch{}
