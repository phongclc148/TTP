// Render a full-field report locally. No additional image upload is required.
function reportPage() {
  const page=document.createElement('canvas');
  page.width=1240;page.height=1754;
  const ctx=page.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,1240,1754);
  function text(value,x,y,size=24,ink='#193543'){
    ctx.fillStyle=ink;ctx.font=size+'px Arial';ctx.fillText(value,x,y);
  }
  text('TTP    /    Medical Image Analyzer',64,84,40);
  text(new Date().toISOString().slice(0,16).replace('T',' ')+' UTC',855,82,23);
  text(data.modality+'    •    '+data.columns+' × '+data.rows+' px    •    '+data.mode+
    (data.mode==='Smooth'?' (σ '+data.sigma+')':'')+'    •    Level '+fixed(data.center)+'    •    Width '+fixed(data.width),64,143);
  images.forEach((image,i)=>{
    const left=64+566*i;
    text(['Original','Processed'][i],left,211,27,color[i]);
    ctx.fillStyle='#09151c';ctx.fillRect(left,234,546,546);
    const ratio=data.spacing?data.spacing[0]/data.spacing[1]:1;
    const sx=Math.min(546/data.columns,546/(data.rows*ratio)),sy=sx*ratio;
    const w=sx*data.columns,h=sy*data.rows;
    const x=left+(546-w)/2,y=234+(546-h)/2;
    ctx.drawImage(image,x,y,w,h);
    annotate(ctx,sx,sy,x,y,false);
  });
  text('Acquisition & image information',64,842,30);
  Object.entries(data.info).forEach(([k,v],i)=>text(k+': '+v,64+566*(i%2),888+Math.floor(i/2)*35,22));
  text('Intensity distribution   /   '+$('scale').value,64,1090,30);
  text('Original',870,1090,24,color[0]);text('Processed',1000,1090,24,color[1]);
  ctx.drawImage($('hist'),64,1114,1112,275);
  [headings,['Original',...stats(data.histogram)],['Processed',...stats(data.after)]].forEach((row,i)=>{
    row.forEach((v,j)=>text(v,[64,239,332,430,567,695,853,1015][j],1430+i*40,22));
  });
  text('Measurements   /   '+(marks.length?'See page 2':'No completed measurements'),64,1600,28);
  text('Educational use only. Statistics refer to displayed grayscale levels (0–255).',64,1690,22);
  return page;
}
function measurementPage(start) {
  const page=document.createElement('canvas');
  page.width=1240;page.height=1754;
  const ctx=page.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,1240,1754);
  ctx.fillStyle='#153844';ctx.font='36px Arial';
  ctx.fillText('TTP    /    Measurements',64,90);
  ctx.font='26px Arial';
  ctx.fillText(data.spacing?'Pixel spacing (row × column): '+data.spacing.join(' × ')+' mm':'Uncalibrated · measurements in displayed image pixels',64,156);
  marks.slice(start,start+29).forEach((m,i)=>{
    ctx.fillText((i+start+1)+'.   '+(m.type==='area'?'Polygon area':'Distance')+'     '+measure(m),64,235+i*50);
  });
  return page;
}
// PDF 1.4 with one JPEG stream per A4 page. Offsets are measured in bytes.
function exportPDF() {
  const count=1+Math.ceil(marks.length/29);
  const chunks=[], offsets=[0];
  let length=0;
  function append(value) {
    const bytes=typeof value==='string'?new TextEncoder().encode(value):value;
    chunks.push(bytes);length+=bytes.length;
  }
  function object(id,body) {
    offsets[id]=length;
    append(id+' 0 obj\n'+body);
  }
  append('%PDF-1.4\n');
  object(1,'<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  const kids=Array.from({length:count},(_,i)=>(3+i*3)+' 0 R').join(' ');
  object(2,'<< /Type /Pages /Kids ['+kids+'] /Count '+count+' >>\nendobj\n');
  for(let i=0;i<count;i++){
    const page=i?measurementPage((i-1)*29):reportPage();
    const raw=atob(page.toDataURL('image/jpeg',.95).split(',')[1]);
    const jpeg=Uint8Array.from(raw,c=>c.charCodeAt(0));
    const id=3+i*3;
    object(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Img '+(id+2)+' 0 R >> >> /Contents '+(id+1)+' 0 R >>\nendobj\n');
    const paint='q 595 0 0 842 0 0 cm /Img Do Q\n';
    object(id+1,'<< /Length '+paint.length+' >>\nstream\n'+paint+'endstream\nendobj\n');
    object(id+2,'<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n');
    append(jpeg);append('\nendstream\nendobj\n');
  }
  const xref=length;
  append('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
  for(const offset of offsets.slice(1))append(String(offset).padStart(10,'0')+' 00000 n \n');
  append('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF');
  saveBlob(new Blob(chunks,{type:'application/pdf'}),'report.pdf');
}
$('pdf').onclick=exportPDF;
