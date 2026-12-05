'use strict';
const el = id => document.getElementById(id);
const file = el('file'), encoding = el('encoding'), roles = el('role'), download = el('export');
let current = null, filename = '', ticket = 0;
const show = message => { el('status').textContent = message; };
function render() {
  const matching = CueHarbor.selectRole(current.cues, roles.value || undefined);
  el('preview').textContent = matching.length ? CueHarbor.toSrt(matching.slice(0, 25)) : '没有匹配的字幕。';
  download.disabled = !matching.length;
  show(filename + ' · ' + current.encoding.toUpperCase() + ' · ' + matching.length + ' / ' + current.cues.length + ' 条');
}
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
  const url = URL.createObjectURL(new Blob([srt], {type:'application/x-subrip;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = (filename.replace(/\.[^.]*$/, '') || 'cueharbor') + '.utf8.srt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
