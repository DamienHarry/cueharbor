'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {mkdtempSync, readFileSync, rmSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {readCaptions, selectRole, toSrt, SAMPLE, MAX_BYTES} = require('./cueharbor.js');
const prefix = '1\r\n00:00:00,500 --> 00:00:03,000\r\n';
const fixture = prefix + '【旦】唱\r\n';
const legacy = hex => Buffer.concat([Buffer.from(prefix),Buffer.from(hex,'hex'),Buffer.from('\r\n')]);

const inlineCue = words => 'WEBVTT\n\n00:00.500 --> 00:03.000\n' + words + '\n';
const siblingVtt = inlineCue('<v.arias 旦>園裡起風了。</v> \t<v 生>我去掩門。</v>') +
  '\n00:03.200 --> 00:05.000\n<v 旦>且慢。</v>\n';
const siblingSrt = '1\n00:00:00,500 --> 00:00:03,000\n【旦】園裡起風了。\n【生】我去掩門。\n';

test('same-line closed voice spans yield one timed cue and both roles', () => {
  const {cues} = readCaptions(Buffer.from(siblingVtt), {format:'vtt'});
  const selected = selectRole(cues,'生');
  assert.equal(cues.length, 2);
  assert.equal(selectRole(cues,'旦').length, 2);
  assert.deepEqual(selected, [
    {start:500,end:3000,words:'【旦】園裡起風了。\n【生】我去掩門。',roles:['旦','生']}
  ]);
  assert.equal(toSrt(selected), siblingSrt);
});

test('mixed inline dialogue and unclosed spans retain their original line semantics', () => {
  const cases = [
    ['<v 旦>甲</v> 敘事 <v 生>乙</v>', '【旦】甲 敘事 【生】乙', ['旦']],
    ['<v 旦>甲</v> <v 生>乙</v> 旁白', '【旦】甲 【生】乙 旁白', ['旦']],
    ['旁白 <v 旦>甲</v> <v 生>乙</v>', '旁白 【旦】甲 【生】乙', []],
    ['<v 旦>甲</v> <v 生>乙', '【旦】甲 【生】乙', ['旦']],
    ['<v 旦>甲', '【旦】甲', ['旦']],
  ];
  for (const [payload, words, roles] of cases) {
    const {cues} = readCaptions(Buffer.from(inlineCue(payload)), {format:'vtt'});
    assert.deepEqual(cues, [{start:500,end:3000,words,roles}], payload);
  }
});

test('CLI retains both same-line speakers and original timestamps on VTT → SRT → SRT', t => {
  const tmp = mkdtempSync(path.join(tmpdir(),'cueharbor-inline-'));
  t.after(() => rmSync(tmp,{recursive:true,force:true}));
  const vtt = path.join(tmp,'rehearsal.vtt'), srt = path.join(tmp,'rehearsal.srt');
  writeFileSync(vtt,siblingVtt);
  const run = (role, source) => spawnSync(process.execPath, [path.join(__dirname,'cueharbor.cjs'),'--role',role,source], {encoding:'utf8',timeout:10_000});
  const converted = run('生',vtt);
  assert.equal(converted.status,0,converted.stderr);
  assert.equal(converted.stdout,siblingSrt);
  writeFileSync(srt,converted.stdout);
  for (const role of ['旦','生']) {
    const roundTripped = run(role,srt);
    assert.equal(roundTripped.status,0,roundTripped.stderr);
    assert.equal(roundTripped.stdout,siblingSrt);
  }
});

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
      value:'', files:[], textContent:'', disabled:false, handlers:{},options:[{value:''}],
      setAttribute(k,v){this[k]=v;},classList:{toggle(){}},
      addEventListener(type, handler) { this.handlers[type] = handler; },
      replaceChildren(fragment) { this.options=fragment.options; this.value=this.options[0].value; }
    });
    return elements.get(id);
  };
  let output, saved;
  const host = {
    location:{hash:'#zh'},window:{matchMedia(){return {matches:false};}},
    document:{
      documentElement:{}, querySelectorAll(){return [];},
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

  dom('encoding').value='';
  const inlineBytes = new TextEncoder().encode(siblingVtt);
  dom('file').files=[{name:'one-line.vtt',size:inlineBytes.length,arrayBuffer:async()=>inlineBytes.buffer}];
  await submit();
  assert.ok(dom('role').options.some(option => option.value === '生'));
  dom('role').value='生';
  dom('role').handlers.change();
  assert.equal(dom('preview').textContent,siblingSrt);
  dom('export').handlers.click();
  assert.equal(saved,'one-line.utf8.srt');
  assert.equal(await output.text(),siblingSrt);
});

const {rehearsalCuts,cutsCsv}=require('./cueharbor.js');
test("role clips merge touching padded ranges and never include dialogue",()=>{
  const {cues}=readCaptions(Buffer.from(SAMPLE),{format:"vtt"});
  assert.equal(cutsCsv(rehearsalCuts(cues,100,100)),"in_ms,out_ms\n400,5100\n");
  assert.equal(cutsCsv(rehearsalCuts(selectRole(cues,"生"),600,500)),"in_ms,out_ms\n0,3500\n");
  assert.deepEqual(rehearsalCuts(cues),[{start:500,end:3000},{start:3200,end:5000}]);
  for(const arg of [-1,"",60001,"0x10"," 3",3.5,NaN])assert.throws(()=>rehearsalCuts(cues,arg,0));
  assert.throws(()=>rehearsalCuts([{start:0,end:Number.MAX_SAFE_INTEGER}],0,1));
  assert.equal(cues[0].start,500);
});
test("missing separators do not leave raw timestamps in dialogue",()=>{
  const srt='1\n00:00:01,000 --> 00:00:02,000\nline\n2\n00:00:03,000 --> 00:00:04,000\nnext';
  assert.throws(()=>readCaptions(Buffer.from(srt)),/blank line/);
  const vtt="WEBVTT\n\nNOTE missing line\n00:00.100 --> 00:01.500\nhidden\n\n00:04.000 --> 00:05.000\nshown";
  assert.throws(()=>readCaptions(Buffer.from(vtt),{format:"vtt"}),/blank line/);
});
test("500 randomized rehearsal cut lists cover exactly the padded source milliseconds",()=>{
  let seed=455;
  const rand=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n);
  for(let i=0;i<500;i++){
    const raw=Array.from({length:1+rand(20)},()=>{
      const start=rand(250);
      return {start,end:start+1+rand(40),words:"DO_NOT_INCLUDE"};
    });
    const lead=rand(20),tail=rand(20),clips=rehearsalCuts(raw,lead,tail);
    for(let j=1;j<clips.length;j++)assert.ok(clips[j-1].end<clips[j].start);
    const covered=Array(320).fill(false);
    for(const c of raw)covered.fill(true,Math.max(0,c.start-lead),c.end+tail);
    const actual=Array(320).fill(false);
    for(const c of clips)actual.fill(true,c.start,c.end);
    assert.deepEqual(actual,covered);assert.doesNotMatch(cutsCsv(clips),/DO_NOT_INCLUDE/);
  }
});
test("CLI cut output and padding validation",()=>{
  const run=(...args)=>spawnSync(process.execPath,[path.join(__dirname,"cueharbor.cjs"),...args,path.join(__dirname,"examples","rehearsal.vtt")],{encoding:"utf8"});
  const clips=run("--role","生","--format","cuts","--lead-ms","300","--tail-ms","200");
  assert.equal(clips.status,0);
  assert.equal(clips.stdout,"in_ms,out_ms\n200,3200\n");
  for(const args of [["--format","x"],["--tail-ms","1"],["--format","cuts","--lead-ms","1.2"]]){
    const result=run(...args);
    assert.notEqual(result.status,0);assert.equal(result.stdout,"");
  }
});

const {planRehearsal,retime,FERRY}=require('./cueharbor.js');
const stage=()=>readCaptions(Buffer.from(FERRY),{format:'vtt'}).cues;
const example=name=>readFileSync(path.join(__dirname,'examples',name),'utf8').replace(/\r\n/g,'\n');
test('Mara keeps three cues, a shared reply and 200 ms of unavoidable overlap',()=>{
  assert.equal(FERRY,example('last-ferry.vtt'));
  const cues=stage();
  const plan=planRehearsal(cues,'Mara',500,700);
  assert.deepEqual(plan.full,[{start:500,end:4900},{start:5200,end:7200}]);
  assert.deepEqual(plan.trimmed,[{start:800,end:2200},{start:2900,end:4200},{start:5200,end:7200}]);
  assert.deepEqual(plan.stats,{
    format:'cueharbor-padding/1', cues:6, selected:3, shared:1,
    fullClips:2, trimmedClips:3, selectedMs:3000, fullMs:6400, trimmedMs:4700,
    paddingOverlapMs:1400, coreOverlapMs:200
  });
  const joined=retime(selectRole(cues,'Mara'),plan.trimmed);
  assert.deepEqual(joined.map(({start,end})=>[start,end]),[[200,1200],[1500,2700],[3200,4000]]);
  assert.match(joined[1].words,/【Theo】Wait/);
  assert.equal(cutsCsv(plan.trimmed),example('rehearsal-cuts.csv'));
  assert.equal(toSrt(joined),example('rehearsal-retimed.srt'));
  assert.deepEqual(plan.stats,JSON.parse(example('padding.json')));
});

test('avoid crossing an excluded interval, even if that leaves some quiet padding behind',()=>{
  const cue=(start,end,name)=>({start,end,roles:name ? [name] : []});
  const core=cue(10,20,'x');
  const check=(...other)=>planRehearsal([core,...other],'x',8,9);
  assert.deepEqual(check().trimmed,[{start:2,end:29}]);
  assert.deepEqual(check(cue(6,8),cue(22,24)).trimmed,[{start:8,end:22}]);
  assert.deepEqual(check(cue(1,10),cue(20,21)).trimmed,[{start:10,end:20}]);
  assert.deepEqual(check(cue(10,20)).trimmed,[{start:2,end:29}]);
  assert.deepEqual(check(cue(2,25)).trimmed,[{start:10,end:20}]);
  assert.equal(check(cue(5,14),cue(8,19),cue(19,20)).stats.coreOverlapMs,10);
  assert.equal(check(cue(5,14),cue(8,19),cue(19,20)).stats.paddingOverlapMs,5);
  assert.deepEqual(check(cue(2,25,'x')).trimmed,[{start:0,end:34}]);
  assert.deepEqual(planRehearsal([core,cue(20,21)],undefined,8,9).trimmed,[{start:2,end:30}]);
});

test('validate bounds and reject uncovered or partial cues',()=>{
  const cues=stage();
  assert.throws(()=>planRehearsal(cues,'X'),/matched/);
  assert.throws(()=>planRehearsal(cues,'Mara',1.5),/whole/);
  assert.throws(()=>planRehearsal(cues,'Mara',0,60001),/whole/);
  assert.throws(()=>planRehearsal([],undefined));
  assert.throws(()=>planRehearsal([{start:0,end:2}]));
  assert.throws(()=>retime(cues,[]));
  assert.throws(()=>retime(cues,[{start:400,end:8000}]));
  assert.throws(()=>retime(cues,[{start:0,end:3100},{start:3100,end:9000}]));
  assert.throws(()=>retime(cues,[{start:0,end:5000},{start:3000,end:9000}]));
  const end=Number.MAX_SAFE_INTEGER;
  const a=[{start:end-100,end,roles:['x']}];
  assert.throws(()=>planRehearsal(a,'x',0,1));
  const plan=planRehearsal(a,'x',500,0);
  const target=retime(a,plan.trimmed);
  assert.equal(target[0].start,500);assert.equal(target[0].end,600);
});

test('2,000 schedules agree with a millisecond-by-millisecond padding walk',()=>{
  let seed=3201567;
  const rnd=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>4)%n;
  const range=(a,b)=>Array.from({length:b-a},(_,i)=>i+a);
  function mask(spans){
    const track=new Uint8Array(120);
    for (const {start,end} of spans) track.fill(1,start,end);
    return track;
  }
  const total=a=>a.reduce((n,x)=>n+x,0);
  for(let trial=0;trial<2000;trial++) {
    const cues=range(0,1+rnd(21)).map(i=>{
      const start=rnd(85);
      const roles=i===0?['s']:[[],['s','t'],['t'],['s']][rnd(4)];
      return {start,end:start+1+rnd(17),roles,words:'PRIVATE_'+i};
    });
    const before=JSON.stringify(cues);
    const lead=rnd(14),tail=rnd(14);
    const plan=planRehearsal(cues,'s',lead,tail);
    const chosen=cues.filter(x=>x.roles.includes('s'));
    const absent=mask(cues.filter(x=>!x.roles.includes('s')));
    const playing=mask(chosen),wanted=playing.slice(),ordinary=playing.slice();
    for(const cue of chosen) {
      ordinary.fill(1,Math.max(0,cue.start-lead),cue.end+tail);
      for(let i=cue.start-1;i>=Math.max(0,cue.start-lead)&&!absent[i];i--) wanted[i]=1;
      for(let i=cue.end;i<cue.end+tail&&!absent[i];i++) wanted[i]=1;
    }
    assert.deepEqual(mask(plan.trimmed),wanted);
    assert.deepEqual(mask(plan.full),ordinary);
    assert.deepEqual(plan.full,rehearsalCuts(chosen,lead,tail));
    assert.equal(plan.stats.trimmedMs,total(wanted));
    assert.equal(plan.stats.paddingOverlapMs,total(absent.map((v,i)=>v*(ordinary[i]-playing[i]))));
    assert.equal(plan.stats.coreOverlapMs,total(absent.map((v,i)=>v*playing[i])));
    assert.doesNotMatch(JSON.stringify(plan),/PRIVATE_|"s"|"t"/);
    const joined=retime(chosen,plan.trimmed);
    chosen.sort((a,b)=>a.start-b.start||a.end-b.end);
    joined.forEach((cue,i)=>{
      const orig=chosen[i];
      assert.equal(cue.words,orig.words);
      assert.equal(cue.start,total(wanted.slice(0,orig.start)));
      assert.equal(cue.end,total(wanted.slice(0,orig.end)));
    });
    assert.equal(JSON.stringify(cues),before);
  }
});

test('CLI exports a matching keep list, retimed SRT and text-free audit',()=>{
  const run=(...args)=>spawnSync(process.execPath,[path.join(__dirname,'cueharbor.cjs'),
    '--lead-ms','500','--tail-ms','700',...args,path.join(__dirname,'examples/last-ferry.vtt')],{encoding:'utf8'});
  for(const [kind,name] of [['cuts','rehearsal-cuts.csv'],['retimed','rehearsal-retimed.srt']]) {
    const r=run('--role','Mara','--format',kind,'--avoid-other-cues');
    assert.equal(r.status,0,r.stderr);
    assert.equal(r.stdout,example(name));
  }
  const audit=run('--role','Mara','--format','audit');
  assert.equal(audit.status,0,audit.stderr);
  assert.equal(audit.stdout,example('padding.json'));
  assert.doesNotMatch(audit.stdout,/Mara|Theo|ferry|ticket|Chorus/);
  for(const args of [['--format','cuts','--avoid-other-cues'],
                       ['--role','Mara','--format','audit','--avoid-other-cues'],
                       ['--role','Mara','--format','srt']]) {
    const r=run(...args);assert.equal(r.status,1);assert.equal(r.stdout,'');
  }
});
