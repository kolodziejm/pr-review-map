/* Pull request URLs are provided by the authoring step. Never link arbitrary URLs. */
function safePRUrl(value){
 if(typeof value!=='string')return ''
 const m=/^https:\/\/github\.com\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/pull\/([1-9][0-9]*)\/?$/.exec(value)
 return m&&m[1]!=='.'&&m[1]!=='..'&&m[2]!=='.'&&m[2]!=='..'?value.replace(/\/$/,''):''
}
function prRecord(value){
 return typeof value==='string'?byPR.get(value):value
}
function prReference(value){
 const p=prRecord(value), label=prLabel(p||{id:value}),url=safePRUrl(p?.url)
 return url?'<a class="pr-reference" href="'+e(url)+'" target="_blank" rel="noopener noreferrer" aria-label="'+e(label+' on GitHub (opens in a new tab)')+'">'+e(label)+'</a>':e(label)
}
function prMarkdown(value){
 const p=prRecord(value),label=prLabel(p||{id:value}),url=safePRUrl(p?.url)
 return url?'['+String(label).replace(/[\\[\]]/g,'\\$&')+']('+url+')':label
}
