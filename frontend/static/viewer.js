
const el=id=>document.getElementById(id);
let seq=0;
async function run(){
 const ticket=++seq, data=new FormData();
 for(const key of ['source','mode','center','width'])if(el(key).value)data.set(key,el(key).value);
 el('status').textContent='Processing…';el('download').hidden=true;
 el('orig').removeAttribute('src');el('out').removeAttribute('src');
 const ctx=el('hist').getContext('2d');ctx.clearRect(0,0,800,64);
 try{
 if(el('source').value==='Upload'){
 const f=el('file').files[Number(el('slice').value)];
 if(!f||f.size>8000000)throw Error('Choose a DICOM file up to 8 MB.');
 data.set('image',f);}
 const response=await fetch('/api/analyze',{method:'POST',body:data});
 const r=await response.json();if(ticket!==seq)return;
 if(!response.ok)throw Error(r.detail||'Processing failed.');
 const prefix='data:image/png;base64,';
 el('orig').src=prefix+r.original;el('out').src=prefix+r.processed;
 el('download').href=el('out').src;el('download').hidden=false;
 ctx.fillStyle='#278775';r.histogram.forEach((n,i)=>{const h=64*n/Math.max(...r.histogram);ctx.fillRect(i*25,64-h,23,h)});
 el('status').textContent=r.modality+' · '+r.columns+' × '+r.rows+' · Center '+r.center.toFixed(1)+' · Width '+r.width.toFixed(1)+(r.saved?' · Settings saved':'');
 }catch(e){if(ticket===seq)el('status').textContent=e.message;}
}
el('controls').onsubmit=e=>{e.preventDefault();run()};
el('source').onchange=()=>{el('uploads').hidden=el('source').value!=='Upload';el('center').value='';el('width').value='';run()};
el('file').onchange=()=>{el('slice').replaceChildren(...Array.from(el('file').files,(f,i)=>new Option(f.name,i)));run()};
el('slice').onchange=run;run();
