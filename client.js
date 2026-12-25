'use strict';
const $ = id => document.getElementById(id);
const display = (id, show) => $(id).hidden = !show;
const text = (id, value) => $(id).textContent = value;
const on = (id, fn) => $(id).addEventListener('click', fn);
const make = (tag, label, cls = '') => {
  const e = document.createElement(tag);
  e.textContent = label;
  e.className = cls;
  return e;
};
const v = $('player'), preview = $('preview');
const sharedDemo = new URLSearchParams(location.search).get('demo')==='1';
const profiles = Kit.profiles;
const sampleFile=()=>new File([Uint8Array.from(atob($('clip').textContent.trim()), x=>x.charCodeAt(0))],'Last light.webm',{type:'video/webm'});
const sampleText = '1\n00:00:00,300 --> 00:00:03,000\nThe last lookout closed at dusk.\n\n2\n00:00:02,550 --> 00:00:04,000\nOne light stayed on.\n\n3\n00:00:05,500 --> 00:00:08,100\nEven the wind went quiet.\n\n4\n00:00:08,150 --> 00:00:09,950\nThen it came back.';
let mode = 'check', profile = 'short', file = null, version = 0;
let meta = null, info = null, sourceURL = '', outputURL = '', sound = null, scanning = false;
let captions = null, currentText = '', shown = 40, job = null, previousText = null;
const duration = s => Kit.format(s * 1000,true).replace(/^00:/,'').replace(/\.000$/,'');
const size = bytes => (bytes/1000000).toFixed(bytes<1e6?3:2)+' MB';
const db = x => x === null ? '−∞' : x.toFixed(1);
function message(s='') { text('alert',s); display('alert',!!s); }
function save(data, name, type) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([data],{type}));
  a.download = name; a.href = url; document.body.append(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function view() {
  const name = location.hash.slice(1) || (sharedDemo?'subtitles':'check');
  mode = ['check','subtitles','compress','batch'].includes(name) ? name : 'check';
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.hash==='#'+mode) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
  });
  for(const id of ['check','subtitles','compress']) display(id,id===mode);
  $('work').dataset.view = mode;
  display('work',mode!=='batch');display('batch',mode==='batch');
  if(mode==='batch'){v.pause();preview.pause();}
  text('title',{check:'Check your video', subtitles:'Repair subtitles', compress:'Compress video',batch:'Batch check'}[mode]);
  display('loaded', !!file);
  display('drop', !file && mode!=='subtitles');
  display('noMedia', !file && mode==='subtitles');
  display('levels',!!meta && mode==='check');
  display('results',!!meta);
  updateSub(); plan();
}
addEventListener('hashchange',()=>{view(); window.scrollTo(0,0);});
on('guide',()=>$('help').showModal());
on('close',()=>$('help').close());
for (const id of ['english','hindi']) on(id,()=>{
  const hindi=id==='hindi';
  display('enGuide',!hindi);display('hiGuide',hindi);
  text('helpTitle',hindi?'ऐप कैसे इस्तेमाल करें':'Using the toolkit');
  text('deviceTitle',hindi?'ब्राउज़र की जाँच':'Browser check');
  text('deviceIntro',hindi?'नमूने से वीडियो और आवाज़ की जाँच करें। अपनी फ़ाइल चुनने की ज़रूरत नहीं है।':'Use the sample to test picture and sound decoding. Check available export options without opening your own video.');
  text('deviceStart',hindi?'ब्राउज़र जाँचें':'Check this browser');
  text('deviceSave',hindi?'रिपोर्ट सेव करें':'Save test results');
  $('helpTitle').lang=hindi?'hi':'en';
  $('english').setAttribute('aria-pressed',String(!hindi));
  $('hindi').setAttribute('aria-pressed',String(hindi));
});
for (const b of document.querySelectorAll('[data-close]')) b.onclick=()=>$(b.dataset.close).close();
on('shareOpen',()=>{
  $('demoUrl').value=PublicLinks.demo;
  display('nativeShare',typeof navigator.share==='function');
  text('shareStatus','');
  $('sharing').showModal();
});
on('copyDemo',async()=>{
  try {
    await navigator.clipboard.writeText(PublicLinks.demo);
    text('shareStatus','Demo link copied.');
  } catch {
    $('demoUrl').focus();$('demoUrl').select();
    text('shareStatus','Use Copy on the selected link.');
  }
});
on('nativeShare',async()=>{
  try {
    await navigator.share({title:'Creator Video Toolkit',text:'Try fixing the subtitle overlap in this 10-second example.',url:PublicLinks.demo});
  } catch(e) {
    if(e.name!=='AbortError') text('shareStatus','Use Copy link on this device.');
  }
});
on('feedbackOpen',()=>{
  $('bug').href=PublicLinks.issue('bug',mode);
  $('idea').href=PublicLinks.issue('idea',mode);
  $('feedback').showModal();
});
$('help').addEventListener('click',e=>{if(e.target===$('help') && !e.target.matches(':hover')) $('help').close();});
on('goSub',()=>{location.hash='subtitles';});
for (const id of ['browse','linkVideo','replace']) on(id,()=>$('pick').click());
$('pick').onchange = e => {
  const f=e.target.files[0]; e.target.value='';
  if(f) loadFile(f);
};
for (const type of ['dragover','dragleave','drop']) {
  $('drop').addEventListener(type, e=>{
    e.preventDefault(); $('drop').classList.toggle('over',type==='dragover');
    if(type==='drop' && e.dataTransfer.files.length>1) {
      location.hash='batch';queueVideos(e.dataTransfer.files);
    }else if(type==='drop' && e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
  });
}
document.querySelector('.art').onclick=()=>$('demo').click();
on('demo',()=>{
  loadFile(sampleFile(),true);
});
function unload() {
  if(job) return;
  version++;
  v.pause(); v.onloadedmetadata=v.onerror=v.ondurationchange=null;
  v.removeAttribute('src'); v.removeAttribute('poster'); v.load();
  if(sourceURL) URL.revokeObjectURL(sourceURL);
  sourceURL=''; file=null; meta=null; info=null; sound=null; scanning=false;
  if(previousText!==null && $('source').value===sampleText) {
    $('source').value=previousText;
    $('shift').value=0; $('trim').checked=false; $('issues').checked=false;
  }
  previousText=null; $('scan').disabled=false;
  display('scan',true);text('stats','');text('more','');text('scanMsg','');
  display('more',false);display('sampleNote',false);display('analysis',false);
  clearOutput();message();view();
  $('saveReport').disabled=true;
}
on('remove',unload);
function loadFile(f, demo=false) {
  if(job) return;
  if(f.size===0) return message('The selected file is empty. Choose another clip.');
  unload();
  file=f;
  const token=version;
  let reading=false;
  const deadline=setTimeout(()=>{if(token===version && !meta)fail();},24000);
  text('filename',f.name);
  text('stats','Reading media…');
  sourceURL=URL.createObjectURL(f);
  if(demo) {
    v.poster=$('land').src;
    if(!$('source').value.trim()) { previousText=$('source').value; $('source').value=sampleText;
      $('shift').value=0; $('trim').checked=false; $('issues').checked=false; }
    display('sampleNote',previousText!==null);
  }
  view();
  function fail() {
    clearTimeout(deadline);
    if(token!==version) return;
    unload();message('This file could not be read as video. Try a playable MP4 or WebM with a known duration.');
  }
  v.onerror=fail;
  v.onloadedmetadata=async()=>{
    if(token!==version) return;
    if(!v.videoWidth || !v.videoHeight) return fail();
    if(!Number.isFinite(v.duration) || v.duration<=0) {
      // A MediaRecorder WebM can lack a duration. Let the browser inspect its last frame.
      v.ondurationchange=()=>{
        if(Number.isFinite(v.duration)&&v.duration>0){v.ondurationchange=null;v.currentTime=0;ready();}
      };
      try {v.currentTime=1e8;} catch {return fail();}
      setTimeout(()=>{if(token===version && !meta) fail();},7000);
    } else ready();
  };
  async function ready() {
    if(token!==version||meta||reading) return;
    reading=true;
    const raw={w:v.videoWidth,h:v.videoHeight,seconds:v.duration,bytes:f.size};
    const boxes=await Kit.mp4(f).catch(()=>null);
    if(token!==version) return;
    clearTimeout(deadline);
    info=boxes;
    meta=Kit.inspectMedia(raw,boxes);
    text('stats',meta.w+' × '+meta.h+'  ·  '+duration(meta.seconds)+'  ·  '+size(f.size));
    const fields=mediaDetails(meta);
    text('more',fields);display('more',!!fields);
    const seconds=meta.containerSeconds;
    $('goal').value=demo?'0.30':String(Math.min(500,Math.max(Math.ceil(196*seconds/76)/100,.05,Math.min(Number($('max').value)||50,Math.round(f.size*.75/10000)/100))));
    $('edge').value=demo?'540':'960';
    view();results();scan();
  }
  v.src=sourceURL;
  v.load();
}
function mediaDetails(m) {
  const audio=m.audio==='missing'?'No audio track':m.audio==='decoded'?'Audio decoded':m.audio==='present'?(m.audioCodec||'Audio track'):'Audio track unknown';
  return [m.videoCodec,m.fps && (m.fps+' fps avg'),audio,
    m.fastStart===true?'Fast start':m.fastStart===false?'Metadata after media':null,
    m.timing==='picture'?'Picture duration':'Playback duration',
    m.containerSeconds-m.seconds>=.05?'Playback '+duration(m.containerSeconds):null
  ].filter(Boolean).join(' · ');
}
function target() {
  return {...profiles[profile], min:Number($('min').value), mb:Number($('max').value)};
}
function selectProfile(next) {
  profile=next;
  for(const b of document.querySelectorAll('[data-key]')) b.setAttribute('aria-pressed',String(b.dataset.key===profile));
  $('min').value=profiles[profile].min; $('max').value=profiles[profile].mb;
  results();
}
for (const b of document.querySelectorAll('[data-key]')) b.onclick=()=>selectProfile(b.dataset.key);
on('reset',()=>selectProfile('short'));
for (const id of ['min','max']) $(id).oninput=results;
function results() {
  if(!meta) return;
  const list=$('tests');
  list.replaceChildren();$('nextSteps').replaceChildren();display('nextSteps',false);
  const valid=['min','max'].every(k=>$(k).value!==''&&$(k).validity.valid);
  $('saveReport').disabled=!valid;
  if(!valid){text('score','Check target values'); return;}
  const tests=Kit.report(meta,target()), count=tests.filter(t=>!t.pass).length;
  text('score', !tests.length?'No targets set':count?count+' to review':'All targets met');
  $('score').className= !tests.length?'muted':count?'review':'good';
  const notes=Kit.advice(meta,target());
  for(const note of notes)$('nextSteps').append(make('p',note,'note'));
  display('nextSteps',notes.length>0);
  for(const item of tests) {
    const row=make('div','','bar'), left=make('span',item.name);
    left.append(make('small','Target '+item.goal));
    row.append(left,make('span',item.actual+'  ·  '+(item.pass?'Pass':'Review'),item.pass?'good':'review'));
    list.append(row);
  }
}
on('saveReport',()=>{
  if(!meta||$('saveReport').disabled) return;
  updateSub();
  const report = {version:'1.2.0',media:meta,container:info,target:target(),notes:Kit.advice(meta,target()),checks:Kit.report(meta,target()),
    audio:sound?{samplePeakDbfs:sound.peak,rmsDbfs:sound.rms,silentValue:null,quietRangesSeconds:sound.gaps,decodedChannels:sound.channels}:null,
    audioStatus:$('scanMsg').textContent,
    subtitleStatus:!$('source').value.trim()?'empty':!captions?'invalid':!captions.canSave?'blocked':captions.flagged?'review':'ok',
    subtitles:captions?.items.length?{cueCount:captions.items.length,adjustments:captions.changed,offsetMs:Number($('shift').value),
      review:captions.items.filter(c=>c.issues.length).map(({id,issues,start,end})=>({id,issues,startMs:start,endMs:end}))}:null};
  save(JSON.stringify(report,null,2),'video-check.json','application/json');
});
async function scan() {
  if(!file || !meta || scanning || job) return;
  const token=version;
  $('scan').disabled=true;display('scan',false);
  const note=s=>text('scanMsg',s);
  if(meta.audio==='missing') {display('scan',false);return note('No audio track in the movie metadata.');}
  if(file.size>65e6 || meta.containerSeconds>720) return note('Skipped to protect device memory. Scan a clip up to 65 MB and 12 minutes.');
  if(!window.OfflineAudioContext) return note('This browser has no offline audio decoder.');
  scanning=true;
  note('Measuring audio on this device…');
  try{
    const buffer=await file.arrayBuffer();
    if(token!==version) return;
    const ctx=new OfflineAudioContext(2,1,24000);
    const decoded=await ctx.decodeAudioData(buffer);
    if(token!==version) return;
    const channels=Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i));
    sound=Kit.audio(channels,decoded.sampleRate);
    if(meta.audio==='unknown'){
      meta.audio='decoded';
      text('more',mediaDetails(meta));display('more',true);
    }
    const count=sound.gaps.length;
    note((count? count+' quiet '+(count===1?'passage':'passages')+' to review.':'No long quiet passages detected.')+
      (sound.peak!==null&&sound.peak>=-.1?' Peak near full scale. Listen for distortion.':'')+
      (Math.abs(sound.seconds-meta.seconds)>.4?' Audio and video durations differ.':''));
    display('analysis',true);
    const ctx2=$('wave').getContext('2d');
    ctx2.clearRect(0,0,800,90);
    let scale=41/Math.max(.00001,...sound.wave);
    sound.wave.forEach((p,i)=>{
      const h=Math.max(1,p*scale);
      ctx2.fillStyle=h<=1.2?'#ffbf85':'#b69bff';
      ctx2.fillRect(i*6.25,45-h,4,2*h);
    });
    $('numbers').replaceChildren(make('span','Peak '+db(sound.peak)+' dBFS'),make('span','RMS '+db(sound.rms)+' dBFS'),make('span',sound.channels+' ch'));
    $('gaps').replaceChildren();
    sound.gaps.slice(0,18).forEach(([a,b])=>{
      const btn=make('button',duration(a)+' – '+duration(b),'small');
      btn.onclick=()=>{v.currentTime=Math.max(0,a-.5);v.scrollIntoView({block:'center'});v.play().catch(()=>{});};
      $('gaps').append(btn);
    });
    if(count>18) $('gaps').append(make('p','All ranges are in the report.','note'));
  }catch{
    if(token===version) note('No decodable audio found. Check playback for a missing or unsupported track.');
  }finally{
    if(token===version) {scanning=false;display('scan',!sound);$('scan').disabled=false;}
  }
}
on('scan',scan);
on('openSub',()=>$('pickSub').click());
$('pickSub').onchange=async e=>{
  const f=e.target.files[0];e.target.value=''; if(!f) return;
  if(f.size>4000000) return message('Choose a subtitle file under 4 MB.');
  try{
    const s=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
    if(s.includes('\0')||s.length>1000000) throw Error();
    replaceText(s);
  }catch{message('Open a UTF-8 text file up to 1 million characters.');}
};
function replaceText(body) {
  if($('source').value.trim() && $('source').value!==body && !confirm('Replace the current caption edits?')) return;
  previousText=null; display('sampleNote',false); message(); $('source').value=body; $('shift').value=0; $('trim').checked=false; $('issues').checked=false;updateSub();
}
on('demoSub',()=>replaceText(sampleText));
on('clearSub',()=>replaceText(''));
let timer;
$('source').oninput=()=>{
  previousText=null; display('sampleNote',false); $('srt').disabled=$('vtt').disabled=true;
  display('fitBox',false);display('cuePanel',false);captions=null;overlay();
  clearTimeout(timer);timer=setTimeout(updateSub,180);
};
for (const id of ['shift','trim']) $(id).oninput=updateSub;
for (const [id,delta] of [['earlier',-100],['later',100],['zero',0]]) on(id,()=>{
  const next=delta ? (Number($('shift').value)||0)+delta : 0;
  $('shift').value=Math.max(-3600000,Math.min(3600000,next));updateSub();
});
let suggested=null;
on('fit',()=>{
  if(suggested===null) return;
  $('shift').value=suggested;updateSub();
});
on('fixDemo',()=>{
  $('trim').checked=!$('trim').checked;
  updateSub();
});
$('issues').onchange=()=>{shown=40;drawCues();};
on('moreCues',()=>{shown+=40;drawCues();});
function updateSub() {
  shown=40;captions=null;suggested=null;
  display('fitBox',false);display('demoLesson',false);
  display('sampleCheck',mode!=='subtitles');
  try{
    const cues=Kit.parse($('source').value);
    if($('shift').value==='' || !$('shift').validity.valid) throw Error('Enter a whole number of milliseconds.');
    const offset=Number($('shift').value),limit=meta?Math.round(meta.seconds*1000):0;
    captions=Kit.retime(cues,offset,$('trim').checked,limit);
    const {items,flagged,changed,blockers}=captions;
    const msg=items.length?items.length+' cues · '+flagged+' flagged · '+changed+' trimmed'+(blockers.length?' · '+blockers[0]:''):'Add captions to check their timing.';
    text('summary',msg);$('summary').className='note '+(flagged?'review':items.length?'good':'');
    if(limit && cues.length && cues.some(c=>c.start+offset<0 || c.end+offset>limit)){
      suggested=Kit.fitShift(cues,offset,limit);
      display('fitBox',true);display('fit',suggested!==null);
      text('fitHint',suggested===null?'No single shift fits every full caption. Review the source times.':
        'The nearest shift that fits every full caption is '+(suggested>0?'+':'')+suggested+' ms.');
    }
    if(previousText!==null && mode==='subtitles' && offset===0 && $('source').value===sampleText){
      const fixed=$('trim').checked;
      display('demoLesson',true);
      text('lessonTitle',fixed?'Overlap fixed':'Two captions overlap by 450 ms');
      text('lessonHint',fixed?'The first line now ends at 2.550 s. Both lines are intact.':'Line 2 starts at 2.550 s. Line 1 ends at 3 s.');
      text('fixDemo',fixed?'Undo fix':'Fix overlap');
    }
  }catch(e){text('summary',e.message);$('summary').className='note review';}
  if(file&&!meta && captions?.items.length)text('summary','Checking video duration before saving…');
  $('srt').disabled=$('vtt').disabled=!!(file&&!meta)||!captions?.canSave;
  display('cuePanel',!!captions?.items.length);
  drawCues();overlay();
}
function drawCues() {
  const list=$('cueList');
  list.replaceChildren();
  if(!captions) return;
  const filtered=captions.items.filter(c=>!$('issues').checked||c.issues.length);
  if(!filtered.length) list.append(make('p','No flags to show.','note'));
  for(const c of filtered.slice(0,shown)) {
    const stamp=ms=>ms<0?'−'+Kit.format(-ms,true):Kit.format(ms,true);
    const item=make('div','','cue');
    const time=make(meta?'button':'span','#'+c.id+'  '+stamp(c.start)+' – '+stamp(c.end),meta?'stamp plain':'stamp');
    if(meta) time.onclick=()=>{v.pause();v.currentTime=Math.max(0,Math.min(c.start/1000+.005,meta.seconds));v.scrollIntoView({block:'center'});overlay();};
    item.append(time,make('span',c.text));
    if(c.issues.length) item.append(make('small',c.issues.join(' · '),'review'));
    list.append(item);
  }
  display('moreCues',filtered.length>shown);
}
function overlay() {
  const now=v.currentTime*1000;
  const cue = file && mode==='subtitles' && captions?.items.find(c=>c.start<=now&&now<c.end);
  const s = cue ? cue.text.replace(/<\/?(?:b|i|u)>/gi,'') : '';
  if (currentText!==s){currentText=s;text('overlay',s);display('overlay',!!s);}
}
v.ontimeupdate=overlay;
v.onseeked=overlay;
for(const ext of ['vtt','srt']) on(ext,()=>{
  updateSub();
  if(!$(ext).disabled && captions?.canSave) save(Kit.serialize(captions.items,ext==='vtt'),'captions.'+ext,ext==='vtt'?'text/vtt;charset=utf-8':'application/x-subrip;charset=utf-8');
});

// Transcode in real time. Request only encoders advertised by this browser.
const formats = [];
if(window.MediaRecorder?.isTypeSupported && HTMLCanvasElement.prototype.captureStream && window.AudioContext) {
  for(const [ext,name,types] of [
    ['mp4','MP4',['video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/mp4;codecs=avc1.42001f,mp4a.40.2','video/mp4']],
    ['webm','WebM',['video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/webm']]
  ]) {
    const mime=types.find(t=>MediaRecorder.isTypeSupported(t));
    if(mime){ formats.push({ext,name,mime}); $('type').add(new Option(name,ext)); }
  }
}
if(formats[0]?.mime==='video/mp4' && formats.some(f=>f.ext==='webm')) $('type').value='webm';
if(!formats.length) $('type').add(new Option('Unavailable',''));
let preset = null;
function plan() {
  if(job) return;
  preset=null; $('start').disabled=true;display('cli',false);
  text('plan','');
  text('encodeIntro',meta?'A new copy keeps the source proportions.':'Choose a video to calculate the bitrate.');
  if(!meta) return;
  try{
    const goal=Number($('goal').value);
    if(!$('goal').validity.valid || !goal) throw Error('Choose a target between 0.01 and 500 MB.');
    const audioK=meta.audio==='missing' ? 0 : 96;
    const kbps=Kit.budget(meta.containerSeconds,goal,audioK);
    const dims=Kit.dims(meta.w,meta.h,Number($('edge').value));
    const format=formats.find(f=>f.ext===$('type').value);
    const msg=dims.join(' × ')+' · '+kbps+' kb/s video'+(audioK?' · 96 kb/s audio':'');
    const filter='scale='+dims.join(':')+':flags=lanczos,setsar=1';
    text('command','ffmpeg -n -i input.mp4 -map 0:v:0 -map "0:a:0?" -vf "'+filter+'" -c:v libx264 -pix_fmt yuv420p -r 30 -b:v '+kbps+'k -c:a aac -b:a 96k -ar 48000 -ac 2 -movflags +faststart output.mp4');
    display('cli',true);
    if(!format) throw Error('Browser recording unavailable. Use the FFmpeg option below.');
    text('plan',msg+(goal*1e6>=file.size?'. This target may produce a larger copy.':''));
    if(format.ext==='mp4') text('plan',$('plan').textContent.replace(/\.$/,'')+'. MP4 codecs depend on your device. For H.264/AAC, use FFmpeg below.');
    preset={goal,kbps,dims,format,audioK}; $('start').disabled=false;
  }catch(e){text('plan',e.message);}
}
for (const k of ['goal','edge','type']) $(k).oninput=()=>{if(!job){clearOutput();plan();}};
on('copy',async()=>{
  try{await navigator.clipboard.writeText($('command').textContent);text('copy','Copied');}
  catch{const r=document.createRange();r.selectNodeContents($('command'));const s=window.getSelection();s.removeAllRanges();s.addRange(r);text('copy','Select and copy text');}
  setTimeout(()=>text('copy','Copy command'),2400);
});
function clearOutput() {
  preview.pause(); preview.onerror=null;preview.onloadedmetadata=null;preview.ondurationchange=null;
  preview.removeAttribute('src');preview.load();$('download').removeAttribute('href');
  if(outputURL) URL.revokeObjectURL(outputURL);
  outputURL='';display('output',false);display('progress',false);text('jobStatus','');
}
function lock(busy) {
  for (const id of ['remove','replace','goal','edge','type','start','linkVideo','pick']) $(id).disabled=busy;
  $('stop').hidden=!busy;$('progress').hidden=!busy;
  v.controls=!busy;v.inert=busy;
  for(const a of document.querySelectorAll('nav a,.brand')) a.inert=busy;
}
function abort(reason) {
  if(!job) return;
  job.problem=reason;
  if(job.rec && job.rec.state!=='inactive') job.rec.stop(); else finish(job);
}
function finish(task) {
  if(job!==task) return;
  job=null;
  const {media,ctx,stream,rec,chunks,format,goal}=task;
  clearInterval(task.watchdog);clearTimeout(task.startTimer);
  clearInterval(task.animation);v.hidden=false;
  if(media){media.onended=media.onerror=media.onplaying=null;media.pause();media.removeAttribute('src');media.load();media.remove();}
  stream?.getTracks().forEach(t=>t.stop());
  if(ctx && ctx.state!=='closed') ctx.close().catch(()=>{});
  lock(false);plan();
  if(task.problem || !chunks.length) return text('jobStatus',task.problem||'No output received. Try a different format.');
  const out = new Blob(chunks,{type:rec.mimeType||format.mime});
  const url=URL.createObjectURL(out);
  outputURL=url;
  preview.onerror=()=>{if(url===outputURL){display('output',false);text('jobStatus','The output could not be played. Try another format.');}};
  preview.onloadedmetadata=()=>{
    if(url!==outputURL) return;
    if(!preview.videoWidth || !preview.videoHeight) return preview.onerror();
    const delta=Math.round(100*(1-out.size/file.size));
    const quality=delta===0?'Similar file size':Math.abs(delta)+'% '+(delta>0?'smaller':'larger');
    const details=size(out.size)+' · '+quality+' · '+(out.size<=goal*1e6?'Within target':'Over target');
    $('download').href=url;
    $('download').download='creator-copy.'+format.ext;
    text('outDetail',details+' · '+preview.videoWidth+' × '+preview.videoHeight);
    const showNotes=info=>{
      if(url!==outputURL)return;
      const warnings=Kit.recordingNotes(out.size,goal,file.size,format.ext,info,task.audioK>0);
      $('outputNotes').replaceChildren(...warnings.map(w=>make('p',w)));
      display('outputNotes',warnings.length>0);
    };
    showNotes(null);
    if(format.ext==='mp4') Kit.mp4(out).then(info=>{
      showNotes(info);
      if(url!==outputURL||!info) return;
      const tags=info.tracks.map(t=>t.codec).filter(Boolean);
      text('outDetail',$('outDetail').textContent+' · '+tags.join(' / '));
    }).catch(()=>{});
    text('jobStatus','Recording finished. Check the picture and audio before sharing.');
    if((task.drawn||0)/meta.containerSeconds<15 && meta.containerSeconds>1) text('jobStatus','Slow rendering detected. Check for skipped frames or use the FFmpeg option.');
    display('output',true);
    const verifyDuration=()=>{
      if(url!==outputURL) return;
      if(Number.isFinite(preview.duration)){
        preview.ondurationchange=null;
        if(Math.abs(preview.duration-meta.containerSeconds)>Math.max(.5,.03*meta.containerSeconds)){
          text('jobStatus','Timing differs from the source. Check the copy or use FFmpeg.');
        }
      }
    };
    if(Number.isFinite(preview.duration)) verifyDuration();
    else {preview.ondurationchange=()=>{verifyDuration();if(Number.isFinite(preview.duration))preview.currentTime=0;};preview.currentTime=1e8;}
  };
  preview.src=url;
}
on('stop',()=>abort('Cancelled. The original is unchanged.'));
document.addEventListener('visibilitychange',()=>{if(document.hidden) abort('Export paused by the browser. Keep this tab visible and restart.');});
window.addEventListener('hashchange',()=>{if(job)abort('Cancelled when leaving the compressor.');});
on('start',async()=>{
  if(!preset||job||!file) return;
  if(batchBusy) return text('jobStatus','Finish or stop the batch before recording a copy.');
  v.pause();clearOutput();lock(true);$('progress').value=0;
  const task=job={...preset,chunks:[],written:0,problem:null};
  const {dims,format,kbps,audioK}=task;
  task.startTimer=setTimeout(()=>{if(job===task&&!task.started)abort('Encoder did not start. Try a different format.');},18000);
  text('jobStatus','Preparing encoder…');
  try{
    const media=task.media=document.createElement('video');
    media.playsInline=true;media.preload='auto';
    media.style.cssText='pointer-events:none;';
    media.setAttribute('aria-hidden','true');v.parentElement.append(media);v.hidden=true;
    const canvas=document.createElement('canvas');
    [canvas.width,canvas.height]=dims;
    const draw=canvas.getContext('2d',{alpha:false});
    const controllable=window.CanvasCaptureMediaStreamTrack && CanvasCaptureMediaStreamTrack.prototype.requestFrame;
    const stream=task.stream=canvas.captureStream(controllable?0:30);
    const videoTrack=stream.getVideoTracks()[0];
    if(audioK) {
      const ctx=task.ctx=new AudioContext();
      const dest=ctx.createMediaStreamDestination();
      ctx.createMediaElementSource(media).connect(dest);
      stream.addTrack(dest.stream.getAudioTracks()[0]);
      await ctx.resume();
      if(task!==job) return;
    } else media.muted=true;
    const rec=task.rec=new MediaRecorder(stream,{mimeType:format.mime,videoBitsPerSecond:kbps*1000,audioBitsPerSecond:96000});
    rec.ondataavailable=e=>{
      if(job!==task || !e.data.size) return;
      task.chunks.push(e.data);task.written+=e.data.size;
      if(task.written>520e6) abort('Output too large for this device. Try a smaller target.');
    };
    rec.onerror=()=>{if(job===task) abort('Recording failed. Try a different output format or FFmpeg.');};
    rec.onstop=()=>finish(task);
    let frames=0;
    const frame=()=>{
      if(task!==job || rec.state==='inactive') return;
      if(media.readyState>=2) { draw.drawImage(media,0,0,...dims); videoTrack.requestFrame?.(); frames++; task.drawn=frames; }
      $('progress').value=media.currentTime/meta.containerSeconds;
      const status='Recording '+Math.min(100,Math.floor(100*$('progress').value))+'% · Keep this tab open';
      if($('jobStatus').textContent!==status) text('jobStatus',status);

    };
    media.onplaying=()=>{
      if(task!==job || task.started) return;
      task.started=true;
      try{draw.drawImage(media,0,0,...dims);rec.start(1000);frame();task.animation=setInterval(frame,1000/30);}
      catch{abort('Encoder could not start. Try another format.');}
    };
    media.onended=()=>{
      if(job!==task) return;
      if(rec.state==='recording'){text('jobStatus','Checking copy…');rec.stop();}
      else abort('No video frames recorded. Try FFmpeg.');
    };
    media.onerror=()=>{if(job===task) abort('Could not decode the source for export.');};
    let last=-1, stalled=0;
    task.watchdog=setInterval(()=>{
      if(media.currentTime===last) stalled++; else stalled=0;
      last=media.currentTime;
      if(stalled>=15&&task===job) abort('Playback stalled. Try a shorter clip or FFmpeg.');
    },1000);
    media.src=sourceURL;
    await media.play();
  }catch{if(job===task)abort('Your browser couldn’t start this encoder. Try another format or the FFmpeg command.');}
});
document.querySelector('.shareArt').style.backgroundImage='linear-gradient(90deg, #130e2fc9, #1a094411),url("'+$('land').src+'")';
view();
if(sharedDemo) addEventListener('DOMContentLoaded',()=>{
  if(!file && !$('source').value.trim()) $('demo').click();
},{once:true});

