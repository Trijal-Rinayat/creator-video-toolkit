// Optional media integration suite. All inputs are tiny synthetic clips.
// Requires Node 20+, FFmpeg (including encoders mpeg4, aac and libvpx) and ffprobe.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kit } from './check.mjs';

const cli=fileURLToPath(new URL('./check.mjs',import.meta.url));
let directory,tail,silent,rotated,stream,subs;
function launch(bin,args,code=0) {
  const child=spawnSync(bin,args,{encoding:'utf8',timeout:30000});
  assert.equal(child.status,code,String(child.error||child.stderr||child.stdout).slice(0,300));
  return child.stdout;
}
function check(file,code,...args){
  return JSON.parse(launch(process.execPath,[cli,'--video',file,...args],code));
}
function render(...args){launch('ffmpeg',['-nostdin','-loglevel','error','-n',...args]);}
before(async()=>{
  directory=await mkdtemp(join(tmpdir(),'creator-media-'));
  tail=join(directory,'Private filename.mp4');
  silent=join(directory,'landscape.mp4');
  rotated=join(directory,'rotated.mp4');
  stream=join(directory,'live.webm');
  subs=join(directory,'test.srt');
  await writeFile(subs,'1\n00:00:00,100 --> 00:00:01,900\nSample caption.\n');
  render('-f','lavfi','-i','color=c=blue:s=90x160:r=10:d=2',
    '-f','lavfi','-i','anullsrc=r=24000:cl=stereo:d=3','-c:v','mpeg4','-c:a','aac','-movflags','faststart',tail);
  render('-f','lavfi','-i','color=c=red:s=160x90:r=15:d=2','-an','-c:v','mpeg4',silent);
  // FFmpeg 6+ writes a display matrix with -display_rotation. Older builds
  // support the equivalent output metadata on a stream copy.
  const version=launch('ffmpeg',['-version']).match(/version (?:n)?(\d+)/);
  if(Number(version?.[1])>=6)render('-display_rotation','90','-i',silent,'-c','copy',rotated);
  else render('-i',silent,'-c','copy','-metadata:s:v:0','rotate=90',rotated);
  render('-f','lavfi','-i','color=c=green:s=90x160:r=10:d=2','-an','-c:v','libvpx','-live','1',stream);
});
after(async()=>{if(directory)await rm(directory,{recursive:true,force:true});});
test('browser and CLI agree on the end of the picture before a longer audio track',async()=>{
  const report=check(tail,1,'--profile','short','--min','3');
  assert.deepEqual(report.checks.map(c=>c.pass),[true,false,true]);
  assert.equal(report.media.seconds,2);
  const info=await kit.mp4(new Blob([await readFile(tail)]));
  const meta=kit.inspectMedia({...report.media,seconds:report.media.containerSeconds},info);
  assert.equal(meta.seconds,2);
  assert.equal(meta.audio,'present');
  assert.equal(meta.fastStart,true);
  assert.doesNotMatch(JSON.stringify(report),/Private filename/);
});
test('fit protects the last caption when the soundtrack outlasts the image',async()=>{
  const out=join(directory,'final.vtt');
  const report=check(tail,0,'--subs',subs,'--shift','900','--fit','--trim','--out',out);
  assert.equal(report.subtitles.offsetMs,100);
  assert.equal(kit.parse(await readFile(out,'utf8'))[0].end,2000);
});
test('zero audio samples are measured as digital silence',()=>{
  const report=check(tail,1,'--audio');
  assert.equal(report.audio.peakDbfs,null);
  assert.equal(report.audio.quietRangesSeconds[0][0],0);
  assert.ok(report.audio.quietRangesSeconds[0][1]>=2.9);
});
test('missing sound is distinguishable from an encoded silent track',async()=>{
  const report=check(silent,1,'--audio');
  assert.equal(report.audio.status,'missing');
  const info=await kit.mp4(new Blob([await readFile(silent)]));
  assert.equal(kit.inspectMedia(report.media,info).audio,'missing');
});
test('display rotation is applied before checking a vertical preset',()=>{
  const report=check(rotated,0,'--profile','short','--min','2');
  assert.deepEqual([report.media.w,report.media.h],[90,160]);
});
test('headerless duration in a streaming WebM is recovered from packet times',()=>{
  const report=check(stream,0,'--profile','short','--min','1.8');
  assert.equal(report.media.timing,'packets');
  assert.ok(report.media.seconds>=1.9&&report.media.seconds<=2.1);
});
