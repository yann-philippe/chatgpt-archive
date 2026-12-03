const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path');
const box={document:{createElement:()=>({})}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../media.js'),'utf8'),box);
const media=box.ChatArchiveMedia;
function image(src,{width=500,height=300,alt='',name='',attrs={}}={}){
 const parent={textContent:name,getAttribute:()=>'',parentElement:null};
 return {currentSrc:src,complete:false,naturalWidth:1200,naturalHeight:800,parentElement:parent,
 getAttribute:key=>({src,alt,...attrs}[key]??null),getBoundingClientRect:()=>({width,height}),closest:()=>null};
}
assert.equal(media.classify(image('https://chatgpt.com/assets/pdf-icon-abc.svg',{width:20,height:20,name:'Journal.pdf'})).kind,'file-icon');
assert.equal(media.classify(image('https://chatgpt.com/assets/abc123.png',{width:24,height:24,name:'Archive.docx'})).kind,'file-icon');
assert.equal(media.classify(image('data:image/png;base64,AAA',{width:20,height:20,name:'Journal.pdf'})).kind,'file-icon');
assert.equal(media.classify(image('https://images.example.com/acrobat-logo.png',{width:20,height:20})).kind,'file-icon');
assert.equal(media.classify(image('https://example.com/photo-acrobat-on-rope.jpg')).kind,'content');
assert.equal(media.classify(image('data:image/png;base64,AAA',{width:24,height:24,alt:'Acrobat'})).kind,'file-icon');
assert.equal(media.classify(image('https://cdn.oaiusercontent.com/logo-acrobat.png',{width:500,height:500,alt:'Logo Acrobat',name:'logo-acrobat.png'})).kind,'content');
assert.equal(media.classify(image('https://cdn.oaiusercontent.com/photo.jpeg',{width:70,height:70,name:'Portrait.jpeg'})).kind,'content');
assert.equal(media.classify(image('blob:https://chatgpt.com/123',{width:400,height:600})).kind,'content');
assert.equal(media.classify(image('data:image/png;base64,AAA',{width:200,height:300})).kind,'content');
assert.equal(media.classify(image('https://chatgpt.com/assets/chevron.svg',{width:16,height:16})).kind,'ui-icon');
// Chaque copie reçoit sa propre URL et sa propre taille, même si l'autre image est une icône.
const photos=[image('https://chatgpt.com/assets/pdf-icon.svg',{width:20,height:20}),image('data:image/png;base64,PHOTO',{width:320,height:200})];
const copies=photos.map(()=>({attributes:{},setAttribute(k,v){this.attributes[k]=v}}));
media.snapshot({querySelectorAll:s=>s==='img'?photos:[]},{querySelectorAll:s=>s==='img'?copies:[]});
assert.equal(copies[0].attributes['data-archive-kind'],'file-icon');
assert.equal(copies[0].attributes.width,'20');
assert.equal(copies[1].attributes['data-archive-kind'],'content');
assert.equal(copies[1].attributes['data-archive-loaded'],'data:image/png;base64,PHOTO');
assert.equal(copies[1].attributes.width,'320');
assert.equal(copies[1].attributes['data-archive-source'],'data:image/png;base64,PHOTO');
console.log('PASS : icônes PDF/Word/base64, photo de logo conservée, vignette photo, blob, photo base64, icône UI, appariement et taille.');
let attachment;
box.document.createElement=()=>({setAttribute(){},textContent:''});
const fileIcon={getAttribute:key=>key==='data-archive-kind'?'file-icon':key==='data-archive-file-name'?'Journal.pdf':'',replaceWith:n=>attachment=n};
let removed=false;
const avatar={getAttribute:()=> 'ui-icon',remove:()=>removed=true};
const count=media.removeIcons({querySelectorAll:()=>[fileIcon,avatar]});
assert.equal(attachment.textContent,'[Pièce jointe : Journal.pdf]');
assert.equal(removed,true);assert.equal(count.files,1);assert.equal(count.ui,1);
console.log('PASS : icône Acrobat remplacée par le nom du fichier ; avatar retiré.');

const rootPhoto=image('data:image/png;base64,ROOTPHOTO',{width:220,height:150});rootPhoto.tagName='IMG';rootPhoto.querySelectorAll=()=>[];
const rootCopy={attributes:{},setAttribute(k,v){this.attributes[k]=v}};
media.snapshot(rootPhoto,{querySelectorAll:s=>s==='img'?[rootCopy]:[]});
assert.equal(rootCopy.attributes['data-archive-loaded'],'data:image/png;base64,ROOTPHOTO');
assert.equal(rootCopy.attributes.width,'220');
console.log('PASS : image isolée conservée dans le découpage en blocs.');
