import {photo} from './pose.js';
import {results,paint} from './geometry.js';
const $=id=>document.getElementById(id);
const status=text=>$('status').textContent=text;
const canvas=$('canvas'),views=['Front','Back','Side'];
let kind,records=[],s,zoom=1,x=0,y=0,tool='mark',draft=[],transform,drag,version=0;
function show(id){
  for(const name of ['start','intake','workspace'])$(name).hidden=name!==id;
  status('');window.scrollTo(0,0);
}
$('home').onclick=()=>{version++;records=[];s=null;$('slots').replaceChildren();show('start')};
document.querySelectorAll('[data-kind]').forEach(button=>button.onclick=()=>{
  kind=button.dataset.kind;
  const phone=kind==='Camera';
  $('kind').textContent=phone?'POSTURE PHOTOS':kind.toUpperCase();
  $('heading').textContent=phone?'Three views, one posture':'Open spine '+kind+' images';
  $('guide').textContent=phone?'Stand upright in fitted clothing. Keep the camera level and include your head, shoulders and hips. Use the same distance for all three photos.':'Select up to 8 de-identified views of the spine. Confirm the projection and mark landmarks on each image.';
  $('privacy').textContent=phone?'Photos stay in this browser. JPEG, PNG or WebP · 12 MB each.':'Images are sent to the analysis service for temporary processing. Single-frame uncompressed DICOM, JPEG, PNG or WebP · 20 MB each.';
  $('slots').replaceChildren();
  for(const label of phone?views:[kind]){
    const box=document.createElement('label');
    box.innerHTML='<b>'+label+'</b><input type="file" accept="image/jpeg,image/png,image/webp'+(phone?'':',.dcm,.dicom,.ima')+'"><span></span>';
    const input=box.querySelector('input');input.multiple=!phone;
    input.onchange=()=>{box.lastChild.textContent=input.files.length?'Ready to check':'';status('')};
    $('slots').append(box);
  }
  $('run').disabled=false;show('intake');
});
async function medical(file) {
  const form=new FormData();form.set('kind',kind);form.set('image',file);
  const response=await fetch('/api/analyze',{method:'POST',body:form,signal:AbortSignal.timeout(105000)});
  const r=await response.json().catch(()=>({}));
  if(!response.ok||!r.pixels)throw Error(typeof r.detail==='string'?r.detail:'Screening unavailable. Retry after the service starts.');
  const image=new Image();image.src='data:image/png;base64,'+r.pixels;
  await image.decode();delete r.pixels;
  return {...r,image,points:[]};
}
$('run').onclick=async()=>{
  const id=++version;
  const camera=kind==='Camera';
  const inputs=Array.from($('slots').querySelectorAll('input'));
  const files=inputs.flatMap(el=>Array.from(el.files));
  if(camera?files.length!==3:files.length<1||files.length>8)return status(camera?'Select one front, one back and one side photo.':'Select 1–8 images.');
  const next=[];
  let label='';
  $('run').disabled=true;inputs.forEach(input=>input.disabled=true);
  try {
    for(const [i,file] of files.entries()){
      if(id!==version)return;
      label=camera?views[i]:'Image '+(i+1);
      status('Checking '+label+'…');
      if(!file.size||file.size>(camera?12:20)*1e6)throw Error('Check file size.');
      const rec=camera?await photo(file,label):await medical(file);
      if(camera&&next.some(a=>a.fingerprint.reduce((sum,v,j)=>sum+Math.abs(v-rec.fingerprint[j]),0)/576<3))
        throw Error('Duplicate or nearly identical photo. Use three distinct views.');
      next.push({...rec,label,marks:[],bright:100,contrast:100,confirmed:false,kind});
    }
    if(id!==version)return;
    records=next;
    $('study').replaceChildren(...records.map((r,i)=>new Option(r.label,i)));
    show('workspace');select(0);
  }catch(e){if(id===version)status('Rejected or unavailable · '+label+' — '+e.message)}
  finally{inputs.forEach(input=>input.disabled=false);if(id===version)$('run').disabled=false}
};
$('replace').onclick=()=>{s=null;records=[];show('intake')};
$('study').onchange=()=>select(+$('study').value);
function select(index){
  s=records[index];draft=[];drag=null;
  $('state').textContent=s.status;
  $('reason').textContent=s.reason;
  $('metadata').textContent=[...Object.entries(s.info).map(([k,v])=>k+': '+v),s.spacing?s.spacing.join(' × ')+' mm/px':'Pixel units only'].join(' · ');
  const options=s.auto?[s.view]:kind==='MRI'?['','Sagittal','Axial','Coronal']:['','Frontal','Lateral'];
  $('view').replaceChildren(...options.map(v=>new Option(v||'Choose a projection',v)));
  $('view').value=s.view;$('view').disabled=!!s.auto;
  $('confirmText').textContent=s.auto?'I checked this view and its landmarks.':'I verified the spine, modality and projection.';
  $('bright').value=s.bright;$('contrast').value=s.contrast;
  $('confirm').checked=s.confirmed;
  methods();fit();
}
$('view').onchange=()=>{
  s.view=$('view').value;s.marks=[];draft=[];s.confirmed=false;$('confirm').checked=false;methods();
};
$('confirm').onchange=()=>{s.confirmed=$('confirm').checked;status('');draw()};
const help={
 'Distance':'Select two endpoints.',
 'Area':'Trace a non-crossing polygon. Choose Finish to close.',
 'Disc height':'Mark facing endplates above and below one disc at the same level across its width.',
 'Cobb angle':'On a standing frontal film, mark two points on the upper endplate, then two on the lower endplate of the selected curve.',
 'Centerline':'Mark at least three vertebral centers from top to bottom, then Finish.'
};
function methods(){
  const list=['Distance','Area'];
  if(!s.auto&&s.view!=='Axial')list.unshift('Centerline');
  if(kind==='MRI'&&s.view==='Sagittal')list.unshift('Disc height');
  if(kind==='X-ray'&&s.view==='Frontal')list.unshift('Cobb angle');
  $('method').replaceChildren(...list.map(v=>new Option(v,v)));
  s.method=list[0];setTool(s.auto?'edit':'mark');
}
function setTool(name){
  tool=name;draft=[];drag=null;
  for(const id of ['edit','pan'])$(id).classList.toggle('selected',name===id);
  $('help').textContent=name==='edit'?'Drag gold points to correct them. Choose a measurement to draw.':name==='pan'?'Drag to move. Click Pan again to measure.':help[s.method];
  draw();
}
$('method').onchange=()=>{s.method=$('method').value;setTool('mark')};
$('mark').onclick=()=>setTool('mark');
for(const name of ['pan','edit'])$(name).onclick=()=>setTool(tool===name?'mark':name);
function draw(){
  if(!s||$('workspace').hidden)return;
  const w=canvas.clientWidth,h=canvas.clientHeight,r=devicePixelRatio||1;
  canvas.width=w*r;canvas.height=h*r;
  const ctx=canvas.getContext('2d');ctx.scale(r,r);
  transform=paint(ctx,s,w,h,zoom,x,y,true,draft);
  $('zoom').textContent=Math.round(zoom*100)+'%';
  $('confirm').disabled=!s.view;
  $('tools').disabled=!s.confirmed;
  $('edit').disabled=!s.auto&&!s.marks.length;
  $('finish').disabled=draft.length<3||!['Area','Centerline'].includes(s.method);
  $('pdf').disabled=!!draft.length||records.some(a=>!a.confirmed||(!a.auto&&!a.marks.length));
  $('pdf').title='Confirm all views and complete measurements on every image.';
  $('results').replaceChildren();
  if(s.confirmed)for(const [name,val,desc] of results(s)){
    const p=document.createElement('p'),b=document.createElement('b');
    b.textContent=name+' · '+val;p.append(b,desc);$('results').append(p);
  }
  $('progress').textContent=records.filter(a=>a.confirmed&&(a.auto||a.marks.length)).length+' / '+records.length+' ready · Check all views and complete each measurement before export.';
}
function fit(){zoom=1;x=y=0;draw()}
function change(k){zoom=Math.max(1,Math.min(10,zoom*k));if(zoom===1)x=y=0;draw()}
$('plus').onclick=()=>change(1.25);$('minus').onclick=()=>change(.8);$('fit').onclick=fit;
canvas.onwheel=e=>{e.preventDefault();change(e.deltaY<0?1.15:1/1.15)};
for(const key of ['bright','contrast'])$(key).oninput=()=>{s[key]=+$(key).value;draw()};
$('undo').onclick=()=>{(draft.length?draft:s.marks).pop();if(!s.auto&&!s.marks.length&&tool==='edit')setTool('mark');draw()};
$('reset').onclick=()=>{draft=[];s.marks=[];setTool('mark')};
$('finish').onclick=()=>{s.marks.push({name:s.method,points:draft});draft=[];draw()};
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
canvas.onpointerdown=e=>{
  const q=[e.offsetX,e.offsetY];canvas.setPointerCapture(e.pointerId);
  if(tool==='pan'){drag={origin:[e.clientX-x,e.clientY-y]};return}
  if(tool==='edit'){
    const pts=[...s.points,...s.marks.flatMap(a=>a.points)];
    const p=pts.sort((a,b)=>distance(transform.pos(a),q)-distance(transform.pos(b),q))[0];
    if(p&&distance(transform.pos(p),q)<24)drag={p};
    return;
  }
  if(!s.confirmed)return status('Confirm this view before adding measurements.');
  const p=transform.local(...q);
  if(p[0]<0||p[0]>s.image.width||p[1]<0||p[1]>s.image.height)return;
  if(draft.length&&distance(p,draft.at(-1))<.1)return;
  if(s.method==='Centerline'&&draft.length&&p[1]<=draft.at(-1)[1])return status('Select centers from top to bottom.');
  status('');draft.push(p);
  if(draft.length===({'Cobb angle':4,'Distance':2,'Disc height':2}[s.method]))$('finish').onclick();
  draw();
};
canvas.onpointermove=e=>{
  if(!drag)return;
  if(drag.origin){x=e.clientX-drag.origin[0];y=e.clientY-drag.origin[1]}
  else{
    const p=transform.local(e.offsetX,e.offsetY);
    if(p[0]<0||p[0]>s.image.width||p[1]<0||p[1]>s.image.height)return;
    for(const m of s.marks){
      const i=m.points.indexOf(drag.p);
      if(i<0)continue;
      if(m.name==='Centerline'&&((i&&p[1]<=m.points[i-1][1])||(i<m.points.length-1&&p[1]>=m.points[i+1][1])))return;
      if(m.points.some(a=>a!==drag.p&&distance(a,p)<.1))return;
    }
    drag.p.splice(0,2,...p);
    if(s.auto){s.corrected=true;s.confirmed=false;$('confirm').checked=false}
  }
  draw();
};
canvas.onlostpointercapture=()=>drag=null;
window.addEventListener('resize',draw);
$('pdf').onclick=()=>window.exportStudy(records,paint,results);
