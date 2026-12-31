/* Guided reader. Legacy routes and their state remain available in the same workspace. */
const readerEnabled=!!data.v2?.reader
const readerState=state
const readerGroups=(()=>{
 const groups=new Map()
 for(const c of data.v2?.reader?.chapters||[]){
   const p=byPR.get(c.pr), id=p?.id||''
   if(!groups.has(id))groups.set(id,{id,name:p?.short||p?.name||'Across pull requests',stories:[]})
   groups.get(id).stories.push(c.story)
 }
 return [...groups.values()]
})()
function readerIcon(name,size=18){
 const aliases={overview:'home',read:'book',review:'code',decision:'check',pr:'branch',full:'file',go:'arrow',back:'back',next:'right',down:'right',file:'file',check:'check',alert:'flag',flag:'flag',copy:'file',download:'arrow',question:'chat',edit:'code',clock:'clock',x:'x'}
 return icon(aliases[name]||'file').replace('<svg ','<svg width="'+size+'" height="'+size+'" ')
}
function readerRoute(route){
 const [kind,id]=String(route).split('/')
 return 'reader'+(kind==='overview'?'':'/'+(kind==='read'?'story':kind)+(id===undefined?'':'/'+encodeURIComponent(id)))
}
function readerLink(route,label,cls='primary'){return link(readerRoute(route),e(label),cls)}
function readerOpen(route,label){return link(route,e(label)+' '+icon('external'),'plain')}
function readerDiff(anchor,label='Show implementation'){
 if(!anchor||!fileMap.has(anchor.file||anchor.ref))return ''
 const step={...anchor,file:anchor.file||anchor.ref}
 return '<details class="reader-implementation"><summary>'+icon('code')+' '+e(label)+'</summary>'+snippet(step)+
   fileButton(step.file,'Open full diff '+icon('arrow'),step.line,step.side)+'</details>'
}
const readerVerdicts=()=>state.readerVerdicts||(state.readerVerdicts=Object.create(null))
const readerFindingPr=f=>fileMap.get(f.file)?.pr
const readerDone=f=>readerItem(f).status!=='open'
function readerHeader(){return readerWorkspaceHeader()}
const readerPROrder=()=>[...new Set([...readerGroups.map(g=>g.id),...prs.map(p=>p.id)])].map(id=>byPR.get(id)).filter(Boolean)
function readerPage(route){
 const parts=route.split('/'),section=parts[1],arg=parts[2],i=Number(arg)
 const validStory=section==='story'&&stories[i]&&data.v2.reader.chapters.some(c=>c.story===i)
 const validReview=section==='review'&&findings[i]&&readerActive(findings[i])
 let name='Workspace',body
 if(validStory){
   state.readerCursor.story=i;save();name=stories[i].title
   body=readerStory(i,data.v2.reader.chapters.find(c=>c.story===i)?.pr)
 }else if(section==='review'&&!validReview){name='Findings';body=readerWorkspaceFindings()}
 else if(section==='review'){
   if(validReview){state.readerCursor.finding=i;save()}
   name='Review findings';body=readerReview(validReview?i:undefined)
 }else if(section==='decision'){name='My review';body=readerDecision()}
 else if(!section){name='Now';body=readerWorkspaceNow()}
 else{body=readerWorkspacePage(section,parts);name=section==='change'?wsLabel(byPR.get(wsDecode(arg))):section}
 return {name,html:'<div class="rm-reader ws-reader">'+readerWorkspaceSidebar()+'<div class="ws-main">'+readerHeader()+'<div class="rm-page">'+body+'</div></div></div>'}
}
document.addEventListener('click',ev=>{
 const el=ev.target.closest('[data-reader-read]')
 if(el){state.readerChapters[el.dataset.readerRead]=true;save()}
})
