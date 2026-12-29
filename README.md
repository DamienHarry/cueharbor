# 曲笺 CueHarbor

**把旧戏曲字幕变成剪辑工具能读的 UTF-8 SRT。** 导入字幕、按行当筛选，再导出。无需账号、网络或上传。浏览器版不播放或处理音视频。

Convert legacy Chinese subtitle files to portable UTF-8 SubRip. Select a role without losing the other speaker’s reply in a shared cue.
[在线试用 · Open the demo](https://damienharry.github.io/DamienHarry/demos/cueharbor/)

## 用法 / Quick start

1. 下载或克隆仓库，打开本地 `index.html`，先点「试用虚构对白」。
2. 导入 `.srt` 或 `.vtt`。默认读取 UTF-8，也识别带 BOM 的 UTF-16 SRT。知道旧 SRT 的编码时，在菜单选择 GB18030/GBK 或 Big5。本工具不会猜测旧编码。
3. 在「行当」选择 `旦`、`生` 等，或保留全部。预览只显示前 25 条，下载包含所有匹配条目。

CLI (Node.js 20+, no dependencies):

~~~sh
node cueharbor.cjs --role 旦 examples/rehearsal.vtt > rehearsal.utf8.srt
node cueharbor.cjs --encoding gb18030 old.srt > old.utf8.srt
node --test cueharbor.test.cjs
~~~

For legacy decoding the Node runtime must include the relevant ICU encodings. On failure the CLI exits nonzero; when redirecting output, choose a new filename so a failed conversion cannot truncate the input.

## 同一行的双人对白 / Two voices on one line

`examples/shared-line.vtt` 把旦、生的两句对白放在同一条、同一行字幕里。
按「生」筛选时，导出仍会保留「旦」的前一句，时间也仍是 0.500–3.000 秒。

~~~sh
node cueharbor.cjs --role 生 examples/shared-line.vtt > shared-line.utf8.srt
~~~

The example uses consecutive, explicitly closed WebVTT voice spans. The SRT
contains one labeled line per voice, with the original cue interval. Selecting
either role keeps both lines. The dialogue is invented.

## 按行当剪出练习片段 / Rehearsal clips

在「导出排练片段」输入提前和延后的毫秒数。筛选行当“生”，提前 300 毫秒，延后 200 毫秒。示例原句在 500–3000 毫秒，生成的剪辑段为 200–3200 毫秒。CSV 只有时间，不含文件名、行当或对白。保留的时间段仍可能透露排练节奏。

~~~sh
node cueharbor.cjs --role 生 examples/rehearsal.vtt > scene.srt
node cueharbor.cjs --role 生 --format cuts --lead-ms 300 --tail-ms 200 examples/rehearsal.vtt > keep.csv
python ../cutline-conform/conform.py scene.srt keep.csv -o scene-edited.srt
~~~

Clone [Cutline Conform](https://github.com/DamienHarry/cutline-conform) beside this repository for the last command. The duet starts 300 ms into the new timeline and ends at 2,800 ms. Both speakers remain. Always use fresh output paths for shell redirection.

Padding is in whole milliseconds from 0 to 60,000 per side. Each interval starts at or after zero. Touching or overlapping intervals merge exactly once, in chronological order. Review the final end time against the recording. The converter has no access to the duration of your media. You must cut the recording separately with the same edit list.

## What stays intact

- Cue intervals, overlaps and dialogue text. Supported same-line voice spans are split into labeled lines. Export sorts by starting time and renumbers entries. A failed browser import leaves the previous successful import available.
- Leading `【旦】` and `【旦·唱】` on separate lines count as the same role. In [WebVTT](https://www.w3.org/TR/webvtt1/), a voice tag at the start of a line becomes a leading bracket label. A line that consists only of two or more explicitly closed sibling voice spans is split into separate labeled lines. If any listed role matches, the whole cue survives. Unlabelled cues remain under “all captions.”
- WebVTT must be UTF-8. This converter drops cue settings, regions, styles and comments. Non-voice inline markup and entities are preserved as text in the file. How they display depends on the receiving player. Other inline speaker switches (for example, adjacent spans mixed with unlabelled narration or a missing close tag) are not split. Filtering still uses the resulting line-leading labels.
- The demo has invented dialogue and no audio/recordings. Each file may contain up to 6 MB of raw data, 1.5 million JavaScript code units and 5,000 cues.

The standard SRT output also works as input to [Cutline Conform](https://github.com/DamienHarry/cutline-conform) for edit-list retiming. For constant shifts and two-point drift correction, use [Subtitle Offset Studio](https://github.com/DamienHarry/subtitle-offset-studio).

MIT. See [LICENSE](LICENSE).
