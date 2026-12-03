const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const box={setTimeout};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../collector.js'),'utf8'),box);
const {Timeline,findScroller,walk}=box.ChatArchiveCollector;
const records=Array.from({length:1200},(_,i)=>({key:i%7===0?'Oui':String(i),number:null,position:i}));
const timeline=new Timeline();timeline.add(records.slice(600,630),'up');
for(let i=585;i>=0;i-=15)timeline.add(records.slice(i,i+30),'up');
for(let i=0;i<records.length;i+=15)timeline.add(records.slice(i,i+30),'down');
assert.equal(timeline.items.length,1200);assert.equal(timeline.items[0].position,0);assert.equal(timeline.items.at(-1).position,1199);assert.equal(timeline.joinsWithoutOverlap,0);
for(let i=0;i<1200;i++)assert.equal(timeline.items[i].position,i);
const numbered=new Timeline();numbered.add([{key:'m9',number:9},{key:'m10',number:10}]);numbered.add([{key:'m0',number:0},{key:'m1',number:1}],'up');assert.equal(numbered.ordered()[0].number,0);
const page={scrollHeight:800,clientHeight:800};
const conversation={scrollHeight:25000,clientHeight:800,clientWidth:1000,parentElement:null,closest:()=>null};
const small={scrollHeight:6000,clientHeight:500,clientWidth:240,parentElement:null,closest:()=>null};
const main={scrollHeight:800,clientHeight:800,parentElement:page,querySelectorAll:()=>[small,conversation]};
assert.equal(findScroller(main,{document:{scrollingElement:page},getStyle:()=>({overflowY:'auto'})}),conversation);
const child={parentElement:conversation};assert.equal(findScroller(child,{document:{scrollingElement:page},getStyle:()=>({overflowY:'auto'})}),conversation);
(async()=>{
 const scroll={scrollTop:20000,scrollHeight:24000,clientHeight:800};const t=new Timeline();let enlarged=false,waits=0;
 const result=await walk(scroll,{maxSteps:2000,wait:async()=>{
   // Des messages plus anciens sont ajoutés quand on atteint le premier bord.
   waits++;if(!enlarged&&scroll.scrollTop===0){enlarged=true;scroll.scrollHeight+=4000;scroll.scrollTop=4000;}
 },capture:direction=>{const start=Math.min(1170,Math.floor(scroll.scrollTop/(scroll.scrollHeight-scroll.clientHeight)*1170));t.add(records.slice(start,start+30),direction);return String(start);}});
 assert.equal(result.top,true);assert.equal(result.bottom,true);assert.equal(enlarged,true);assert.equal(t.items.length,1200);assert.equal(t.items[0].position,0);assert.equal(t.items.at(-1).position,1199);assert(waits>100);
 const limited=await walk({scrollTop:500,scrollHeight:10000,clientHeight:200},{capture:()=>'',wait:async()=>{},maxSteps:1});assert.equal(limited.top,false);assert.equal(limited.bottom,false);
 console.log('PASS : 1200 messages virtualisés, « Oui » répété, ordre chronologique, conteneur descendant, chargement ancien, défilement des deux bords, limite signalée.');
})().catch(e=>{console.error(e);process.exit(1)});
