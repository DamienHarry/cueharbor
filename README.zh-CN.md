# 曲笺 CueHarbor

**保留同场对白，避开后面的台词。** 从 SRT 或 WebVTT 按角色挑出排练片段，先核对前后留白里的重叠，再导出剪辑清单和对应的新字幕。旧版戏曲字幕也可以直接转成 UTF-8 SRT。

[试试末班渡船](https://damienharry.github.io/DamienHarry/demos/cueharbor/#padding-zh) · [试试戏曲对白](https://damienharry.github.io/DamienHarry/demos/cueharbor/#duet-zh) · [单文件离线版](https://damienharry.github.io/DamienHarry/demos/cueharbor/index.html#zh) · [English](README.md)

[![Mara 的三条字幕，前后留白带进了 1.4 秒其他字幕，所选时段内还有 0.2 秒重叠。](docs/rehearsal-zh.png)](https://damienharry.github.io/DamienHarry/demos/cueharbor/#padding-zh)

## 能剪掉最后那句催促吗？

[渡船示例](examples/last-ferry.vtt)里有六条字幕。Mara 有三条，每条之前想留 500 毫秒，之后留 700 毫秒。第一段间隙里有 Theo 的回答。Mara 的第二条台词还没结束，另一条催促字幕就开始了。

勾选「留白遇到其他字幕就停止」，对比两种方案。

| 对比项目 | 完整留白 | 缩短留白 |
| --- | ---: | ---: |
| 合并相接区间后的片段数 | 2 | 3 |
| 拼接后总时长 | 6.400 秒 | 4.700 秒 |
| 留白带入的其他字幕 | 1.400 秒 | 0 秒 |
| 所选时段内的其他字幕 | 0.200 秒 | 0.200 秒 |
| 保留的多人同条字幕 | 1 | 1 |

催促从 4.000 秒开始，Mara 的字幕到 4.200 秒结束。想保留她完整的台词，就得保留这 200 毫秒。Theo 的 “Wait.” 与 Mara 共用一条字幕，也会原样保留。

只避开了 1.400 秒的重叠，为什么整段却短了 **1.700 秒**？缩短留白时，遇到最近的其他字幕就会停下，因此也会去掉催促之后 300 毫秒的空档。时间轴只依据字幕时间，无法判断录音里是否有人说话。

[剪辑清单](examples/rehearsal-cuts.csv) · [剪辑后 SRT](examples/rehearsal-retimed.srt) · [两种方案的统计](examples/padding.json)

## 导入自己的字幕

下载或克隆仓库，保留配套的 CSS 和 JavaScript 文件，打开本地 `index.html`。也可把[单文件版](https://damienharry.github.io/DamienHarry/demos/cueharbor/index.html#zh)保存到电脑，打开后点「中文」。全程在本机处理，不上传或保存输入历史。

1. 选择文件后点「读取文件」。WebVTT 必须使用 UTF-8。SRT 支持 UTF-8 和带 BOM 的 UTF-16。明确知道旧 SRT 的编码时，可选 GB18030/GBK 或 Big5。导入失败时保留上一次成功读取的字幕。
2. 选择角色或行当，也可以保留全部字幕。提前和延后分别填 0 至 60,000 的整数毫秒。预览最多 25 条，导出包含全部匹配条目。
3. 只需转码时，点「原时间 UTF-8 SRT」。需要剪辑时，在相同设置下分别下载「剪辑清单 CSV」和「剪辑后 SRT」。新时间假定依次原速拼接片段，中间没有转场或额外停顿。请另用同一张清单剪辑音视频，并核对最后的留白是否超过片尾。

「对比统计 JSON」只含两种方案的计数和时长。CSV 只有 `in_ms,out_ms` 两列。两者仍可能透露排练节奏。两种 SRT 都含对白。

## 命令行复现

在仓库目录中运行。需要 Node.js 20 或以上版本，旧编码须由运行时的 ICU 支持。无需安装第三方依赖。重定向时请使用新文件名，避免意外截断已有文件。

```sh
node cueharbor.cjs --role Mara --lead-ms 500 --tail-ms 700 --format audit examples/last-ferry.vtt
node cueharbor.cjs --role Mara --lead-ms 500 --tail-ms 700 --avoid-other-cues --format cuts examples/last-ferry.vtt > keep.csv
node cueharbor.cjs --role Mara --lead-ms 500 --tail-ms 700 --avoid-other-cues --format retimed examples/last-ferry.vtt > joined.srt
```

可以在同一父目录下克隆 [Cutline Conform](https://github.com/DamienHarry/cutline-conform)，对筛选后仍使用**原始时间**的字幕应用清单。

```sh
node cueharbor.cjs --role Mara examples/last-ferry.vtt > original.srt
python ../cutline-conform/conform.py original.srt keep.csv -o checked.srt
```

`checked.srt` 和 `joined.srt` 中的起始时间应同为 200、1,500 和 3,200 毫秒。整体偏移和两点校速可用 [Subtitle Offset Studio](https://github.com/DamienHarry/subtitle-offset-studio)。

## 同一行的双人对白

```sh
node cueharbor.cjs --role 生 examples/shared-line.vtt
node cueharbor.cjs --role 生 --format cuts --lead-ms 300 --tail-ms 200 examples/rehearsal.vtt
node cueharbor.cjs --encoding gb18030 old.srt > old.utf8.srt
```

[同一行示例](examples/shared-line.vtt)让旦、生的两句对白共用一条字幕。筛选任一行当都保留双方，仍在 0.500–3.000 秒。第二条命令的剪辑区间为 200–3,200 毫秒。命令失败时返回非零退出码。

## 识别规则与限制

- 行首 `【旦】` 和 `【旦·唱】` 算同一行当。[WebVTT](https://www.w3.org/TR/webvtt1/) 行首的声音标签会转成方头括号标记。同一行如果完全由多个分别闭合的同级声音标签组成，就会按说话者拆行。夹杂旁白或未闭合的行不会自动拆开，筛选仍只看行首标记。
- 未选中的字幕包括未标明角色的字幕。同条字幕只要有一个角色匹配，就整条保留。重叠时间按并集计算。完整保留所选台词，只缩短前后留白，相接和重叠片段都会合并。原时间 SRT 按起始时间排序并重新编号。剪辑后 SRT 的同起点字幕按终点先后排列，起止都相同时保留原顺序。
- 转换会去掉 WebVTT 的定位设置、区域、样式和注释。其他行内标记与实体原样保留，最终显示取决于播放器。示例对白均为虚构，不含录音。
- 每个文件最多 6 MB、150 万个 UTF-16 单元、5,000 条字幕。界面最多显示 5,000 个不同角色。

运行 `node --test cueharbor.test.cjs` 可验证编码、计时、命令行和界面逻辑，包含按毫秒逐一核对的 2,000 组生成样例。安装 Python Playwright 和 Chromium 后可运行 `python browser_test.py`。环境变量 `TEST_ENGINE` 可选 `firefox` 或 `webkit`。测试只用虚构文件，并阻止外部请求。

[MIT 许可](LICENSE)
