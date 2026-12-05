# 曲笺 CueHarbor

**把旧戏曲字幕变成剪辑工具能读的 UTF-8 SRT。** 导入字幕、按行当筛选，再导出。无需账号、网络或上传；浏览器版不播放或处理音视频。

Convert legacy Chinese subtitle files to portable UTF-8 SubRip. Select a role without losing the other speaker’s reply in a shared cue.

## 用法 / Quick start

1. 下载或克隆仓库，打开本地 `index.html`，先点「试用虚构对白」。
2. 导入 `.srt` 或 `.vtt`。默认读取 UTF-8，也识别带 BOM 的 UTF-16 SRT。知道旧 SRT 的编码时，在菜单选择 GB18030/GBK 或 Big5；本工具不会猜测旧编码。
3. 在「行当」选择 `旦`、`生` 等，或保留全部。预览只显示前 25 条，下载包含所有匹配条目。

CLI (Node.js 20+, no dependencies):

~~~sh
node cueharbor.cjs --role 旦 examples/rehearsal.vtt > rehearsal.utf8.srt
node cueharbor.cjs --encoding gb18030 old.srt > old.utf8.srt
node --test cueharbor.test.cjs
~~~

For legacy decoding the Node runtime must include the relevant ICU encodings. On failure the CLI exits nonzero; when redirecting output, choose a new filename so a failed conversion cannot truncate the input.

## What stays intact

- Cue intervals, overlaps and nonblank text lines. Export sorts by starting time and renumbers entries. A failed browser import leaves the previous successful import available.
- Leading `【旦】` and `【旦·唱】` on separate lines count as the same role. In [WebVTT](https://www.w3.org/TR/webvtt1/), a voice tag at the start of a line becomes a leading bracket label. If any listed role matches, the whole cue survives. Unlabelled cues remain under “all captions.”
- WebVTT must be UTF-8. This is a text/timing converter, not a faithful VTT renderer: cue settings, regions, styles, and comments are not carried over. Non-voice inline markup and entities are preserved as text in the file; how they display depends on the receiving player. Role filtering is line-based, not a general parser for inline speaker switches or stage directions.
- The demo has invented dialogue and no audio/recordings. Limits: 6 MB raw input, 1.5 million JavaScript code units and 5,000 cues per file.

The standard SRT output also works as input to [Cutline Conform](https://github.com/DamienHarry/cutline-conform) for edit-list retiming. CueHarbor is a separate format bridge, not a fork or replacement for [Subtitle Offset Studio](https://github.com/DamienHarry/subtitle-offset-studio).

MIT. See [LICENSE](LICENSE).
