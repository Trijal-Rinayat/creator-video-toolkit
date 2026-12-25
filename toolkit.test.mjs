// Run with node --test toolkit.test.mjs, using Node 20 or newer.
// Import the exact pure functions shipped in the app. No second implementation.
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

const html = await readFile(new URL('./index.html', import.meta.url), 'utf8');
const source = html.match(/<script id="engine">([\s\S]*?)<\/script>/)?.[1];
assert.ok(source, 'Missing the engine script');
const { default: k } = await import('data:text/javascript;base64,' + Buffer.from(source + '\nexport default Kit;').toString('base64'));
const srt = '1\n00:00:00,300 --> 00:00:03,000\nStart.\n\n2\n00:00:02,550 --> 00:00:04,000\nअगली पंक्ति\nNext line.';
const cues = k.parse(srt);
const target = {ratio:9/16,aspect:'9:16',min:60,mb:6};
const clip = {w:540,h:960,seconds:60,bytes:6000000};

test('SRT tolerates BOM, Windows line endings and bilingual cues',()=>{
  const windows = '\ufeff'+srt.replace(/\n/g,'\r\n');
  assert.deepEqual(k.parse(windows), cues);
  assert.equal(cues[1].text, 'अगली पंक्ति\nNext line.');
});
test('SRT and WebVTT both round trip',()=>{
  for (const vtt of [false,true]) assert.deepEqual(k.parse(k.serialize(cues,vtt)),cues);
});
test('hour rollover, compact VTT clock and third decimal',()=>{
  assert.equal(k.millis('01:00:00,001'),3600001);
  assert.equal(k.millis('01:05.071'),65071);
  assert.equal(k.format(3599999.8,true),'01:00:00.000');
});
test('timestamps with impossible values fail clearly',()=>{
  for(const t of ['11:60.000','99:66:00.002','00:10','NaN','-1:00:00,000'])assert.throws(()=>k.millis(t));
});
test('malformed blocks do not vanish on export',()=>{
  for (const t of [srt+'\n\n3\nbad',srt.replace('\n\n','\n'),'WEBVTT','00:00.000 --> 00:01.000',srt.replace('03,000','00,010')]) {
    assert.throws(()=>k.parse(t));
  }
});
test('unsupported VTT settings do not disappear silently',()=>{
  assert.throws(()=>k.parse('WEBVTT\n\n00:00.000 --> 00:02.000 align:center\nHi'));
});
test('limit oversized single cues and files',()=>{
  assert.throws(()=>k.parse('00:00.000 --> 00:01.000\n'+'X'.repeat(8100)));
  assert.throws(()=>k.parse(' '.repeat(1000001)));
});
test('overlap repair preserves the source and all text',()=>{
  assert.equal(k.retime(cues).flagged,1);
  const out=k.retime(cues,0,true);
  assert.equal(out.items[0].end,2550);
  assert.equal(out.flagged,0);
  assert.equal(out.changed,1);
  assert.equal(cues[0].end,3000);
  assert.deepEqual(out.items.map(x=>x.text),cues.map(x=>x.text));
});
test('positive offsets move both endpoints later without accumulating',()=>{
  for (let i=0;i<2;i++) {
    const moved=k.retime(cues,25).items[0];
    assert.equal(moved.start,325);assert.equal(moved.end,3025);
  }
});
test('partly negative cues can be clipped to zero',()=>{
  assert.equal(k.retime(cues,-500).canSave,false);
  const fixed=k.retime(cues,-500,true);
  assert.equal(fixed.items[0].start,0);assert.equal(fixed.canSave,true);
});
test('a cue entirely before zero is retained and blocks export',()=>{
  const fixed=k.retime(cues,-4000,true);
  assert.equal(fixed.items.length,2);assert.equal(fixed.canSave,false);
});
test('trim to the video end without inventing intervals',()=>{
  assert.equal(k.retime(cues,0,true,3500).items[1].end,3500);
  assert.ok(k.retime(cues,0,true,1000).items[1].issues.includes('Past video end'));
});
test('out-of-order and invalid offsets require manual review',()=>{
  assert.throws(()=>k.retime([...cues].reverse()),/order/);
  for (const n of [NaN,Infinity,3600001,.1]) assert.throws(()=>k.retime(cues,n));
});
test('simultaneous starts stay visible for manual review',()=>{
  const sameStart=[cues[0],{...cues[1],start:cues[0].start}];
  assert.ok(k.retime(sameStart,0,true).items[0].issues.includes('Overlap with #2'));
});
test('readability flags cover long lines, line count and speed',()=>{
  const t='00:00.000 --> 00:01.000\n'+'A'.repeat(43)+'\nB\nC';
  const issues=k.retime(k.parse(t)).items[0].issues;
  assert.deepEqual(issues,['Over 2 lines','Long line','45 chars/s']);
});
test('exact vertical thresholds pass',()=>assert.ok(k.report(clip,target).every(t=>t.pass)));
test('one millisecond short and one byte over are flagged',()=>{
  assert.deepEqual(k.report({...clip,bytes:6000001,seconds:59.999},target).map(t=>t.pass),[true,false,false]);
});
test('zero targets and no aspect omit their checks',()=>assert.deepEqual(k.report(clip,{min:0,mb:0,ratio:null}),[]));
test('aspect allows small rounding errors but catches wrong orientation',()=>{
  assert.ok(k.report({...clip,w:542},target)[0].pass);
  assert.ok(!k.report({...clip,w:960,h:540},target)[0].pass);
});
test('quiet ranges include a trailing second',()=>{
  const a=new Float32Array(400);a.fill(.5,100,300);
  const summary=k.audio([a],100);
  assert.deepEqual(summary.gaps,[[0,1],[3,4]]);
  assert.equal(summary.peak,-6.02);
  assert.equal(summary.wave.length,128);
});
test('one active channel prevents false silence',()=>{
  const a=new Float32Array(100),b=new Float32Array(100).fill(.01);
  assert.deepEqual(k.audio([a,b],100).gaps,[]);
});
test('sub-second pause is ignored and digital zero is JSON safe',()=>{
  assert.deepEqual(k.audio([new Float32Array(99)],100).gaps,[]);
  assert.equal(k.audio([new Float32Array(100)],100).rms,null);
});
test('bitrate leaves five percent and budgets audio',()=>{
  assert.equal(k.budget(60,6),664);
  assert.equal(k.budget(60,6,0),760);
  assert.throws(()=>k.budget(60,.1));assert.throws(()=>k.budget(0,2));
});
test('even output dimensions and no scale-up of even inputs',()=>{
  assert.deepEqual(k.dims(1080,1920,960),[540,960]);
  assert.deepEqual(k.dims(640,360,960),[640,360]);
  assert.deepEqual(k.dims(864,486,540),[540,304]);
});

const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
function atom(type,...parts){
  const body=Buffer.concat(parts);
  return Buffer.concat([u32(8+body.length),Buffer.from(type),body]);
}
const media=atom('mdat',Buffer.alloc(24));
const stsd=atom('stsd',u32(0),u32(1),atom('avc1'));
const stts=atom('stts',u32(0),u32(1),u32(60),u32(1000));
const mdhd=atom('mdhd',Buffer.alloc(12),u32(30000));
const hdlr=atom('hdlr',Buffer.alloc(8),Buffer.from('vide'));
const movie=atom('moov',atom('trak',atom('mdia',hdlr,mdhd,atom('minf',atom('stbl',stsd,stts)))));
test('movie table yields codec, average fps and fast start',async()=>{
  const summary=await k.mp4(new Blob([movie,media]));
  assert.equal(summary.beforeData,true);
  assert.deepEqual(summary.tracks,[{kind:'vide',codec:'avc1',fps:30}]);
});
test('movie metadata after media is identified',async()=>{
  assert.equal((await k.mp4(new Blob([media,movie]))).beforeData,false);
});
test('extended headers and fragmented movies',async()=>{
  const longHeader=Buffer.concat([u32(1),Buffer.from('free'),u32(0),u32(16)]);
  assert.ok((await k.mp4(new Blob([longHeader,atom('moov',atom('mvex'))]))).fragmented);
});
test('a damaged box length fails without scanning the rest',async()=>{
  await assert.rejects(k.mp4(new Blob([u32(5000),Buffer.from('moov')])));
  assert.equal(await k.mp4(new Blob([media])),null);
});
test('the example is embedded and no remote assets are required',()=>{
  assert.match(html,/<script id="clip" type="application\/octet-stream">GkXf/);
  assert.doesNotMatch(html,/\b(?:src|href)="https?:/);
  assert.doesNotMatch(html,/\b(?:fetch|sendBeacon|XMLHttpRequest|WebSocket)\s*\(/);
});

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
const run=(...args)=>spawnSync(process.execPath,[fileURLToPath(new URL('./check.mjs',import.meta.url)),...args],{encoding:'utf8'});
async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),'creator-check-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const input=join(dir,'Test captions.srt'),out=join(dir,'Result.vtt');
  await writeFile(input,srt);
  return {input,out};
}
test('CLI flags overlap and omits source names and caption text',async t=>{
  const {input}=await fixture(t);
  const res=run('--subs',input);
  assert.equal(res.status,1);
  assert.equal(JSON.parse(res.stdout).review,1);
  assert.doesNotMatch(res.stdout,/Test captions|Start\.|अगली/);
});
test('CLI trim turns the sample into a clean VTT',async t=>{
  const {input,out}=await fixture(t);
  const res=run('--subs',input,'--trim','--shift','100','--out',out);
  assert.equal(res.status,0);
  assert.equal(JSON.parse(res.stdout).subtitles.trimmed,1);
  assert.equal(k.parse(await readFile(out,'utf8'))[0].end,2650);
  assert.equal(await readFile(input,'utf8'),srt);
});
test('CLI rejects an existing destination without overwriting it',async t=>{
  const {input,out}=await fixture(t);
  await writeFile(out,'preserve me');
  const res=run('--subs',input,'--trim','--out',out);
  assert.equal(res.status,2);
  assert.match(res.stderr,/already exists/);
  assert.equal(await readFile(out,'utf8'),'preserve me');
});
test('CLI bad input yields error status and no report',()=>{
  const res=run('--min','5','--subs','unused.srt');
  assert.equal(res.status,2);
  assert.equal(res.stdout,'');
  assert.match(res.stderr,/needs --video/);
});
test('CLI usage can be printed without FFmpeg',()=>{
  const res=run('--help');
  assert.equal(res.status,0);assert.match(res.stdout,/--audio/);
});

