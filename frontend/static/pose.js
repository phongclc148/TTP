let detector;
export async function detect(image) {
  if (!detector) {
    const {FilesetResolver, PoseLandmarker}=await import('./pose/vision_bundle.mjs');
    const files=await FilesetResolver.forVisionTasks('/static/pose');
    detector=await PoseLandmarker.createFromOptions(files,{
      baseOptions:{modelAssetPath:'/static/pose/pose.task'},numPoses:3,
      minPoseDetectionConfidence:.5,minPosePresenceConfidence:.55
    });
  }
  return detector.detect(image).landmarks;
}

export async function photo(file,view) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Use a JPEG, PNG or WebP photo.');
  let bitmap;
  try {bitmap=await createImageBitmap(file)}
  catch {throw Error('Cannot decode this photo. Export a JPEG or PNG and retry.')}
  const ratio=Math.min(1,1400/Math.max(bitmap.width,bitmap.height));
  const image=document.createElement('canvas');
  image.width=bitmap.width*ratio;image.height=bitmap.height*ratio;
  const w=image.width,h=image.height;
  if(Math.min(w,h)<240)throw Error('Photo too small. Use a clearer photo.');
  const ctx=image.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(bitmap,0,0,w,h);bitmap.close();
  const rgba=ctx.getImageData(0,0,w,h).data;
  let mean=0,sharp=0,count=0;
  for(let i=4*w+4;i<rgba.length-4*w-4;i+=12){
    mean+=rgba[i+1];
    sharp+=Math.abs(4*rgba[i+1]-rgba[i-3]-rgba[i+5]-rgba[i+1-4*w]-rgba[i+1+4*w]);count++;
  }
  mean/=count;sharp/=count;
  if(mean<22||mean>241||sharp<.6) throw Error('Check lighting and focus. Retake the photo.');
  let poses;
  try {poses=await detect(image)} catch {throw Error('Pose model could not start. Reload with a recent Chrome browser.')}
  if(poses.length!==1)throw Error(poses.length?'Multiple people detected. Use a single subject.':'No clear upper body detected.');
  const p=poses[0];
  const point=i=>[p[i].x*w,p[i].y*h];
  const inside=i=>p[i].x>.015&&p[i].x<.985&&p[i].y>.015&&p[i].y<.985;
  const visible=i=>inside(i)&&p[i].visibility>.45;
  const dist=(i,j)=>Math.hypot((p[i].x-p[j].x)*w,(p[i].y-p[j].y)*h);
  const body=(dist(11,23)+dist(12,24))/2;
  if (![11,12,23,24].every(inside)|| ![0,7,8].some(inside)||
      ![11,12].some(visible)||![23,24].some(visible)||body<.15*h||
      Math.min(p[7].y,p[8].y)<.04||p[0].y>Math.max(p[11].y,p[12].y)) {
    throw Error('Show the whole head, both shoulders and hips. Move closer or remove obstructions.');
  }
  const span=dist(11,12)/body;
  const predicted=span<.33?'Side':p[11].x>p[12].x?'Front':'Back';
  if((view==='Side'&&span>.54)||(view!=='Side'&&span<.22))
    throw Error('View appears to be '+predicted+'. Check the camera angle.');
  const warnings=[];
  if(predicted!==view)warnings.push('Possible '+predicted.toLowerCase()+' view or mirrored photo.');
  if(sharp<3||mean<48||mean>215)warnings.push('Check lighting and focus.');
  if(![11,12,23,24].every(visible))warnings.push('Some landmarks may be obscured.');
  if(span>=.22&&span<=.54)warnings.push('Oblique pose possible.');
  const side=p[11].visibility>p[12].visibility?0:1;
  const points=(view==='Side'?[7+side,11+side,23+side]:[11,12,23,24]).map(point);
  const tiny=document.createElement('canvas');tiny.width=tiny.height=24;
  const small=tiny.getContext('2d');small.drawImage(image,0,0,24,24);
  const fingerprint=small.getImageData(0,0,24,24).data.filter((v,i)=>i%4===1);
  return {image,points,view,fingerprint,status:warnings.length?'Uncertain':'Accepted',
    reason:warnings.join(' ')||'One upper body detected. Check the suggested landmarks.',
    info:{'Estimated view':predicted},auto:true};
}
