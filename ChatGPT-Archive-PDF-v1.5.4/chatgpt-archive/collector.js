/* Collecte indépendante du conteneur de défilement et de la virtualisation. */
(() => {
  class Timeline {
    constructor(){this.items=[];this.joinsWithoutOverlap=0;}
    add(window, direction='down') {
      if (!window.length) return;
      if (!this.items.length) {this.items=[...window];return;}
      const positions=new Map();this.items.forEach((r,i)=>{if(!positions.has(r.key))positions.set(r.key,[]);positions.get(r.key).push(i);});
      const candidates=new Set();window.forEach((r,j)=>{for(const i of positions.get(r.key)||[])candidates.add(i-j);});
      let best=null,score=-1;
      for(const start of candidates){
        const left=Math.max(0,start),right=Math.min(this.items.length,start+window.length);let valid=true;
        for(let i=left;i<right;i++)if(this.items[i].key!==window[i-start].key){valid=false;break;}
        const overlap=right-left;
        if(valid&&(overlap>score||(overlap===score&&(direction==='up'?start<best:start>best)))){best=start;score=overlap;}
      }
      if(best===null){this.joinsWithoutOverlap++;if(direction==='up')this.items.unshift(...window);else this.items.push(...window);return;}
      const from=Math.min(0,best),to=Math.max(this.items.length,best+window.length),merged=[];
      for(let i=from;i<to;i++)merged.push(i>=best&&i<best+window.length?window[i-best]:this.items[i]);
      this.items=merged;
    }
    ordered(){
      // Les numéros de tour sont une preuve d'ordre plus forte que la position d'un DOM recyclé.
      if(this.items.every(r=>Number.isInteger(r.number))){const map=new Map();this.items.forEach(r=>map.set(r.number,r));return [...map.values()].sort((a,b)=>a.number-b.number);}
      return this.items;
    }
  }
  function findScroller(first, {document:doc=document, getStyle=getComputedStyle, all=[]}={}) {
    const usable=el=>el&&el!==doc.scrollingElement&&el.clientHeight>80&&el.scrollHeight>el.clientHeight+4&&/(auto|scroll|overlay)/.test(getStyle(el).overflowY);
    for(let node=first;node;node=node.parentElement||node.getRootNode?.().host)if(usable(node))return node;
    const descendants=[...(first.querySelectorAll?.('*')||[]),...all].filter(usable).filter(el=>!el.closest?.('nav,aside,form,[data-chat-archive-ui]'));
    descendants.sort((a,b)=>((b.clientWidth||0)*b.clientHeight)-((a.clientWidth||0)*a.clientHeight));
    return descendants[0]||doc.scrollingElement;
  }
  async function walk(scroll, {capture, onProgress=()=>{}, check=()=>{}, wait=ms=>new Promise(r=>setTimeout(r,ms)), maxSteps=5000, edgePolls=5}={}) {
    const result={top:false,bottom:false,steps:0};
    for(const direction of ['up','down']){
      let stable=0,lastSignature='';
      for(let step=0;step<maxSteps;step++){
        check();capture(direction);const before=scroll.scrollTop,max=Math.max(0,scroll.scrollHeight-scroll.clientHeight);
        const edge=direction==='up'?before<=2:before>=max-2;
        if(!edge){scroll.scrollTop=direction==='up'?Math.max(0,before-Math.max(80,scroll.clientHeight*.55)):Math.min(max,before+Math.max(80,scroll.clientHeight*.55));stable=0;}
        // Attendre le rendu React et les observateurs lazy avant la capture suivante.
        await wait(edge?700:400);check();const signature=capture(direction)||'';
        const nextMax=Math.max(0,scroll.scrollHeight-scroll.clientHeight);
        const stillEdge=direction==='up'?scroll.scrollTop<=2:scroll.scrollTop>=nextMax-2;
        const stamp=scroll.scrollHeight+':'+signature;
        if(stillEdge&&stamp===lastSignature)stable++;else stable=0;
        lastSignature=stamp;result.steps++;onProgress(direction,scroll,nextMax);
        if(stable>=edgePolls){result[direction==='up'?'top':'bottom']=true;break;}
      }
    }
    return result;
  }
  globalThis.ChatArchiveCollector={Timeline,findScroller,walk};
})();
