# CueHarbor · 曲笺

**Keep the reply. Skip the next line.** Turn a role’s subtitles into a rehearsal cut list and a matching SRT. See how much of the surrounding dialogue you can avoid by shortening the padding.

[Try the last ferry](https://damienharry.github.io/DamienHarry/demos/cueharbor/#padding-en) · [Opera duet](https://damienharry.github.io/DamienHarry/demos/cueharbor/#duet-en) · [Offline HTML](https://damienharry.github.io/DamienHarry/demos/cueharbor/index.html) · [简体中文](README.zh-CN.md)

[![Mara’s three cues. The padding includes 1.4 seconds of other cues, while 0.2 seconds overlap the selected lines themselves.](docs/rehearsal.png)](https://damienharry.github.io/DamienHarry/demos/cueharbor/#padding-en)

## Can you cut out the last call?

Mara has three cues in a [six-cue ferry scene](examples/last-ferry.vtt). She wants half a second to prepare and 700 ms after each line. Theo replies in the first gap. The chorus calls the last ferry while Mara is still speaking.

Select **Stop padding at other cues**. The timeline compares both choices.

| What changes | Full padding | Limited padding |
| --- | ---: | ---: |
| Clips after merging touching intervals | 2 | 3 |
| Duration after joining | 6.400 s | 4.700 s |
| Other cues inside the padding | 1.400 s | 0 s |
| Other cues during Mara’s lines | 0.200 s | 0.200 s |
| Shared cues retained | 1 | 1 |

The last call starts at 4.000 s. Mara’s cue ends at 4.200 s. A time cut that keeps her whole line also keeps those 200 ms. Theo’s “Wait.” shares a cue with Mara, so his reply stays as well.

Why does the cut get **1.700 s shorter**? Each side stops at the nearest excluded cue. It also drops 300 ms of quiet time beyond the last call. The chart uses subtitle timestamps. It cannot detect speech or silence in the recording.

[Keep list](examples/rehearsal-cuts.csv) · [Retimed SRT](examples/rehearsal-retimed.srt) · [Counts and durations](examples/padding.json)

## Use your own subtitles

Open `index.html` in a checkout with its CSS and JavaScript files beside it. Or save the [single-file version](https://damienharry.github.io/DamienHarry/demos/cueharbor/index.html) and open it locally. The app makes no uploads, keeps no input history and needs no player.

1. Choose a file and select **Load subtitles**. WebVTT requires UTF-8. SRT supports UTF-8 and UTF-16 with a byte order mark. For older SRT files, select GB18030/GBK or Big5 if you know the encoding. An unsuccessful import leaves the last valid input in place.
2. Pick a speaker, or keep all subtitles. Enter 0–60,000 whole milliseconds before and after each cue. Previews show up to 25 entries. Exports include every match.
3. For a conversion with the original times, choose **Original UTF-8 SRT**. For an edit, download **Keep list CSV** and **Retimed SRT** with the same settings. The SRT assumes you join those intervals in order, at the original speed, without transitions or extra gaps. Cut the recording separately. Check that the final padded time fits your media.

**Compare both (JSON)** contains counts and durations for both plans. The CSV has only `in_ms,out_ms`. Timing can still reveal rehearsal patterns. Both SRT files contain dialogue.

## Reproduce the example

Node.js 20+ with the relevant ICU encodings. No packages required. Run commands in the repository and use fresh filenames for redirection.

```sh
node cueharbor.cjs --role Mara --lead-ms 500 --tail-ms 700 --format audit examples/last-ferry.vtt
node cueharbor.cjs --role Mara --lead-ms 500 --tail-ms 700 --avoid-other-cues --format cuts examples/last-ferry.vtt > keep.csv
node cueharbor.cjs --role Mara --lead-ms 500 --tail-ms 700 --avoid-other-cues --format retimed examples/last-ferry.vtt > joined.srt
```

To verify the result independently, clone [Cutline Conform](https://github.com/DamienHarry/cutline-conform) next to CueHarbor. Apply the CSV to the **original** timing of the filtered track.

```sh
node cueharbor.cjs --role Mara examples/last-ferry.vtt > original.srt
python ../cutline-conform/conform.py original.srt keep.csv -o checked.srt
```

The three starts in both `checked.srt` and `joined.srt` should be 200, 1,500 and 3,200 ms. For a constant shift or two-point drift correction, try [Subtitle Offset Studio](https://github.com/DamienHarry/subtitle-offset-studio).

## Chinese opera and two voices on one line

```sh
node cueharbor.cjs --role 生 examples/shared-line.vtt
node cueharbor.cjs --role 生 --format cuts --lead-ms 300 --tail-ms 200 examples/rehearsal.vtt
node cueharbor.cjs --encoding gb18030 old.srt > old.utf8.srt
```

The [duet](examples/shared-line.vtt) puts 旦 and 生 on one line. Selecting either keeps both voices at 0.500–3.000 s. The second command keeps 200–3,200 ms. Command failures return a nonzero exit code.

## Interpretation and limits

- A leading `【旦】` and `【旦·唱】` count as the same role. A [WebVTT](https://www.w3.org/TR/webvtt1/) voice at the start of a line becomes a bracket label. A line made entirely of explicitly closed sibling voice spans becomes one labeled line per voice. Mixed narration and unclosed spans are left together. Only leading labels set the roles.
- An excluded cue is any cue without the selected role, including an unlabeled cue. A shared cue stays intact. Overlapping excluded intervals count once. Selected intervals are never shortened. Clips that touch or overlap merge. The original SRT is ordered by start time with new cue numbers. Retimed output breaks start-time ties by end time, then original order.
- WebVTT settings, styles, regions and comments are dropped. Non-voice markup and entities remain literal in the output file. Players may render them differently. This tool processes text only. All sample dialogue is fictional.
- Each file is limited to 6 MB, 1.5 million UTF-16 code units and 5,000 cues. The app displays up to 5,000 distinct roles.

## Tests

Run `node --test cueharbor.test.cjs` for encoding, timing, CLI and browser wiring tests, including 2,000 generated schedules checked one millisecond at a time. With Python Playwright and its Chromium engine installed, run `python browser_test.py`. Set `TEST_ENGINE` to `firefox` or `webkit` for another engine. The browser test uses synthetic files and blocks external requests.

[MIT license](LICENSE)
