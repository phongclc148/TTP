'use strict';
const $ = id => document.getElementById(id);
const views = [$('before'), $('after')];
let data, images, files = [], source, activeIndex, sequence = 0;
let zoom = 1, x = 0, y = 0, tool = 'pan', marks = [], draft = [], drag;
const color = ['#097e72','#d46a20'];
const fixed = n => n.toFixed(2);
const clamp = (v,a,b) => Math.min(b,Math.max(a,v));
const message = text => $('notice').textContent = text;

function download(url, name) {
  const link = document.createElement('a');
  link.href = url;
  link.download = 'TTP-' + name;
  link.click();
}
function saveBlob(blob,name) {
  const url = URL.createObjectURL(blob);
  download(url,name);
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function resetInputs() {
  $('mode').value = 'Original';
  $('center').value = $('width').value = '';
  $('sigma').value = 1;
  $('sv').textContent = '1.0';
  $('blur').hidden = true;
}
function selectFiles(list) {
  if (!list.length) return;
  files = Array.from(list);
  $('slice').replaceChildren(...files.map((file,i)=>new Option((i+1)+' · '+file.name,i)));
  load('Upload',0,true);
}
$('open').onclick = $('browse').onclick = ()=>$('files').click();
$('files').onchange = () => {
  selectFiles($('files').files);
  $('files').value = '';
};
for (const event of ['dragover','drop','dragleave']) {
  document.addEventListener(event,e=>{
    e.preventDefault();
    $('drop').classList.toggle('over', event==='dragover');
    if (event==='drop') selectFiles(e.dataTransfer.files);
  });
}
$('ct').onclick = ()=>load('CT',0,true);
$('mr').onclick = ()=>load('MR',0,true);
$('slice').onchange = ()=>load('Upload',Number($('slice').value),true);
$('close').onclick = ()=>{
  sequence++;
  data = images = null;
  files = [];
  $('studio').hidden = true;
  $('landing').hidden = false;
  message('');
};
$('mode').onchange = ()=>$('blur').hidden = $('mode').value!=='Smooth';
$('sigma').oninput = ()=>$('sv').textContent = $('sigma').value;
$('apply').onclick = ()=>load(source,activeIndex,false);
$('reset').onclick = ()=>{resetInputs();load(source,activeIndex,false)};
async function load(kind,index,fresh) {
  const ticket = ++sequence;
  if(fresh) {
    resetInputs();
    $('studio').hidden = true;
    $('landing').hidden = true;
    data = null;
  }
  $('apply').disabled = true;
  $('pdf').disabled = $('png').disabled = true;
  message('Reading image…');
  try {
    const form = new FormData();
    form.set('source',kind);
    for(const field of ['mode','sigma','width','center']) {
      if(!$(field).checkValidity()) throw Error('Check window level and width.');
      if($(field).value) form.set(field,$(field).value);
    }
    if(kind==='Upload') {
      const file = files[index];
      if(!file?.size || file.size>20000000) throw Error('Choose a nonempty file up to 20 MB.');
      form.set('image',file);
    }
    const response = await fetch('/api/analyze',{method:'POST',body:form,signal:AbortSignal.timeout(105000)});
    const result = await response.json().catch(()=>({}));
    if(!response.ok || !result.original) throw Error(typeof result.detail==='string'? result.detail : 'Image unavailable. Check the file and retry.');
    const next = await Promise.all([result.original,result.processed].map(async b64=>{
      const image = new Image();
      image.src = 'data:image/png;base64,'+b64;
      await image.decode();
      return image;
    }));
    if(ticket!==sequence) return;
    data = result;
    images = next;
    source = kind;
    activeIndex = index;
    $('studio').hidden = false;
    $('landing').hidden = true;
    $('slice').hidden = kind!=='Upload'||files.length<2;
    $('title').textContent = data.modality+' · '+(kind==='Upload'?'Uploaded image':'Sample scan');
    $('processed').firstChild.nodeValue = 'Processed · '+data.mode;
    $('meta').replaceChildren();
    for(const [name,value] of Object.entries({...data.info,'Level / width':fixed(data.center)+' / '+fixed(data.width),'Units':data.spacing?'mm · mm²':'px · px²'})) {
      for(const [tag,text] of [['dt',name],['dd',value]]) {
        const el = document.createElement(tag);
        el.textContent = text;
        $('meta').append(el);
      }
    }
    if(fresh) {
      marks = [];
      setTool('pan');
      fit();
    }
    draw();
    chart();
    message('');
  } catch(error) {
    if(ticket!==sequence) return;
    if(!data) $('landing').hidden = false;
    message(error.message+(data?' Previous result retained.':''));
    if(!data && kind==='Upload' && files.length>1) {
      const select = $('slice').cloneNode(true);
      select.id='retrySlice';
      select.hidden=false;
      select.value=String(index);
      select.onchange=()=>load('Upload',Number(select.value),true);
      $('notice').append(' Choose another file ',select);
    }
  } finally {
    if(ticket===sequence) $('apply').disabled=$('pdf').disabled=$('png').disabled=false;
  }
}
function fit() {
  x=y=0;
  zoom=1;
  draw();
}
function changeZoom(next) {
  const ratio=clamp(next,1,12)/zoom;
  zoom*=ratio;
  x*=ratio;
  y*=ratio;
  if(zoom===1) x=y=0;
  draw();
}
$('plus').onclick=()=>changeZoom(zoom*1.25);
$('minus').onclick=()=>changeZoom(zoom/1.25);
$('fit').onclick=fit;
function setTool(value) {
  tool=value;
  draft=[];
  drag=null;
  for(const name of ['pan','length','area']) $(name).classList.toggle('active',tool===name);
  $('hint').textContent={
    pan:'Scroll to zoom. Drag either image to move both views.',
    length:'Select two endpoints on either image.',
    area:'Trace a simple polygon in order. Select the first point again to close it.'
  }[tool];
  draw();
}
for(const name of ['pan','length','area']) $(name).onclick=()=>setTool(name);
$('undo').onclick=()=>{(draft.length?draft:marks).pop();draw()};
$('clear').onclick=()=>{draft=[];marks=[];draw()};
function measure(mark) {
  const [dy,dx]=data.spacing || [1,1];
  const unit=data.spacing?'mm':'px';
  const p=mark.points;
  if(mark.type==='length') return fixed(Math.hypot((p[1][0]-p[0][0])*dx,(p[1][1]-p[0][1])*dy))+' '+unit;
  const area=p.reduce((sum,[a,b],i)=>{
    const [c,d]=p[(i+1)%p.length];
    return sum+a*d-b*c;
  },0);
  return fixed(Math.abs(area)*dx*dy/2)+' '+unit+'²';
}
function geometry(canvas) {
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const factor=data.spacing?data.spacing[0]/data.spacing[1]:1;
  const sx=zoom*Math.min(w/data.columns,h/(data.rows*factor)),sy=sx*factor;
  const left=(w-data.columns*sx)/2+x,top=(h-data.rows*sy)/2+y;
  return {w,h,sx,sy,left,top};
}
function prepare(canvas) {
  const ratio=window.devicePixelRatio||1;
  canvas.width=canvas.clientWidth*ratio;
  canvas.height=canvas.clientHeight*ratio;
  const ctx=canvas.getContext('2d');
  ctx.scale(ratio,ratio);
  return ctx;
}
function annotate(ctx,sx,sy,left,top,includeDraft=true) {
  ctx.lineWidth=2;
  ctx.font='bold 14px Arial';
  const list=includeDraft && draft.length?[...marks,{points:draft,type:'draft'}]:marks;
  list.forEach(({points,type},i)=>{
    const coords=points.map(([a,b])=>[left+a*sx,top+b*sy]);
    ctx.strokeStyle=ctx.fillStyle=type==='draft'?'#ffda6c':'#47ffdb';
    ctx.beginPath();
    coords.forEach(([a,b])=>ctx.lineTo(a,b));
    if(type==='area')ctx.closePath();
    ctx.stroke();
    for(const [a,b] of coords) {
      ctx.beginPath();ctx.arc(a,b,3.5,0,Math.PI*2);ctx.fill();
    }
    if(type!=='draft') {
      ctx.strokeStyle='#071522';
      ctx.strokeText(i+1,coords[0][0]+5,coords[0][1]+14);
      ctx.fillText(i+1,coords[0][0]+5,coords[0][1]+14);
    }
  });
}
function draw() {
  if(!data)return;
  $('zoom').textContent=Math.round(zoom*100)+'%';
  $('measures').textContent=marks.map((m,i)=>(i+1)+'. '+measure(m)).join('   ·   ');
  views.forEach((canvas,i)=>{
    const ctx=prepare(canvas);
    const {sx,sy,left,top}=geometry(canvas);
    ctx.drawImage(images[i],left,top,data.columns*sx,data.rows*sy);
    annotate(ctx,sx,sy,left,top);
    canvas.style.cursor=tool==='pan'?'grab':'crosshair';
  });
}
for(const canvas of views) {
  canvas.onwheel=e=>{e.preventDefault();changeZoom(zoom*(e.deltaY<0?1.2:1/1.2))};
  canvas.onpointerdown=e=>{
    if(!data)return;
    const {sx,sy,left,top}=geometry(canvas);
    if(tool==='pan') {
      canvas.setPointerCapture(e.pointerId);
      drag=[e.clientX-x,e.clientY-y];
      return;
    }
    const a=(e.offsetX-left)/sx,b=(e.offsetY-top)/sy;
    if(a<0||a>data.columns||b<0||b>data.rows)return;
    if(tool==='area' && draft.length>=3 && Math.hypot((a-draft[0][0])*sx,(b-draft[0][1])*sy)<14) {
      marks.push({type:tool,points:draft});draft=[];
    } else {
      draft.push([a,b]);
      if(tool==='length' && draft.length===2){marks.push({type:tool,points:draft});draft=[]}
    }
    draw();
  };
  canvas.onpointermove=e=>{
    if(!drag)return;
    const {sx,sy}=geometry(canvas);
    x=clamp(e.clientX-drag[0],-data.columns*sx*.49,data.columns*sx*.49);
    y=clamp(e.clientY-drag[1],-data.rows*sy*.49,data.rows*sy*.49);
    draw();
  };
  canvas.onlostpointercapture=()=>drag=null;
}
$('png').onclick=()=>download(images[1].src,'processed.png');
function stats(bins) {
  const total=data.rows*data.columns;
  const mean=bins.reduce((s,n,i)=>s+n*i,0)/total;
  const sd=Math.sqrt(bins.reduce((s,n,i)=>s+n*(i-mean)**2,0)/total);
  function quantile(rank) {
    let count=0;
    return bins.findIndex(n=>(count+=n)>rank);
  }
  return [quantile(0),quantile(total-1),fixed(mean),
    (quantile(Math.floor((total-1)/2))+quantile(Math.floor(total/2)))/2,
    fixed(sd),fixed(bins[0]*100/total)+'%',fixed(bins[255]*100/total)+'%'];
}
const headings=['Image','Min','Max','Mean','Median','Std. dev.','Black (0)','White (255)'];
function chart() {
  if(!data)return;
  const canvas=$('hist'),ctx=prepare(canvas);
  const w=canvas.clientWidth-64,h=canvas.clientHeight-38;
  const series=[data.histogram,data.after];
  const max=Math.max(...series.flat());
  const log=$('scale').selectedIndex===0;
  const scale=n=>log?Math.log1p(n):n;
  ctx.font='12px Arial';
  ctx.fillStyle='#465f69';
  ctx.textAlign='right';
  for(let i=0;i<=4;i++){
    const val=Math.round(log?Math.expm1(i*scale(max)/4):max*i/4);
    const line=12+h*(1-scale(val)/scale(max));
    ctx.fillText(val.toLocaleString(),43,line+4);
    ctx.fillStyle='#e4eaeb';ctx.fillRect(49,line,w,1);ctx.fillStyle='#465f69';
  }
  ctx.textAlign='center';
  for(const level of [0,64,128,192,255])ctx.fillText(level,49+level*w/255,h+31);
  series.forEach((bins,i)=>{
    ctx.strokeStyle=color[i];ctx.lineWidth=1.7;
    ctx.beginPath();
    bins.forEach((n,j)=>ctx.lineTo(49+w*j/255,12+h*(1-scale(n)/scale(max))));
    ctx.stroke();
  });
  $('readout').textContent='Y: pixel count   ·   X: intensity   ·   '+(data.rows*data.columns).toLocaleString()+' pixels per image';
  const beforeStats=stats(series[0]), afterStats=stats(series[1]);
  const diff=Number(afterStats[2])-Number(beforeStats[2]);
  const contrast=Number(afterStats[4])-Number(beforeStats[4]);
  const describe=(v,up,down)=>v===0?'unchanged':fixed(Math.abs(v))+' '+(v>0?up:down);
  const notes={
    Original:'Both curves overlap because the images are identical.',
    Smooth:'Smoothing averages nearby pixels and can soften fine details.',
    Median:'The median filter suppresses isolated bright or dark pixels.',
    Edges:'Bright pixels indicate stronger local changes in intensity.',
    Clusters:'Each peak represents one intensity group assigned by K-means.'
  };
  $('interpret').textContent=notes[data.mode]+' Mean brightness: '+describe(diff,'higher','lower')+
    '. Intensity spread (standard deviation): '+describe(contrast,'higher','lower')+'.';
  $('stats').innerHTML='<tr>'+headings.map(v=>'<th>'+v+'</th>').join('')+'</tr>'+
    series.map((bins,i)=>'<tr><td style="color:'+color[i]+'">● '+['Original','Processed'][i]+'</td>'+
      stats(bins).map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('');
}
$('hist').onpointermove=$('hist').onpointerdown=e=>{
  if(!data)return;
  const i=clamp(Math.round(255*(e.offsetX-49)/($('hist').clientWidth-64)),0,255);
  $('readout').textContent='Intensity '+i+'   ·   Original: '+data.histogram[i]+' pixels   ·   Processed: '+data.after[i]+' pixels';
};
$('scale').onchange=chart;
$('csv').onclick=()=>{
  const rows=data.histogram.map((n,i)=>[i,n,data.after[i]].join(','));
  saveBlob(new Blob([['Intensity,Original,Processed',...rows].join('\n')],{type:'text/csv'}),'histogram.csv');
};
window.addEventListener('resize',()=>{draw();chart()});
