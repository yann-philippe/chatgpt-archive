chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg.type!=='archive-image')return;
 if(!sender.tab||!/^https:\/\/(chatgpt\.com|chat\.openai\.com)\//.test(sender.tab.url||'')){reply({error:'Origine refusée'});return;}
 (async()=>{try{const u=new URL(msg.url);if(u.protocol!=='https:')throw Error('URL non HTTPS');const r=await fetch(u.href,{credentials:'include',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('HTTP '+r.status);const blob=await r.blob();if(!blob.type.startsWith('image/'))throw Error('Réponse non image');if(blob.size>40*1024*1024)throw Error('Image supérieure à 40 Mo');const bytes=new Uint8Array(await blob.arrayBuffer());let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));reply({data:'data:'+blob.type+';base64,'+btoa(s)});}catch(e){reply({error:e.message});}})();return true;
});
