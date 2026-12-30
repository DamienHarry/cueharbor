'use strict';
const el = id => document.getElementById(id);
const file=el('file'), encoding=el('encoding'), roles=el('role');
const labels=Array.from(document.querySelectorAll('[data-zh]'),node=>[node,node.textContent]);
let zh=/-zh$|^#zh$/.test(location.hash);
const t=(en,cn)=>zh ? cn : en;
const seconds=ms=>(ms/1000).toFixed(3)+t(' s',' 秒');
let current=null, filename='', ticket=0, demo='', notice=null;
const isReading=()=>notice?.type==='loading';

function show(next) {
  notice=next;
  const status=el('status');
  status.classList.toggle('error',notice?.type==='error');
  if (notice) {
    status.textContent=t(notice.en,notice.cn)+(notice.type==='error' && current ?
      t(' Still showing ',' 仍保留 ')+filename+t('.','。') : '');
  } else if (current) {
    const n=CueHarbor.selectRole(current.cues,roles.value||undefined).length;
    status.textContent=filename+' · '+current.encoding.toUpperCase()+' · '+n+' / '+current.cues.length+t(' cues',' 条字幕');
  } else status.textContent=t('Choose a file or try a sample.','选择文件或试用示例。');
}
function translatedError(message) {
  const cue=message.match(/^Cue (\d+): (.*)$/);
  if (cue) return '第 '+cue[1]+' 条字幕。'+translatedError(cue[2]);
  if (message.startsWith('WebVTT requires')) return 'WebVTT 必须使用 UTF-8，请取消旧编码选项。';
  if (message.startsWith('Subtitle bytes could not')) return '无法按所选编码读取。旧版 SRT 可尝试 GB18030 或 Big5。';
  if (message.includes('blank line')) return '请用空行分隔字幕、文件头和注释。';
  if (message.includes('timestamp') || message.includes('Timestamp')) return '请检查时间戳格式和范围。';
  if (message.includes('voice label')) return '请检查 WebVTT 声音标签。';
  if (message.includes('WEBVTT header')) return '未找到 WEBVTT 文件头。';
  if (message.includes('1,500,000')) return '解码后超过 150 万个 UTF-16 单元。';
  if (message.includes('NUL')) return '包含空字符，请检查编码。';
  if (message.includes('5000 roles')) return '行当标签最多 5000 个。';
  if (message.includes('5000 cues')) return '最多可读取 5000 条字幕。';
  if (message.includes('after start')) return '结束时间必须晚于开始时间。';
  if (message.includes('empty')) return '字幕内容为空。';
  if (message.includes('No timed')) return '找不到带时间的字幕。';
  return '请检查文件格式和编码。';
}
function importPanel(open) {
  el('import').hidden=!open;
  const btn=el('toggle-import');
  btn.hidden=!current;
  btn.setAttribute('aria-expanded',String(open));
  btn.textContent=open?t('Hide input','折叠输入'):t('Open file','导入文件');
}
el('toggle-import').addEventListener('click',()=>importPanel(el('import').hidden));
el('jump').addEventListener('click',()=>{el('clip-title').focus();el('clip-title').scrollIntoView({block:'start'});});
function render() {
  importPanel(!current || !el('import').hidden);
  const matching=current ? CueHarbor.selectRole(current.cues,roles.value||undefined) : [];
  el('preview').textContent=matching.length ? CueHarbor.toSrt(matching.slice(0,25)) :
    t('No subtitles loaded.','尚无字幕。');
  el('export').disabled=!matching.length || isReading();
  el('avoid').disabled=!roles.value || !current;
  showCuts();
  show(notice);
}

function plot(plan,limited) {
  const end=Math.max(plan.full.at(-1).end,plan.other.at(-1)?.end||0);
  for (const group of ['core','other','full','trimmed']) {
    const path=plan[group].map(cue=>{
      const a=cue.start/end*1000, b=cue.end/end*1000;
      return 'M'+a+' 0H'+b+'V20H'+a+'Z';
    }).join('');
    el(group).setAttribute('d',path);
  }
  el('mid').textContent=seconds(end/2);
  el('end').textContent=seconds(end);
  el('full-row').classList.toggle('active',!limited);
  el('trimmed-row').classList.toggle('active',limited);
  const s=plan.stats;
  el('chart').setAttribute('aria-label',t(
    'Selected lines span '+seconds(s.selectedMs)+'. Full padding gives '+seconds(s.fullMs)+
    '. Limited padding gives '+seconds(s.trimmedMs)+'.',
    '所选台词共 '+seconds(s.selectedMs)+'，完整留白共 '+seconds(s.fullMs)+'，缩短留白共 '+seconds(s.trimmedMs)+'。'));
}
function hideCuts() {
  el('jump').hidden=true;
  for (const id of ['cuts','retimed','audit']) el(id).disabled=true;
  for (const id of ['choice','analysis','seeCuts','cutsPreview','newPreview']) el(id).hidden=true;
  for (const id of ['cutsPreview','newPreview','choice','extra','inside','together','result','scope','mid','end'])
    el(id).textContent='';
  for (const id of ['core','other','full','trimmed']) el(id).setAttribute('d','');
  el('chart').setAttribute('aria-label',t('No timing data','暂无时间数据'));
}
function showCuts() {
  hideCuts();
  if (!current || isReading()) {
    el('cutsInfo').textContent=isReading() ? t('Reading…','正在读取…') :
      t('Load a subtitle file to plan clips.','导入字幕后即可选择排练片段。');
    return;
  }
  let plan;
  const role=roles.value||undefined, limited=!!role && el('avoid').checked;
  try {
    plan=CueHarbor.planRehearsal(current.cues,role,el('lead').value,el('tail').value);
  } catch {
    el('cutsInfo').textContent=t('Use whole milliseconds from 0 to 60,000 and check the time range.',
      '请输入 0 到 60000 之间的整数毫秒，并检查时间范围。');
    return;
  }

  const s=plan.stats, clips=limited ? plan.trimmed : plan.full;
  const track=CueHarbor.retime(CueHarbor.selectRole(current.cues,role),clips);
  const length=limited ? s.trimmedMs : s.fullMs;
  el('choice').textContent=limited ? t('Limited padding','缩短留白') : t('Full padding','完整留白');
  el('cutsInfo').textContent=clips.length+t(clips.length===1?' clip':' clips',' 段')+' · '+
    seconds(length)+t(' after joining','（合并后）')+' · '+s.selected+t(s.selected===1?' cue':' cues',' 条字幕');
  el('extra').textContent=seconds(limited ? 0 : s.paddingOverlapMs);
  el('inside').textContent=seconds(s.coreOverlapMs);
  el('together').textContent=String(s.shared);
  plot(plan,limited);
  el('result').textContent=!role ?
    t('Choose a speaker to compare padding against other cues.','选择角色后即可对比留白中带入的其他字幕。') :
    !s.paddingOverlapMs ?
    t('The requested padding reaches no other cues.','所设留白没有碰到其他字幕。') :
    limited ?
    t('Avoiding '+seconds(s.paddingOverlapMs)+' of overlap shortens the cut by '+seconds(s.fullMs-s.trimmedMs)+'.',
      '避开 '+seconds(s.paddingOverlapMs)+' 的重叠后，剪辑时长共减少 '+seconds(s.fullMs-s.trimmedMs)+'。') :
    t('Limit padding to avoid '+seconds(s.paddingOverlapMs)+' of overlap. The cut will be '+seconds(s.trimmedMs)+' long.',
      '缩短留白可避开 '+seconds(s.paddingOverlapMs)+' 的重叠。剪辑后共 '+seconds(s.trimmedMs)+'。');
  el('scope').textContent=(s.coreOverlapMs ?
    t('Another cue overlaps a selected line for '+seconds(s.coreOverlapMs)+'. That time stays.',
      '其他字幕与所选台词重叠 '+seconds(s.coreOverlapMs)+'。这段时间会保留。') :
    t('All selected lines stay intact.','完整保留所选时段。'))+' '+
    (s.paddingOverlapMs ?
      t('Limited padding stops at the nearest other cue, even if a quiet gap follows.',
        '缩短留白时，只延伸到最近的其他字幕边界，不会越过它保留后面的空档。') :
      t('Always check the actual recording.','请核对实际录音。'));
  el('cutsPreview').textContent=CueHarbor.cutsCsv(clips.slice(0,25));
  el('newPreview').textContent=CueHarbor.toSrt(track.slice(0,25));
  for (const id of ['choice','analysis','seeCuts','cutsPreview','newPreview']) el(id).hidden=false;
  el('jump').hidden=false;
  for (const id of ['cuts','retimed','audit']) el(id).disabled=false;
  return {clips,track,stats:s};
}

function translate() {
  document.documentElement.lang=zh?'zh-CN':'en';
  document.title=t('CueHarbor · Rehearsal clips from subtitles','曲笺 CueHarbor · 按角色剪出排练片段');
  for (const [node,en] of labels) node.textContent=t(en,node.dataset.zh);
  el('lang').textContent=t('中文','English');
  el('lang').lang=t('zh-CN','en');
  roles.options[0].textContent=t('All subtitles','全部字幕');
  for (const [id,en,cn] of [['preview','Original timing','原时间字幕'],['cutsPreview','Keep list','剪辑清单'],
      ['newPreview','Retimed subtitles','剪辑后字幕']]) el(id).setAttribute('aria-label',t(en,cn));
  render();
}
function saveText(text,type,name) {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const link=document.createElement('a');
  link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),8000);
}
for (const id of ['lead','tail']) el(id).addEventListener('input',showCuts);
el('avoid').addEventListener('change',showCuts);
el('lang').addEventListener('click',()=>{zh=!zh;translate();});
roles.addEventListener('change',render);
const base=()=>filename.replace(/\.[^.]*$/, '')||'cueharbor';
for (const id of ['cuts','retimed','audit']) el(id).addEventListener('click',()=>{
  const result=showCuts();
  if (!result) return;
  if (id==='cuts') saveText(CueHarbor.cutsCsv(result.clips),'text/csv;charset=utf-8','cueharbor-keep.csv');
  if (id==='retimed') saveText(CueHarbor.toSrt(result.track),'application/x-subrip;charset=utf-8',base()+'.retimed.srt');
  if (id==='audit') saveText(JSON.stringify(result.stats)+'\n','application/json','cueharbor-padding.json');
});
el('export').addEventListener('click',()=>{
  if (!current || isReading()) return;
  const srt=CueHarbor.toSrt(CueHarbor.selectRole(current.cues,roles.value||undefined));
  saveText(srt,'application/x-subrip;charset=utf-8',base()+'.utf8.srt');
});
function preset(name) {
  for (const id of ['ferry','sample']) el(id).setAttribute('aria-pressed',String(name===id));
  demo=name;
}
function defaults() {
  el('lead').value=el('tail').value='0';
  el('avoid').checked=false;el('seeCuts').open=false;
}
el('clear').addEventListener('click',()=>{
  ticket++;current=null;filename='';file.value='';encoding.value='';
  defaults();preset('');
  const frag=document.createDocumentFragment();
  frag.append(new Option(t('All subtitles','全部字幕'),''));
  roles.replaceChildren(frag);
  roles.disabled=true;
  notice={type:'cleared',en:'Cleared.',cn:'已清空。'};
  render();
});
function loadCaptions(bytes,name,options,example='') {
  const next=CueHarbor.readCaptions(bytes,options);
  const allRoles=[...new Set(next.cues.flatMap(c=>c.roles))];
  if (allRoles.length>5000) throw Error('Expected no more than 5000 roles.');
  const collator=new Intl.Collator('zh');
  const optionsFragment=document.createDocumentFragment();
  optionsFragment.append(new Option(t('All subtitles','全部字幕'),''));
  for (const role of allRoles.sort(collator.compare)) optionsFragment.append(new Option(role,role));
  roles.replaceChildren(optionsFragment);
  roles.disabled=false;
  if (example || demo) defaults();
  if (example==='ferry') {
    roles.value='Mara';
    el('lead').value='500';el('tail').value='700';
  }
  preset(example);current=next;filename=name;notice=null;
  if (example) importPanel(example!=='ferry' || !window.matchMedia('(max-width:805px)').matches);
  render();
}
function sample(isFerry) {
  ++ticket;file.value='';encoding.value='';
  loadCaptions(new TextEncoder().encode(isFerry?CueHarbor.FERRY:CueHarbor.SAMPLE),
    isFerry?'last-ferry.vtt':'rehearsal.vtt',{format:'vtt'},isFerry?'ferry':'sample');
}
el('sample').addEventListener('click',()=>sample(false));
el('ferry').addEventListener('click',()=>sample(true));
function cancelPending() {
  ticket++;
  if (isReading()) {notice=null;render();}
}
file.addEventListener('change',cancelPending);
encoding.addEventListener('change',cancelPending);
el('import').addEventListener('submit',async event=>{
  event.preventDefault();
  const key=++ticket, selected=file.files[0];
  if (!selected || selected.size>CueHarbor.MAX_BYTES) {
    notice=selected ? {type:'error',en:'The file exceeds 6 MB.',cn:'文件超过 6 MB。'} :
      {type:'error',en:'Choose a file first.',cn:'请先选择字幕文件。'};
    render();return;
  }
  const options={format:/\.vtt$/i.test(selected.name)?'vtt':'srt',legacy:encoding.value||undefined};
  notice={type:'loading',en:'Reading subtitles…',cn:'正在读取字幕…'};
  render();
  try {
    const bytes=new Uint8Array(await selected.arrayBuffer());
    if (key===ticket) loadCaptions(bytes,selected.name,options);
  } catch (error) {
    if (key!==ticket) return;
    notice={type:'error',en:'Could not load subtitles. '+error.message,cn:'读取失败。'+translatedError(error.message)};
    render();
  }
});
translate();
if (/^#(?:padding|ferry)(?:-(?:en|zh))?$/.test(location.hash)) sample(true);
else if (/^#duet(?:-(?:en|zh))?$/.test(location.hash)) sample(false);
