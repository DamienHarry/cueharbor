'use strict';
const el = id => document.getElementById(id);
const file = el('file'), encoding = el('encoding'), roles = el('role'), download = el('export');
let current = null, filename = '', ticket = 0;
const show = message => { el('status').textContent = message; };
function render() {
  const matching = CueHarbor.selectRole(current.cues, roles.value || undefined);
  el('preview').textContent = matching.length ? CueHarbor.toSrt(matching.slice(0, 25)) : '没有匹配的字幕。';
  download.disabled = !matching.length;
  showCuts();
  show(filename + ' · ' + current.encoding.toUpperCase() + ' · ' + matching.length + ' / ' + current.cues.length + ' 条');
}
function showCuts(){
  el('cuts').disabled=true;
  el('cutsPreview').hidden=true;el('cutsPreview').textContent='';
  if(!current){el('cutsInfo').textContent='导入后即可预览片段。';return;}
  try{
    const selected=CueHarbor.selectRole(current.cues, roles.value||undefined);
    const clips=CueHarbor.rehearsalCuts(selected,el('lead').value,el('tail').value);
    const length=clips.reduce((total,cue)=>total+cue.end-cue.start,0);
    el('cutsInfo').textContent=clips.length+' 段 · 共 '+(length/1000).toFixed(3)+' 秒'+
      (clips.length>25?' · 仅预览前 25 段':'');
    el('cutsPreview').textContent=CueHarbor.cutsCsv(clips.slice(0,25));
    el('cutsPreview').hidden=false;el('cuts').disabled=false;
    return clips;
  }catch{el('cutsInfo').textContent='请输入 0 到 60000 之间的整数毫秒，并检查时间范围。';}
}
function saveText(text,type,name){
  const url=URL.createObjectURL(new Blob([text],{type}));
  const link=document.createElement('a');
  link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
for(const id of ['lead','tail'])el(id).addEventListener('input',showCuts);
el('cuts').addEventListener('click',()=>{
  const clips=showCuts();
  if(clips)saveText(CueHarbor.cutsCsv(clips),'text/csv;charset=utf-8','cueharbor-keep.csv');
});
el('clear').addEventListener('click',()=>{
  ticket++;current=null;filename='';file.value='';encoding.value='';
  el('lead').value=el('tail').value='0';
  const initial=document.createDocumentFragment();
  initial.append(new Option('全部字幕',''));roles.replaceChildren(initial);
  roles.disabled=download.disabled=true;
  el('preview').textContent='尚无字幕。';show('已清空。');showCuts();
});
function loadCaptions(bytes, name, options) {
  const next = CueHarbor.readCaptions(bytes, options);
  const allRoles = [...new Set(next.cues.flatMap(c => c.roles))];
  if (allRoles.length > 5000) throw Error('行当标签过多，最多可显示 5000 个。');
  const compare = new Intl.Collator('zh');
  const optionsFragment = document.createDocumentFragment();
  optionsFragment.append(new Option('全部字幕', ''));
  for (const role of allRoles.sort(compare.compare)) optionsFragment.append(new Option(role, role));
  roles.replaceChildren(optionsFragment);
  roles.disabled = false;
  current = next;
  filename = name;
  render();
}
el('sample').addEventListener('click', () => {
  ++ticket;
  loadCaptions(new TextEncoder().encode(CueHarbor.SAMPLE), '虚构唱词.vtt', {format:'vtt'});
});
el('import').addEventListener('submit', async event => {
  event.preventDefault();
  const key = ++ticket;
  const selected = file.files[0];
  if (!selected) return show('请先选择字幕文件。');
  if (selected.size > CueHarbor.MAX_BYTES) return show('文件超过 6 MB；未替换已加载的字幕。');
  const options = {format: /\.vtt$/i.test(selected.name) ? 'vtt' : 'srt', legacy: encoding.value || undefined};
  show('正在读取 ' + selected.name + '…');
  try {
    const bytes = new Uint8Array(await selected.arrayBuffer());
    if (key === ticket) loadCaptions(bytes, selected.name, options);
  } catch (error) {
    if (key === ticket) show('读取失败：' + error.message + (current ? '；仍保留 ' + filename + '。' : ''));
  }
});
roles.addEventListener('change', render);
download.addEventListener('click', () => {
  const srt = CueHarbor.toSrt(CueHarbor.selectRole(current.cues, roles.value || undefined));
  saveText(srt,'application/x-subrip;charset=utf-8',(filename.replace(/\.[^.]*$/, '')||'cueharbor')+'.utf8.srt');
});
