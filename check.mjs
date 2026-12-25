#!/usr/bin/env node
/** Offline command-line checks for creators and CI. No npm packages. */
import { readFile, writeFile, stat } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const html = await readFile(new URL('./index.html',import.meta.url),'utf8');
const source = html.match(/<script id="engine">([\s\S]*?)<\/script>/)?.[1];
if (!source) throw Error('Keep the original index.html alongside check.mjs.');
const {default: engine} = await import('data:text/javascript;base64,' + Buffer.from(source+'\nexport default Kit;').toString('base64'));
export const kit = engine;

const help = 'Creator Video Toolkit 1.2.0\n\n'
  + 'node check.mjs [--video clip.mp4] [--subs captions.srt] [options]\n\n'
  + '  --profile short|wide|any   Start with a preset (default any)\n'
  + '  --min SECONDS              Minimum duration, 0 disables\n'
  + '  --mb MEGABYTES             Decimal maximum size, 0 disables\n'
  + '  --audio                    Measure levels and flag quiet ranges\n'
  + '  --shift MILLISECONDS       Change cue times in the report or copy\n'
  + '  --fit                      Choose the nearest full-length shift within the video\n'
  + '  --trim                     Shorten overlaps and trim to video bounds\n'
  + '  --out NEW.srt|NEW.vtt      Write a new subtitle file without overwriting\n'
  + '  --help                     Show this guide\n\n'
  + 'Video needs ffprobe. Optional audio measurement needs ffmpeg.\n'
  + 'Exit codes: 0 clean, 1 review, 2 input or processing error.';
const presets=kit.profiles;
function argumentsFor(argv){
  const options=Object.create(null);
  for(let i=0;i<argv.length;i++){
    const key=argv[i];
    if(['--audio','--trim','--fit'].includes(key)) options[key]=true;
    else if(['--video','--subs','--profile','--shift','--mb','--min','--out'].includes(key)){
      const value=argv[++i];
      if(!value || value.startsWith('--'))throw Error('Missing value for '+key);
      options[key]=value;
    }else throw Error('Unknown option. Use --help for usage.');
  }
  if(!options['--subs'] && !options['--video']) throw Error('Provide --subs or --video.');
  for (const key of ['--audio','--profile','--min','--mb','--fit']) {
    if(options[key] && !options['--video'])throw Error(key+' needs --video.');
  }
  for (const key of ['--out','--shift','--trim','--fit']) {
    if(options[key] && !options['--subs'])throw Error(key+' needs --subs.');
  }
  return options;
}
// Do not open remote URLs or execute a shell. Use local, trusted media inputs.
function run(bin, args, maxBuffer=1024*1024) {
  const child=spawnSync(bin,args,{maxBuffer,timeout:180000,windowsHide:true});
  if(child.error?.code==='ENOENT')throw Error('Install '+bin+' and make it available on PATH.');
  if(child.error || child.status!==0)throw Error(bin+' could not read this input within the processing limits.');
  return child.stdout;
}
// A MediaRecorder WebM can omit its duration. Read only timing fields.
// Bound the output and report only the measured range of the video packets.
function packetSpan(file,stream,flags){
  const points=run('ffprobe',[...flags,'-select_streams',String(stream.index),'-show_packets',
    '-show_entries','packet=pts_time,duration_time','-of','csv=p=0',file],16*1024*1024);
  let start=Infinity,end=-Infinity;
  for(const line of points.toString().split('\n')){
    const [stamp,duration]=line.split(',');
    if(!stamp||!Number.isFinite(Number(stamp)))continue;
    const t=Number(stamp),d=Number(duration);
    start=Math.min(start,t);end=Math.max(end,t+(Number.isFinite(d)&&d>0?d:0));
  }
  return end-start;
}

async function checkVideo(path, options, result) {
  const props=await stat(path);
  if(!props.isFile()) throw Error('Choose a regular video file.');
  const key=options['--profile'] || 'any';
  if(!Object.hasOwn(presets,key))throw Error('Profile must be short, wide or any.');
  const {aspect,ratio,min,mb}=presets[key];
  const target={aspect,ratio,min,mb};
  for(const k of ['mb','min']){
    if(options['--'+k])target[k]=Number(options['--'+k]);
    if(!Number.isFinite(target[k])||target[k]<0)throw Error('Targets must be nonnegative numbers.');
  }
  const file=resolve(path);
  const flags=['-v','error','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm,avi,flv,mpeg,mpegts,ogg'];
  const data=JSON.parse(run('ffprobe',[...flags,'-show_streams','-show_format','-of','json',file]));
  const v=data.streams.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic);
  const a=data.streams.find(s=>s.codec_type==='audio');
  if(!v)throw Error('No video stream found.');
  const duration=Number(data.format.duration),scanPackets=!(Number(v.duration)>0)&&!(duration>0);
  const track=scanPackets?packetSpan(file,v,flags):Number(v.duration);
  const containerSeconds=Number.isFinite(duration)&&duration>0?duration:track;
  const seconds=kit.pictureSeconds(containerSeconds,track);
  if(!Number.isFinite(seconds)||seconds<=0)throw Error('Missing a positive duration.');
  const rotation=Number(v.side_data_list?.find(d=>d.rotation!=null)?.rotation??v.tags?.rotate??0);
  const [w,h]=Math.abs(rotation)%180===90?[v.height,v.width]:[v.width,v.height];
  const meta={w,h,seconds,containerSeconds,timing:scanPackets?'packets':track>0?'picture':'container',bytes:props.size,videoCodec:v.codec_name,audioCodec:a?.codec_name??null};
  result.media=meta;
  result.target=target;
  result.checks=kit.report(meta,target);
  result.review+=result.checks.filter(t=>!t.pass).length;
  if(options['--audio']) {
    if(!a) { result.audio={status:'missing'};result.review++;return; }
    if(containerSeconds>720) throw Error('Audio scan is limited to 12 minutes. Retry without --audio.');
    const n=a.channels===1?1:2;
    const samples=run('ffmpeg',['-nostdin',...flags,'-i',file,'-map','0:a:0','-ac',String(n),'-ar','24000','-t','720','-f','f32le','-'],145*1024*1024);
    const data=new Float32Array(samples.buffer,samples.byteOffset,samples.length/4);
    const channels=Array.from({length:n},(_,index)=>{
      const ch=new Float32Array(Math.floor(data.length/n));
      for(let i=0;i<ch.length;i++)ch[i]=data[i*n+index];
      return ch;
    });
    const {peak,rms,gaps}=kit.audio(channels,24000);
    result.audio={peakDbfs:peak,rmsDbfs:rms,quietRangesSeconds:gaps,channelsMeasured:n};
    result.review+=gaps.length+Number(peak!==null && peak>=-.1);
  }
}
async function checkCaptions(path, options, result){
  const props=await stat(path);
  if(!props.isFile()||props.size>4000000)throw Error('Choose a subtitle file up to 4 MB.');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(await readFile(path));
  const cues=kit.parse(text);
  if(!cues.length||text.includes('\0'))throw Error('Expected UTF-8 subtitle cues.');
  const requested=Number(options['--shift']||0);
  const limit=Math.round((result.media?.seconds||0)*1000);
  const offset=options['--fit']?kit.fitShift(cues,requested,limit):requested;
  if(offset===null)throw Error('No single shift can fit all captions. Edit the source times.');
  const fixed=kit.retime(cues,offset,Boolean(options['--trim']),limit);
  const flags=fixed.items.filter(c=>c.issues.length).map(c=>({cue:c.id,startMs:c.start,endMs:c.end,issues:c.issues}));
  result.subtitles={count:cues.length,requestedMs:requested,offsetMs:offset,trimmed:fixed.changed,canSave:fixed.canSave,flags};
  result.review+=fixed.flagged;
  const out=options['--out'];
  if(out) {
    if(!fixed.canSave)throw Error(fixed.blockers[0]);
    const ext=extname(out).toLowerCase();
    if(!['.srt','.vtt'].includes(ext))throw Error('Output must end in .srt or .vtt.');
    await writeFile(out,kit.serialize(fixed.items,ext==='.vtt'),{flag:'wx'});
  }
}
async function main(argv) {
  if(argv.includes('--help')){console.log(help);return;}
  const opts=argumentsFor(argv);
  const result={version:'1.2.0',review:0};
  if(opts['--video'])await checkVideo(opts['--video'],opts,result);
  if(opts['--subs'])await checkCaptions(opts['--subs'],opts,result);
  console.log(JSON.stringify(result,null,2));
  process.exitCode=result.review?1:0;
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  main(process.argv.slice(2)).catch(e=>{
    const error=e.code==='EEXIST'?'Output already exists. Choose a new name.':e.code==='ENOENT'?'Input file missing.':e.message;
    console.error(JSON.stringify({error}));process.exitCode=2;
  });
}
