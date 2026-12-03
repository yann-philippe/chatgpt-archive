const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const box={URL,AbortSignal,location:{href:'https://chatgpt.com/c/abc'},document:{cookie:'_account=acc-123; oai-did=dev-1'},marked:require('../vendor/marked.umd.js')};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../history.js'),'utf8'),box);
const h=box.ChatArchiveHistory;
// Citations : marqueur remplacé par son lien, résidus supprimés, référence vide ignorée.
const text='Paris est la capitaleciteturn0search0. Voir aussi 【3†source】 fin.';
const refs=[{matched_text:'citeturn0search0',alt:' ([Wikipédia](https://fr.wikipedia.org))'},{matched_text:' ',alt:''}];
assert.equal(h.cleanCitations(text,refs),'Paris est la capitale ([Wikipédia](https://fr.wikipedia.org)). Voir aussi  fin.');
assert.equal(h.cleanCitations('AxyB'),'AB');
// Messages de raisonnement exclus.
const data={id:'abc',current_node:'c',mapping:{r:{id:'r',parent:null},a:{id:'a',parent:'r',message:{id:'a',author:{role:'user'},content:{content_type:'text',parts:['*pas* du `markdown`\nligne 2']}}},b:{id:'b',parent:'a',message:{id:'b',author:{role:'assistant'},content:{content_type:'thoughts',thoughts:[{content:'secret'}]}}},c:{id:'c',parent:'b',message:{id:'c',author:{role:'assistant'},content:{content_type:'text',parts:['**Réponse**']}}}}};
const parsed=h.parseConversation(data,'abc');assert.equal(parsed.records.length,2);
// Texte utilisateur brut, réponse en Markdown.
const user=h.renderRecord(parsed.records[0]);assert(user.includes('*pas* du `markdown`<br>ligne 2'));assert(!user.includes('<em>'));
assert(h.renderRecord(parsed.records[1]).includes('<strong>Réponse</strong>'));
(async()=>{
 const seen=[];const fetcher=async(url,o)=>{seen.push(o.headers);return {ok:true,json:async()=>url.endsWith('/session')?{accessToken:'T'}:data};};
 const loaded=await h.load('https://chatgpt.com/g/g-p-123/c/abc',{fetcher});assert(loaded);
 assert.equal(seen[1]['ChatGPT-Account-Id'],'acc-123');assert.equal(seen[1]['OAI-Device-Id'],'dev-1');assert.equal(seen[1].Authorization,'Bearer T');
 let reason='';assert.equal(await h.load('https://chatgpt.com/c/abc',{fetcher:async()=>({ok:false,status:401}),onError:m=>reason=m}),null);assert.equal(reason,'HTTP 401');
 console.log('PASS : citations nettoyées, raisonnement exclu, texte utilisateur brut, en-têtes espace de travail, conversation de projet, raison du repli.');
})().catch(e=>{console.error(e);process.exit(1)});
