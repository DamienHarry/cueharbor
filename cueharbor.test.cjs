'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {readCaptions, selectRole, toSrt, SAMPLE, MAX_BYTES} = require('./cueharbor.js');
const prefix = '1\r\n00:00:00,500 --> 00:00:03,000\r\n';
const fixture = prefix + '【旦】唱\r\n';
const legacy = hex => Buffer.concat([Buffer.from(prefix),Buffer.from(hex,'hex'),Buffer.from('\r\n')]);

test('UTF-8, BOM variants, GB18030 and Big5 preserve Chinese and intervals', () => {
  for (const [bytes, expected, encoding] of [
    [Buffer.from(fixture), 'utf-8'],
    [Buffer.from('\uFEFF' + fixture), 'utf-8'],
    [Buffer.from('\uFEFF' + fixture, 'utf16le'), 'utf-16le'],
    [Buffer.from('\uFEFF' + fixture, 'utf16le').swap16(), 'utf-16be'],
    [legacy('a1beb5a9a1bfb3aa'), 'gb18030', 'gb18030'],
    [legacy('a169a5b9a16ab0db'), 'big5', 'big5']
  ]) {
    const result = readCaptions(bytes, {legacy:encoding});
    assert.equal(result.encoding, expected);
    assert.deepEqual(result.cues, [{start:500,end:3000,words:'【旦】唱',roles:['旦']}]);
  }
});
test('corrupt encodings, non-UTF-8 VTT, and oversize files are rejected', () => {
  assert.throws(() => readCaptions(legacy('a1beb5a9a1bfb3aa')), /Retry this SRT/);
  const bad = Buffer.from('\uFEFF'+SAMPLE, 'utf16le');
  assert.throws(() => readCaptions(bad, {format:'vtt'}), /WebVTT requires UTF-8/);
  assert.throws(() => readCaptions(bad), /WebVTT requires UTF-8/);
  assert.throws(() => readCaptions(Buffer.from(SAMPLE), {format:'vtt', legacy:'big5'}), /WebVTT requires UTF-8/);
  assert.throws(() => readCaptions(new Uint8Array(MAX_BYTES + 1)), /exceeds/);
});
test('each role keeps the full dual-role cue; VTT metadata is not emitted', () => {
  const {cues} = readCaptions(Buffer.from(SAMPLE.replace('WEBVTT\n\n','WEBVTT\n\nNOTE demo only\n\n')), {format:'vtt'});
  assert.equal(selectRole(cues,'旦').length, 2);
  assert.equal(selectRole(cues,'生').length, 1);
  assert.equal(selectRole(cues,'丑').length, 0);
  const output = toSrt(selectRole(cues,'生'));
  assert.equal(output, '1\n00:00:00,500 --> 00:00:03,000\n【旦】听风\n【生】应一声\n');
  assert.deepEqual(readCaptions(Buffer.from(output)).cues, cues.slice(0,1));
});
test('sorts overlapping intervals and requires valid times and nonempty text', () => {
  const subs = '00:00:01,500 --> 00:00:03,000\n【旦·唱】唱\n\n'+fixture;
  const {cues} = readCaptions(Buffer.from(subs));
  assert.deepEqual(cues.map(c=>c.start),[500,1500]);
  assert.equal(selectRole(cues,'旦').length,2);
  assert.throws(() => readCaptions(Buffer.from(fixture.replace('03,000','00,000'))), /Cue 1: End must/);
  assert.throws(() => readCaptions(Buffer.from(prefix)), /Cue 1: Cue is empty/);
  assert.throws(() => readCaptions(Buffer.from('WEBVTT\n00:00.500 --> 00:01.000\n唱')), /blank line/);
});
test('CLI outputs a usable SRT and errors with no output on an unknown role', () => {
  assert.equal(readFileSync(path.join(__dirname,'examples/rehearsal.vtt'),'utf8'), SAMPLE);
  const run = role => spawnSync(process.execPath, [path.join(__dirname,'cueharbor.cjs'),'--role',role,
    path.join(__dirname,'examples/rehearsal.vtt')], {encoding:'utf8'});
  const ok = run('生');
  assert.equal(ok.status,0);
  assert.match(ok.stdout,/【旦】听风\n【生】应一声/);
  const absent = run('丑');
  assert.equal(absent.status,1);
  assert.equal(absent.stdout,'');
  assert.match(absent.stderr,/No cues matched/);
});
test('offline interface wiring keeps previous subtitles after an invalid import', async () => {
  const {runInNewContext} = require('node:vm');
  const elements = new Map();
  const dom = id => {
    if (!elements.has(id)) elements.set(id, {
      value:'', files:[], textContent:'', disabled:false, handlers:{},
      addEventListener(type, handler) { this.handlers[type] = handler; },
      replaceChildren(fragment) { this.options=fragment.options; this.value=this.options[0].value; }
    });
    return elements.get(id);
  };
  let output, saved;
  const host = {
    document:{
      getElementById:dom,
      createDocumentFragment() { return {options:[],append(option) { this.options.push(option); }}; },
      createElement() { return {click() { saved=this.download; }}; }
    },
    Option:function(label,value){Object.assign(this,{label,value});},
    TextEncoder,TextDecoder,Uint8Array,Blob,
    URL:{createObjectURL(blob){output=blob;return 'blob:local';},revokeObjectURL(){}},
    setTimeout(){},
  };
  const run = filename => runInNewContext(readFileSync(path.join(__dirname,filename),'utf8'), host);
  run('cueharbor.js');
  run('app.js');
  dom('sample').handlers.click();
  dom('role').value='生';
  dom('role').handlers.change();
  dom('export').handlers.click();
  assert.match(saved, /\.utf8\.srt$/);
  assert.equal(await output.text(),'1\n00:00:00,500 --> 00:00:03,000\n【旦】听风\n【生】应一声\n');
  const bytes = legacy('a1beb5a9a1bfb3aa');
  dom('file').files=[{name:'old.srt',size:bytes.length,arrayBuffer:async()=>Uint8Array.from(bytes).buffer}];
  const submit = () => dom('import').handlers.submit({preventDefault(){}});
  await submit();
  assert.match(dom('status').textContent,/仍保留/);
  assert.match(dom('preview').textContent,/【生】应一声/);
  dom('encoding').value='gb18030';
  await submit();
  assert.match(dom('status').textContent,/GB18030/);
  assert.match(dom('preview').textContent,/【旦】唱/);
});
