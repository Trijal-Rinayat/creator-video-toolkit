/* Creator Video Toolkit | MIT | also exercised by toolkit.test.mjs
   The engine below has no DOM dependencies. Times are integer milliseconds
   unless an argument is explicitly named seconds. Sizes use decimal MB. */
const Kit = (() => {
  "use strict";
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function format(ms, vtt = false) {
    if (!Number.isFinite(ms) || ms < 0) throw Error('Invalid time');
    const n = Math.round(ms), two = x => String(x).padStart(2, '0');
    return [two(Math.floor(n / 3600000)), two(Math.floor(n / 60000) % 60), two(Math.floor(n / 1000) % 60)].join(':')
      + (vtt ? '.' : ',') + String(n % 1000).padStart(3, '0');
  }
  function millis(token) {
    const m = /^(?:(\d{1,5}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/.exec(token);
    if (!m) throw Error('Use hours, minutes, seconds and three millisecond digits.');
    return ((Number(m[1] || 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]);
  }
  function parse(text) {
    if (text.includes('\0')) throw Error('Choose plain UTF-8 text without null characters.');
    if (text.length > 1000000) throw Error('Choose up to 1 million characters.');
    const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    if (!clean) return [];
    const blocks = clean.split(/\n[ \t]*\n(?:[ \t]*\n)*/);
    if (/^WEBVTT(?:[ \t].*)?$/i.test(blocks[0])) blocks.shift();
    if (!blocks.length) throw Error('No captions after the WebVTT header.');
    if (blocks.length > 5000) throw Error('Work with up to 5,000 cues at once.');
    return blocks.map((block, i) => {
      const lines = block.split('\n');
      if (/^\d+$/.test(lines[0].trim())) lines.shift();
      const match = /^(\S+)\s+-->\s+(\S+)$/.exec((lines.shift() || '').trim());
      const prefix = 'Cue ' + (i + 1) + ' · ';
      if (!match) throw Error(prefix + 'Expected a plain timing line. Check blank lines, labels and formatting.');
      if (lines.some(s => s.includes('-->'))) throw Error(prefix + 'Separate each cue with a blank line.');
      let start, end;
      try { start = millis(match[1]); end = millis(match[2]); } catch (e) { throw Error(prefix + e.message); }
      if (end <= start) throw Error(prefix + 'End time must be later than start time.');
      const body = lines.join('\n').trim();
      if (!body) throw Error(prefix + 'Add the missing caption text.');
      if (body.length > 8000) throw Error(prefix + 'Split this very long cue.');
      return { start, end, text: body, id: i + 1 };
    });
  }
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, {granularity:'grapheme'}) : null;
  const length = s => segmenter ? Array.from(segmenter.segment(s)).length : Array.from(s).length;
  function checkOffset(offset) {
    if (!Number.isSafeInteger(offset) || Math.abs(offset) > 3600000) throw Error('Use a whole number of milliseconds within one hour.');
  }
  // Intersect every cue's legal offsets. The first/last cue alone can miss a nested cue.
  function fitShift(cues, requested, limit) {
    checkOffset(requested);
    if (!cues.length || !Number.isSafeInteger(limit) || limit <= 0) return null;
    let low = -3600000, high = 3600000;
    for (const c of cues) {
      low = Math.max(low, -c.start);
      high = Math.min(high, limit - c.end);
    }
    return low <= high ? (clamp(requested, low, high) || 0) : null;
  }
  // Rebuild from the source on every change. Never drop cues to fit a time window.
  function retime(original, offset = 0, trim = false, limit = 0) {
    checkOffset(offset);
    let changed = 0;
    const cues = original.map(c => ({...c, start:c.start + offset, end:c.end + offset}));
    for (let i = 1; i < cues.length; i++) {
      if (cues[i].start < cues[i-1].start) throw Error('Cue ' + cues[i].id + ' starts out of order. Correct the original timing first.');
    }
    const blockers = [];
    const items = cues.map((c, i) => {
      const next = cues[i+1], issues = [];
      let end = c.end, start = c.start;
      if (trim) {
        start = Math.max(0, start);
        if (next) end = Math.min(end, next.start);
        if (limit) end = Math.min(end, limit);
        if (end > start && (end !== c.end || start !== c.start)) {
          c.end = end; c.start = start; changed++;
        }
      }
      if (c.start < 0) {
        issues.push('Before zero');
        blockers.push('Cue #' + c.id + ' starts before zero. Adjust the shift or timing.');
      }
      if (next && c.end > next.start) {
        issues.push('Overlap with #' + next.id);
        if (trim) blockers.push('Cues #' + c.id + ' and #' + next.id + ' need separate start times.');
      }
      if (limit && c.end > limit) {
        issues.push('Past video end');
        if (trim) blockers.push('Cue #' + c.id + ' cannot fit. Adjust the shift or timing before saving.');
      }
      const lines = c.text.replace(/<\/?(?:b|i|u)>/gi, '').split('\n'), sizes = lines.map(length);
      const cps = sizes.reduce((a,b) => a+b, 0) * 1000 / (c.end - c.start);
      if (lines.length > 2) issues.push('Over 2 lines');
      if (sizes.some(n => n > 42)) issues.push('Long line');
      if (cps > 20) issues.push(Math.ceil(cps) + ' chars/s');
      return {...c, issues};
    });
    return {items, changed, blockers, canSave:!blockers.length && items.length > 0, flagged:items.filter(x=>x.issues.length).length};
  }
  function serialize(cues, vtt) {
    return (vtt ? 'WEBVTT\n\n' : '') + cues.map((c,i) =>
      (vtt?'':(i+1)+'\n') + format(c.start,vtt) + ' --> ' + format(c.end,vtt) + '\n' + c.text
    ).join('\n\n') + '\n';
  }
  // A soundtrack can outlast the picture. Use the shorter reliable duration
  // for delivery thresholds and subtitle bounds, never to truncate playback.
  function pictureSeconds(container, video) {
    if (!Number.isFinite(container) || container <= 0) throw Error('Missing a positive duration.');
    return Number.isFinite(video) && video>0 ? Math.min(container,video) : container;
  }
  function inspectMedia(meta,info) {
    const video=info?.tracks.find(t=>t.kind==='vide'), audio=info?.tracks.find(t=>t.kind==='soun');
    const timed= !info?.fragmented && video?.seconds>0;
    const seconds=pictureSeconds(meta.seconds,timed?video.seconds:null);
    return {w:meta.w,h:meta.h,bytes:meta.bytes,seconds,containerSeconds:meta.seconds,
      timing:timed?'picture':'container',videoCodec:video?.codec||null,
      audio:audio?'present':video && !info.incomplete?'missing':'unknown', audioCodec:audio?.codec||null,
      fps:video?.fps||null,fastStart:video&&!info.fragmented?info.beforeData:null};
  }
  const profiles = Object.freeze({
    short:Object.freeze({name:'Short / Reel',ratio:9/16,aspect:'9:16',min:60,mb:6}),
    wide:Object.freeze({name:'Long video',ratio:16/9,aspect:'16:9',min:480,mb:50}),
    any:Object.freeze({name:'Custom',ratio:null,aspect:'Any',min:0,mb:0})
  });
  function presetFor(media) {
    return media.h>media.w?'short':media.w>media.h?'wide':'any';
  }
  function advice(media,goal) {
    const cues=[];
    if (goal.ratio && Math.abs((media.w/media.h)/goal.ratio - 1)>.01)
      cues.push('Check framing for '+goal.aspect+' or choose a different target.');
    const gap=Math.round(goal.min*1000)-Math.round(media.seconds*1000);
    if(gap>0) cues.push('Add at least '+(gap/1000)+' s of picture or revise the duration target.');
    if(goal.mb>0 && media.bytes>goal.mb*1e6) {
      try { cues.push('Try '+budget(media.containerSeconds||media.seconds,goal.mb,media.audio==='missing'?0:96)+' kb/s video for a '+goal.mb+' MB copy.'); }
      catch { cues.push('Increase the size target or shorten the clip.'); }
    }
    if(media.audio==='missing') cues.push('No audio track. Confirm the clip should be silent.');
    if(media.containerSeconds-media.seconds>=0.05) cues.push('Playback outlasts the video track. Check the ending.');
    return cues;
  }
  // Only explicitly listed fields are allowed in downloadable batch reports.
  function batchReport(rows) {
    const items=rows.map((row,i)=>{
      const id=i+1;
      if(!row.media) return {id,status:row.error?'unreadable':'pending'};
      const {w,h,seconds,bytes,containerSeconds,timing,audio,videoCodec,audioCodec,fps,fastStart}=row.media;
      const media={w,h,seconds,bytes,containerSeconds,timing,audio,videoCodec,audioCodec,fps,fastStart};
      const profile=Object.hasOwn(profiles,row.profile)?row.profile:presetFor(media);
      const {ratio,aspect}=profiles[profile];
      const target={aspect,ratio,min:row.min,mb:row.mb};
      if(![target.min,target.mb].every(n=>Number.isFinite(n)&&n>=0))return {id,status:'invalid target'};
      const checks=report(media,target),notes=advice(media,target);
      const status=notes.length || checks.some(c=>!c.pass)?'review':checks.length?'met':'no targets';
      return {id,status,media,profile,target,checks,notes};
    });
    const counts={};
    for(const item of items)counts[item.status]=(counts[item.status]||0)+1;
    return {version:'1.2.0',scope:'Metadata only. Audio presence does not establish sound quality.',counts,items};
  }

  function recordingNotes(bytes,goal,sourceBytes,kind,info,expectAudio){
    const notes=[];
    if(bytes>goal*1e6)notes.push('Over target by '+Math.ceil((bytes-goal*1e6)/1000)+' KB. Try a lower bitrate with the FFmpeg command below.');
    if(bytes>=sourceBytes)notes.push('The new copy is no smaller than the original.');
    if(kind==='mp4'){
      const v=info?.tracks.find(t=>t.kind==='vide'),a=info?.tracks.find(t=>t.kind==='soun');
      if(!v)notes.push('Cannot verify MP4 track types. Check playback on the destination device.');
      else{
        if(expectAudio&&!a)notes.push('Expected an audio track but none was found. Check the source and export again.');
        if(!['avc1','avc3'].includes(v.codec) || (a&&a.codec!=='mp4a'))
          notes.push('This MP4 uses '+[v.codec,a?.codec].filter(Boolean).join(' / ')+'. For H.264 and AAC compatibility, use the FFmpeg command below.');
      }
    }
    return notes;
  }

  function report(v, target) {
    const tests = [];
    if (target.ratio) tests.push({name:'Aspect ratio', pass:Math.abs((v.w / v.h) / target.ratio - 1) <= .01, goal:target.aspect, actual:v.w + ' × ' + v.h});
    if (target.min > 0) tests.push({name:'Duration', pass:Math.round(v.seconds*1000) >= Math.round(target.min*1000), goal:'≥ ' + target.min + ' s',actual:+v.seconds.toFixed(3) + ' s'});
    if (target.mb > 0) {
      const pass=v.bytes <= target.mb*1e6;
      const shown=+(v.bytes/1e6).toFixed(3);
      const actual=!pass && shown<=target.mb ? v.bytes+' bytes' : shown+' MB';
      tests.push({name:'File size',pass,goal:'≤ '+target.mb+' MB',actual});
    }
    return tests;
  }
  // Scan all channels. The quiet threshold applies to the loudest channel per block.
  function audio(channels, sampleRate) {
    if (!channels.length || !channels[0].length || !(sampleRate > 0)) throw Error('No audio samples.');
    const len = channels[0].length, width = Math.max(1,Math.round(sampleRate/4));
    let sum = 0, peak = 0, quiet = -1;
    const gaps = [], wave = new Array(128).fill(0);
    function finish(i) {
      if (quiet >= 0 && i - quiet >= sampleRate) gaps.push([quiet/sampleRate, i/sampleRate]);
      quiet = -1;
    }
    for (let i = 0; i < len; i += width) {
      const stop = Math.min(len, i + width);
      let loudest = 0;
      for (const data of channels) {
        let block = 0;
        for (let j = i; j < stop; j++) {
          const a = Math.abs(data[j]), bin = Math.floor(j * 128 / len);
          wave[bin] = Math.max(wave[bin], a);
          block += a*a;
          peak = Math.max(peak, a);
        }
        sum += block;
        loudest = Math.max(loudest, block / (stop - i));
      }
      if (loudest < 1e-5) { if (quiet < 0) quiet = i; } else finish(i);
    }
    finish(len);
    const db = level => level > 0 ? +(20 * Math.log10(level)).toFixed(2) : null;
    return {peak:db(peak), rms:db(Math.sqrt(sum / (len*channels.length))), gaps, wave, channels:channels.length, seconds:len/sampleRate};
  }
  function budget(seconds, mb, audioK = 96) {
    if (![seconds,mb,audioK].every(Number.isFinite) || seconds <= 0 || mb <= 0 || audioK < 0) throw Error('Enter a positive size and duration.');
    const kbps = Math.floor(mb * 8000 * .95 / seconds - audioK);
    if (kbps < 100) throw Error('Increase the target size to allow at least 100 kb/s for video.');
    return Math.min(30000, kbps);
  }
  function dims(w, h, max) {
    const scale = Math.min(1, max / Math.max(w,h));
    const even = x => Math.max(2,2 * Math.round(x * scale / 2));
    return [even(w), even(h)];
  }
  // Read just the movie metadata, even for a multi-gigabyte MP4 with a trailing moov.
  async function mp4(file) {
    let visits = 0, walked = 0, beforeData = true, position = 0;
    const str = (buf,i) => String.fromCharCode(...new Uint8Array(buf.buffer,buf.byteOffset + i,4));
    function box(buf,i,end) {
      if (++visits > 12000 || i+8 > buf.byteLength) throw Error('Unsupported box count or header.');
      const type = str(buf,i+4), n = buf.getUint32(i), header = n===1 ? 16 : 8;
      const size = n===1 ? Number(buf.getBigUint64(i+8)) : n || end - i;
      if (!Number.isSafeInteger(size) || size<header || i+size>end) throw Error('Invalid media box length.');
      return {size,type,header};
    }
    while (position+8 <= file.size && ++walked <= 256) {
      const view = new DataView(await file.slice(position,position+16).arrayBuffer());
      const {type,size,header} = box(view,0,file.size-position);
      if (type === 'mdat') beforeData = false;
      if (type === 'moov') {
        if (size>16*1024*1024) throw Error('Metadata exceeds the 16 MiB read limit.');
        const m = new DataView(await file.slice(position,position+size).arrayBuffer());
        const children = (a,b) => {
          const boxes = [];
          while (a+8<=b) {
            const child = box(m,a,b);
            boxes.push({name:child.type, from:a+child.header, to:a+child.size});
            a+=child.size;
          }
          return boxes;
        };
        function get(parent,key) {
          if (!parent) return;
          return children(parent.from,parent.to).find(c=>c.name===key);
        }
        const tracks = [];
        const root = children(header,size);
        const movie = root.find(c=>c.name==='mvhd');
        let movieRate=0;
        if(movie && movie.from<movie.to) {
          const version=m.getUint8(movie.from);
          const at=movie.from+(version===1?20:12);
          if(version<=1 && at+4<=movie.to)movieRate=m.getUint32(at);
        }
        for (const trak of root.filter(c=>c.name==='trak').slice(0,32)) {
          const mdia = get(trak,'mdia'), handler = get(mdia,'hdlr');
          const table = get(get(mdia,'minf'),'stbl'), stsd = get(table,'stsd');
          if (!handler || handler.to-handler.from < 12) continue;
          const track = {kind:str(m,handler.from+8)};
          if (stsd && stsd.to-stsd.from>=16) track.codec = str(m,stsd.from+12);
          // Track duration is measured in movie ticks and includes edits.
          // Ignore empty lead-in edits if the full edit list is trustworthy.
          const tkhd=get(trak,'tkhd');
          if (movieRate && tkhd && tkhd.from<tkhd.to) {
            const ver=m.getUint8(tkhd.from);
            const p=tkhd.from+(ver===1?28:20);
            if (ver<=1 && p+(ver===1?8:4)<=tkhd.to) {
              const ticks=ver===1?Number(m.getBigUint64(p)):m.getUint32(p);
              if(Number.isSafeInteger(ticks) && ticks>0 && ticks!==0xffffffff)track.seconds=ticks/movieRate;
            }
            const elst=get(get(trak,'edts'),'elst');
            if(elst && elst.to-elst.from>=8){
              const version=m.getUint8(elst.from),step=version===1?20:12;
              const rows=m.getUint32(elst.from+4);
              if (version<=1 && rows>0 && rows<=5000 && elst.from+8+step*rows<=elst.to) {
                let sum=0;
                for(let r=0;r<rows;r++){
                  const at=elst.from+8+r*step;
                  const time=version===1?Number(m.getBigInt64(at+8)):m.getInt32(at+4);
                  if (time>=0)sum+=version===1?Number(m.getBigUint64(at)):m.getUint32(at);
                }
                if(sum>0 && Number.isSafeInteger(sum))track.seconds=Math.min(track.seconds||Infinity,sum/movieRate);
              }
            }
          }

          const mdhd = get(mdia,'mdhd'), stts = get(table,'stts');
          if (track.kind==='vide' && mdhd && stts && stts.to-stts.from>=8 && mdhd.from<mdhd.to) {
            const p = mdhd.from + (m.getUint8(mdhd.from)===1?20:12);
            let count = 0, time = 0, rows = m.getUint32(stts.from+4);
            if (p+4<=mdhd.to && rows<=250000 && stts.from+8+rows*8<=stts.to) {
              for (let k=0; k<rows; k++) {
                const at=stts.from+8+8*k, frames=m.getUint32(at);
                count+=frames; time+=frames*m.getUint32(at+4);
              }
              if (time && count) track.fps = +(count*m.getUint32(p)/time).toFixed(3);
            }
          }
          tracks.push(track);
        }
        return {beforeData,tracks,incomplete:tracks.length!==root.filter(c=>c.name==='trak').length,fragmented:root.some(c=>c.name==='mvex')};
      }
      position += size;
    }
    return null;
  }
  return { recordingNotes,profiles,presetFor,pictureSeconds,inspectMedia,batchReport,advice,format, millis, parse, fitShift, retime, serialize, report, audio, budget, dims, mp4 };
})();
