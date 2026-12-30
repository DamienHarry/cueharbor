'use strict';

const MAX_BYTES = 6_000_000;
const MAX_CHARS = 1_500_000;
const LEGACY = new Set(['gb18030', 'big5']);

function decodeCaption(bytes, {format='srt', legacy}={}) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Expected subtitle bytes.');
  if (bytes.length > MAX_BYTES) throw new RangeError('Subtitle file exceeds 6 MB.');
  if (format !== 'srt' && format !== 'vtt') throw new RangeError('Choose SRT or WebVTT.');
  if (legacy !== undefined && !LEGACY.has(legacy)) throw new RangeError('Choose GB18030 or Big5.');
  if (format === 'vtt' && legacy !== undefined) throw new RangeError('WebVTT requires UTF-8.');
  const bom = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
    : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be'
    : bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 'utf-8'
    : null;
  if (format === 'vtt' && bom && bom !== 'utf-8') throw Error('WebVTT requires UTF-8.');
  const encoding = bom || legacy || 'utf-8';
  let text;
  try {
    text = new TextDecoder(encoding, {fatal:true}).decode(bytes);
  } catch {
    const retry = format === 'srt' && !bom && !legacy ? ' Retry this SRT as GB18030 or Big5 if you know its encoding.' : '';
    throw Error('Subtitle bytes could not be decoded as ' + encoding + '.' + retry);
  }
  if (text.length > MAX_CHARS) throw new RangeError('Subtitle exceeds 1,500,000 characters.');
  if (text.includes('\0')) throw Error('Subtitle contains a NUL character; check its format and encoding.');
  const vtt = /^WEBVTT(?:[ \t\r\n]|$)/.test(text);
  if (vtt && encoding !== 'utf-8') throw Error('WebVTT requires UTF-8 regardless of filename.');
  if (format === 'vtt' && !vtt) throw Error('Expected a WEBVTT header.');
  return {text, encoding};
}

function stamp(ms) {
  const pad = (x,n=2) => String(x).padStart(n,'0');
  return pad(Math.floor(ms / 3600000)) + ':' + pad(Math.floor(ms / 60000) % 60) + ':' +
    pad(Math.floor(ms / 1000) % 60) + ',' + pad(ms % 1000,3);
}
function toSrt(cues) {
  if (!Array.isArray(cues) || cues.length > 5000) throw Error('Expected up to 5000 subtitle cues.');
  return cues.map(({start,end,words},i)=>{
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start)
      throw Error('Invalid timestamp in cue ' + (i+1) + '.');
    const text = typeof words === 'string' ? words.replace(/\r\n?/g,'\n').trim() : '';
    if (!text || /\n[ \t]*\n|\0/.test(text)) throw Error('Cue text cannot be blank or contain an empty line.');
    return (i+1) + '\n' + stamp(start) + ' --> ' + stamp(end) + '\n' + text + '\n';
  }).join('\n');
}

const MAX_CUES = 5000;
const SAMPLE = 'WEBVTT\n\n00:00.500 --> 00:03.000\n<v 旦>听风</v>\n<v 生>应一声</v>\n\n00:03.200 --> 00:05.000\n<v 旦>再唱一遍</v>\n';

const FERRY = "WEBVTT\n\n00:00.300 --> 00:00.800\n<v Chorus>House lights.</v>\n\n00:01.000 --> 00:02.000\n<v Mara>Has the ferry left?</v>\n\n00:02.200 --> 00:02.900\n<v Theo>Only the first one.</v>\n\n00:03.000 --> 00:04.200\n<v Mara>Then we have time.</v><v Theo>Wait.</v>\n\n00:04.000 --> 00:04.600\n<v Chorus>Last call!</v>\n\n00:05.700 --> 00:06.500\n<v Mara>Here is my ticket.</v>\n";

function millis(stamp, vtt) {
  const m = (vtt ? /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/
    : /^(\d{2,}):([0-5]\d):([0-5]\d),(\d{3})$/).exec(stamp);
  if (!m) throw Error('Invalid timestamp: ' + stamp);
  const result = ((Number(m[1] || 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]);
  if (!Number.isSafeInteger(result)) throw Error('Timestamp is too large.');
  return result;
}

// Only rewrite a whole line of closed sibling voice spans. Mixed narration
// and open/nested spans fall back to the original text normalization.
function splitSiblingVoices(line) {
  const tags = /<v(?:\.[^\s<>]+)*[ \t]+[^<>\r\n]+>|<\/v>/g;
  let start = -1, cursor = 0;
  const spans = [];
  for (const tag of line.matchAll(tags)) {
    if (tag[0] === '</v>') {
      if (start < 0) return line;
      cursor = tag.index + tag[0].length;
      spans.push(line.slice(start,cursor));
      start = -1;
    } else {
      if (start >= 0 || line.slice(cursor,tag.index).trim()) return line;
      start = tag.index;
    }
  }
  if (start >= 0 || spans.length < 2 || line.slice(cursor).trim()) return line;
  return spans.join('\n');
}
function voiceLabels(text) {
  text = text.split('\n').map(splitSiblingVoices).join('\n');
  return text.replace(/<v(?:\.[^\s<>]+)*[ \t]+([^<>\r\n]+)>/g, (_, name) => {
    const label = name.trim();
    if (!label || /[【】]/.test(label)) throw Error('Invalid WebVTT voice label.');
    return '【' + label + '】';
  }).replace(/<\/v>/g, '');
}
function cueRoles(text) {
  const roles = new Set();
  for (const line of text.split('\n')) {
    // Only treat a leading bracket label as a role, never brackets in dialogue.
    const label = /^\s*【([^】]+)】/.exec(line);
    const role = label?.[1].split(/[·・]/, 1)[0].trim();
    if (role) roles.add(role);
  }
  return [...roles];
}
function readCaptions(bytes, {format = 'srt', legacy} = {}) {
  const {text, encoding} = decodeCaption(bytes, {format, legacy});
  const src = text.replace(/\r\n?/g, '\n');
  const vtt = /^WEBVTT(?:[ \t\n]|$)/.test(src);
  const blocks = src.split(/\n(?:[ \t]*\n)+/).filter(b => b.trim());
  if (vtt) {
    const header = blocks.shift();
    if (header.includes('\n') || header.includes('-->')) throw Error('Separate the WEBVTT header from cues with a blank line.');
  }
  const cues = [];
  for (const block of blocks) {
    const lines = block.split('\n');
    const nestedTime = line => /^[ \t]*(?:\d{2,}:)?\d{2}:\d{2}[.,]\d{3}[ \t]+-->/.test(line);
    if (vtt && /^(?:NOTE(?:[ \t]|$)|(?:STYLE|REGION)$)/.test(lines[0])) {
      if (lines.slice(1).some(nestedTime)) throw Error('Separate comments or styles from cues with a blank line.');
      continue;
    }
    if (cues.length >= MAX_CUES) throw Error('Subtitle contains more than 5000 cues.');
    if (!lines[0].includes('-->') && (vtt || /^\s*\d+\s*$/.test(lines[0]))) lines.shift();
    const heading = lines.shift()?.trim() ?? '';
    const timing = (vtt ? /^(\S+)[ \t]+-->[ \t]+(\S+)(?:[ \t]+.*)?$/
      : /^(\S+)[ \t]+-->[ \t]+(\S+)$/).exec(heading);
    try {
      if (!timing) throw Error('Expected a timestamp line.');
      const start = millis(timing[1], vtt), end = millis(timing[2], vtt);
      if (end <= start) throw Error('End must be after start.');
      if (lines.some(nestedTime)) throw Error('A blank line is missing between cues.');
      const payload = lines.join('\n').trim();
      const words = vtt ? voiceLabels(payload).split('\n').filter(line => line.trim()).join('\n').trim() : payload;
      if (!words) throw Error('Cue is empty.');
      cues.push({start, end, words, roles: cueRoles(words)});
    } catch (e) { throw Error('Cue ' + (cues.length + 1) + ': ' + e.message); }
  }
  if (!cues.length) throw Error('No timed cues found.');
  return {format: vtt ? 'vtt' : 'srt', encoding, cues: cues.sort((a,b) => a.start - b.start)};
}
function selectRole(cues, role) {
  return role === undefined ? cues : cues.filter(cue => cue.roles.includes(role));
}
// Build a chronological union of half-open rehearsal intervals. No dialogue leaves this path.
function rehearsalCuts(cues, lead=0, tail=0) {
  if (!Array.isArray(cues) || !cues.length || cues.length > MAX_CUES) throw Error('Choose 1 to 5000 cues.');
  const padding = value => {
    if (!/^[0-9]{1,5}$/.test(String(value)) || Number(value)>60000)
      throw Error('Use whole milliseconds from 0 to 60000.');
    return Number(value);
  };
  lead=padding(lead);tail=padding(tail);
  const intervals=cues.map(({start,end})=>{
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=end||!Number.isSafeInteger(end+tail))
      throw Error('Invalid source interval.');
    return {start:Math.max(0,start-lead),end:end+tail};
  }).sort((a,b)=>a.start-b.start||a.end-b.end);
  return union(intervals);
}
// Every caller passes freshly allocated, sorted half-open intervals.
function union(intervals) {
  const merged=[];
  for(const span of intervals){
    const prev=merged.at(-1);
    if(prev && span.start<=prev.end)prev.end=Math.max(prev.end,span.end);
    else merged.push(span);
  }
  return merged;
}
function cutsCsv(spans) {
  return 'in_ms,out_ms\n'+spans.map(s=>s.start+','+s.end+'\n').join('');
}
function duration(spans) {
  return spans.reduce((total, span) => total + (span.end - span.start), 0);
}

// Count time once even when several speakers have simultaneous cues.
function intersectionMs(a, b) {
  let i=0, j=0, sum=0;
  while (i<a.length && j<b.length) {
    const left=a[i], right=b[j];
    sum+=Math.max(0,Math.min(left.end,right.end)-Math.max(left.start,right.start));
    if (left.end<=right.end) i++;
    if (right.end<=left.end) j++;
  }
  return sum;
}

// Padding stays connected to a selected cue. Stop at the first excluded
// interval on each side. A cue touching the edge from inside the selection
// cannot obstruct padding on the outside. The two edges therefore need
// different strict inequalities. All three lists have increasing endpoints.
function planRehearsal(cues, role, lead=0, tail=0) {
  if (!Array.isArray(cues) || !cues.length || cues.length>MAX_CUES)
    throw Error('Choose 1 to 5000 cues.');
  const selected=[], excluded=[];
  let shared=0;
  for (const cue of cues) {
    if (!Array.isArray(cue.roles)) throw Error('Missing cue roles.');
    if (role===undefined || cue.roles.includes(role)) {
      selected.push(cue);
      if (cue.roles.length>1) shared++;
    } else excluded.push(cue);
  }
  if (!selected.length) throw Error('No cues matched that role.');
  const full=rehearsalCuts(selected,lead,tail);
  const core=rehearsalCuts(selected);
  const other=excluded.length ? rehearsalCuts(excluded) : [];
  let left=0, right=0;
  const trimmed=union(core.map(({start,end})=>{
    while (left<other.length && other[left].start<start) left++;
    while (right<other.length && other[right].end<=end) right++;
    const from=Math.max(0,start-Number(lead));
    const to=end+Number(tail);
    return {
      start:left ? Math.min(start,Math.max(from,other[left-1].end)) : from,
      end:right<other.length ? Math.max(end,Math.min(to,other[right].start)) : to
    };
  }));
  const fixed=intersectionMs(core,other);
  const extra=intersectionMs(full,other)-fixed;
  const stats={
    format:'cueharbor-padding/1', cues:cues.length, selected:selected.length, shared,
    fullClips:full.length, trimmedClips:trimmed.length,
    selectedMs:duration(core), fullMs:duration(full), trimmedMs:duration(trimmed),
    paddingOverlapMs:extra, coreOverlapMs:fixed
  };
  return {full,trimmed,core,other,stats};
}

// Match the output of an edit list with no repeats, no gaps on the target
// timeline and every selected subtitle fully covered. Refuse partial inputs.
function retime(cues, clips) {
  if (!Array.isArray(clips) || !clips.length || clips.length>MAX_CUES ||
      !Array.isArray(cues) || !cues.length || cues.length>MAX_CUES)
    throw Error('Expected cues and chronological clips.');
  let previous=0;
  for (const {start,end} of clips) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start<previous || end<=start) throw Error('Invalid or overlapping clips.');
    previous=end;
  }
  let index=0, cursor=0;
  // Like Cutline Conform, break start-time ties by end, then input order.
  return cues.slice().sort((a,b)=>a.start-b.start||a.end-b.end).map(cue=>{
    const {start,end}=cue;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start<0 || end<=start)
      throw Error('Invalid source interval.');
    while (index<clips.length && clips[index].end<=start) {
      cursor+=clips[index].end-clips[index].start;
      index++;
    }
    const clip=clips[index];
    if (!clip || start<clip.start || end>clip.end) throw Error('A selected cue is outside the clips.');
    return {...cue,start:cursor+(start-clip.start),end:cursor+(end-clip.start)};
  });
}

const CueHarbor = {readCaptions, selectRole, toSrt, rehearsalCuts, cutsCsv,
  planRehearsal, retime, SAMPLE, FERRY, MAX_BYTES};
if (typeof module !== 'undefined') module.exports = CueHarbor;
