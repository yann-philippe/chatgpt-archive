const button=document.querySelector('button'),status=document.querySelector('#status');
button.onclick=()=>{
 // Demande immédiate dans le clic, avant tout await. Un refus ou une erreur ne bloque pas l'export.
 const permission=chrome.permissions.request({origins:['https://*/*']}).catch(()=>false);
 button.disabled=true;
 (async()=>{try{
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 if(!/^https:\/\/(chatgpt\.com|chat\.openai\.com)(\/|$)/.test(tab?.url||''))throw Error('Ouvre une conversation sur chatgpt.com.');
 // Injection sans attendre la réponse à la permission : l'export démarre même si la fenêtre se ferme.
 await chrome.scripting.executeScript({target:{tabId:tab.id},files:['vendor/marked.umd.js','media.js','history.js','collector.js','export.js']});
 status.textContent='Préparation lancée dans la conversation.';
 const granted=await permission;
 if(!granted)status.textContent+=' Accès aux hébergeurs refusé : seules les images accessibles depuis la page seront récupérées.';
 }catch(e){status.textContent=e.message;}finally{button.disabled=false;}})();
};
