
// Batch inspection uses one detached player at a time. The list stores only
// a File handle and a few numbers per clip. Decoded frames are not retained.
$('batchPoster').src=$('land').src;
let batchRows=[], batchBusy=false, batchRun=0, pendingProbe=null;
const batchMax=12;
function probeVideo(f,signal,decode=false){
  return new Promise((resolve,reject)=>{
    if(!f.size||signal?.aborted)return reject(Error('Cannot read this clip.'));
    const source=URL.createObjectURL(f), player=document.createElement('video');
    let done=false, seeking=false;
    const timeout=setTimeout(()=>end(),15000);
    function cancel(){end();}
    function end(value){
      if(done)return;
      done=true;
      clearTimeout(timeout);
      signal?.removeEventListener('abort',cancel);
      player.onloadedmetadata=player.onerror=player.ondurationchange=player.onloadeddata=null;
      player.removeAttribute('src');player.load();URL.revokeObjectURL(source);
      if(value)resolve(value);else reject(Error('No playable video metadata.'));
    }
    function measured(){
      if(!player.videoWidth||!player.videoHeight)return end();
      if(!(Number.isFinite(player.duration)&&player.duration>0)){
        if(seeking)return;
        seeking=true;
        player.ondurationchange=measured;
        try{player.currentTime=1e8;}catch{end();}
        return;
      }
      if(decode && player.readyState<2)return;
      end({w:player.videoWidth,h:player.videoHeight,seconds:player.duration,bytes:f.size});
    }
    signal?.addEventListener('abort',cancel,{once:true});
    player.preload=decode?'auto':'metadata';player.muted=true;player.playsInline=true;
    player.onerror=()=>end();
    player.onloadedmetadata=measured;
    if(decode)player.onloadeddata=measured;
    player.src=source;
  });
}
function batchMessage(note=''){text('batchWarning',note);display('batchWarning',!!note);}
function refreshSummary(){
  const rep=Kit.batchReport(batchRows), n=batchRows.length, c=rep.counts;
  text('batchCount',n?n+' video'+(n===1?'':'s'):'No videos yet');
  display('batchTools',n>0);display('batchPrivacy',n>0);
  display('batchStop',batchBusy);display('batchClear',!batchBusy);
  $('batchDemo').disabled=$('batchOpen').disabled=batchBusy||n>=batchMax;
  $('batchSave').disabled=batchBusy||!n||!!c['invalid target'];
  const parts=[];
  if(batchBusy)parts.push('Checked '+(n-(c.pending||0))+' of '+n);
  for(const [key,label] of [['met','passed'],['review','to review'],['unreadable','unreadable'],['no targets','without targets'],['invalid target','invalid settings']]){
    if(c[key])parts.push(c[key]+' '+label);
  }
  text('batchStatus',n?parts.join('  ·  '):'Vertical clips start with Short / Reel targets. You can change each target.');
}
function drawBatchRow(row){
  const card=row.card;
  card.replaceChildren();
  const bar=make('div','','bar'), heading=make('div'), title=make('h3',(batchRows.indexOf(row)+1)+'. '+row.file.name);
  title.dir='auto';
  heading.append(title);
  const remove=make('button','×','quiet icon');
  remove.setAttribute('aria-label','Remove clip '+(batchRows.indexOf(row)+1));
  remove.onclick=()=>{
    batchRows=batchRows.filter(x=>x!==row);
    card.remove();
    batchRows.forEach(drawBatchRow);
    refreshSummary();batchMessage();
  };
  remove.disabled=batchBusy;
  bar.append(heading,remove);card.append(bar);
  const m=row.media;
  if(!m){
    if(row.error){
      card.append(make('p','Could not read this clip. Check its format or try a playable MP4 or WebM.','review'));
      const retry=make('button','Retry','small');retry.disabled=batchBusy;
      retry.onclick=()=>{row.error=false;runBatch([row]);};card.append(retry);
    }else card.append(make('p','Waiting for local metadata…','note'));
    return;
  }
  heading.append(make('p',m.w+' × '+m.h+'  ·  '+duration(m.seconds)+'  ·  '+size(m.bytes),'meta'));
  const pick=make('label','Target','bar'),select=document.createElement('select');
  for(const [k,p] of Object.entries(profiles))select.add(new Option(p.name,k));
  select.value=row.profile;pick.append(select);card.append(pick);
  const limits=make('details','');
  limits.append(make('summary','Edit limits'));card.append(limits);
  const controls={};
  for(const [key,caption,unit,max] of [['min','Minimum duration','sec',86400],['mb','Maximum size','MB',100000]]){
    const label=make('label',caption,'field'),slot=make('span','','unit'),input=document.createElement('input');
    Object.assign(input,{type:'number',step:'any',min:'0',max:String(max),inputMode:'decimal',value:String(row[key])});
    controls[key]=input;
    input.oninput=()=>{row[key]=input.value!==''&&input.validity.valid?Number(input.value):null;update();};
    slot.append(input,make('span',unit));label.append(slot);limits.append(label);
  }
  const stats=make('div',''),notes=make('div','','notes'),foot=make('div','','bar batchBottom');
  const tag=make('strong',''), open=make('button','Open clip','small');
  open.disabled=batchBusy;foot.append(tag,open);
  card.append(stats,make('p',mediaDetails(m),'note'),notes,foot);
  function update(){
    const report=Kit.batchReport([row]).items[0];
    stats.replaceChildren();notes.replaceChildren();
    for(const item of report.checks||[]){
      const line=make('div','','line');
      line.append(make('span',item.name+' · '+item.goal),make('span',item.pass?'Pass':'Review',item.pass?'good':'review'));
      stats.append(line);
    }
    for(const note of report.notes||[])notes.append(make('p',note));
    if(report.status==='invalid target')notes.append(make('p','Check the limits. Use 0 to skip a numeric target.'));
    const labels={met:'Targets met',review:'Review','no targets':'No targets set','invalid target':'Check limits'};
    tag.textContent=labels[report.status];tag.className=report.status==='met'?'good':report.status==='no targets'?'muted':'review';
    open.disabled=batchBusy||report.status==='invalid target';
    refreshSummary();
  }
  select.onchange=()=>{
    row.profile=select.value;
    for(const key of ['min','mb'])controls[key].value=String(row[key]=profiles[row.profile][key]);
    update();
  };
  open.onclick=()=>{
    if(job||batchBusy)return;
    if(file && file!==row.file && (outputURL||($('source').value.trim()&&previousText===null)) &&
      !confirm('Change videos? A compressed preview will be removed. Your edited captions will stay in the editor.'))return;
    selectProfile(row.profile);
    $('min').value=row.min;$('max').value=row.mb;
    if(file!==row.file)loadFile(row.file,row.sample);else results();
    location.hash='check';
  };
  update();
}
async function runBatch(rows){
  const run=++batchRun;
  batchBusy=true;batchMessage();batchRows.forEach(drawBatchRow);refreshSummary();
  for(const row of rows){
    const controller=pendingProbe=new AbortController();
    try{
      const raw=await probeVideo(row.file,controller.signal);
      if(run!==batchRun)return;
      const boxes=await Kit.mp4(row.file).catch(()=>null);
      if(run!==batchRun)return;
      row.media=Kit.inspectMedia(raw,boxes);
      row.profile=Kit.presetFor(row.media);
      const {min,mb}=profiles[row.profile];Object.assign(row,{min,mb});
    }catch{
      if(run!==batchRun)return;
      row.error=true;
    }
    drawBatchRow(row);refreshSummary();
  }
  if(run!==batchRun)return;
  pendingProbe=null;batchBusy=false;batchRows.forEach(drawBatchRow);refreshSummary();
}
function queueVideos(inputs,sample=false){
  if(job||batchBusy)return;
  const files=Array.from(inputs);
  if(!files.length)return;
  if(files.length+batchRows.length>batchMax)return batchMessage('Add up to '+(batchMax-batchRows.length)+' more clips. No files were added.');
  const rows=files.map(file=>({file,sample,card:make('article','','panel batchItem')}));
  batchRows.push(...rows);
  $('batchList').append(...rows.map(r=>r.card));
  runBatch(rows);
}
on('batchOpen',()=>$('batchPick').click());
$('batchPick').onchange=e=>{queueVideos(e.target.files);e.target.value='';};
on('batchDemo',()=>queueVideos([sampleFile()],true));
on('batchStop',()=>{
  batchRun++;pendingProbe?.abort();pendingProbe=null;batchBusy=false;
  for(const r of batchRows)if(!r.media&&!r.error)r.card.remove();
  batchRows=batchRows.filter(r=>r.media||r.error);
  batchRows.forEach(drawBatchRow);refreshSummary();batchMessage('Stopped. Completed checks are still here.');
});
on('batchClear',()=>{
  batchRows=[];$('batchList').replaceChildren();batchMessage();refreshSummary();
});
on('batchSave',()=>{
  if(!batchBusy && !$('batchSave').disabled)
    save(JSON.stringify(Kit.batchReport(batchRows),null,2),'batch-check.json','application/json');
});
for(const type of ['dragover','dragleave','drop'])$('batchZone').addEventListener(type,e=>{
  e.preventDefault();$('batchZone').classList.toggle('over',type==='dragover');
  if(type==='drop')queueVideos(e.dataTransfer.files);
});

// This diagnostic uses only the public, built-in sample. No device IDs,
// user agent, filenames or local media are included in its optional report.
let deviceResult=null;
on('deviceStart',async()=>{
  $('deviceStart').disabled=true;$('deviceResults').replaceChildren();display('deviceSave',false);
  const hi=$('english').getAttribute('aria-pressed')==='false';
  text('deviceStatus',hi?'जाँच चल रही है…':'Testing the built-in sample…');
  try{
    const f=sampleFile();
    const [picture,audio]=await Promise.allSettled([probeVideo(f,null,true),testAudio(f)]);
    const ok=picture.status==='fulfilled'&&picture.value.w===864&&picture.value.h===486;
    const quiet=audio.status==='fulfilled'&&audio.value.gaps.some(([a,b])=>a<=4.25&&b>=5.25);
    const recordings=formats.map(f=>f.name);
    const rows=[[hi?'तस्वीर':'Sample picture',ok],[hi?'आवाज़ और ख़ामोशी':'Sound and quiet gap',quiet],
      [hi?'एक्सपोर्ट विकल्प':'Recorder options',recordings.join(' / ')||false]];
    for(const [label,value] of rows){
      const bar=make('div','','bar');
      bar.append(make('span',label),make('span',typeof value==='string'?value:value?(hi?'सफल':'Pass'):(hi?'जाँचें':'Review'),value?'good':'review'));
      $('deviceResults').append(bar);
    }
    deviceResult={version:'1.2.0',samplePictureDecoded:ok,sampleAudioGapDetected:quiet,advertisedRecordingFormats:recordings};
    text('deviceStatus',hi?'यह जाँच नमूने पर हुई है। सेव की गई कॉपी को चलाकर भी देखें।':'Recorder options come from the browser. Play back a saved copy to verify actual recording.');
    display('deviceSave',true);
  }catch{
    text('deviceStatus',hi?'इस ब्राउज़र में जाँच नहीं हो पाई।':'Could not start the sample check in this browser.');
  }finally{$('deviceStart').disabled=false;}
});
async function testAudio(f){
  const ctx=new OfflineAudioContext(2,1,24000);
  let timeout;
  try{
    const result=await Promise.race([ctx.decodeAudioData(await f.arrayBuffer()),new Promise((_,reject)=>{timeout=setTimeout(reject,12000);})]);
    return Kit.audio(Array.from({length:result.numberOfChannels},(_,i)=>result.getChannelData(i)),result.sampleRate);
  }finally{clearTimeout(timeout);}
}
on('deviceSave',()=>{if(deviceResult)save(JSON.stringify(deviceResult,null,2),'browser-check.json','application/json');});

