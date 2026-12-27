# StudyLoop

Play a local course, pause for practice, or watch a worked answer before the next lesson starts. Your own mistakes go into a review queue. The current browser interface is in Simplified Chinese.

[Try the playlist](https://cjy-cwj.github.io/studyloop/) · [Watch a worked example](https://cjy-cwj.github.io/studyloop/#math) · [Get the offline HTML](https://github.com/cjy-cwj/studyloop/releases/latest/download/StudyLoop.html) · [Get the Skill](https://github.com/cjy-cwj/studyloop/releases/latest/download/studyloop-skill.zip) · [中文](../README.md)

![Local playlist and follow-up options](course.jpg)

## Replay one line

Open [the transcript panel](https://cjy-cwj.github.io/studyloop/#listen). The sample lessons are silent cards. Load your own recording and choose one UTF-8 `.srt` or `.vtt` file in **逐句复听** to hear the original audio. Use **选字幕** or drop the caption file separately. A search matches every word in one cue, ignoring case and width. Selecting text seeks and pauses. **复听** plays the cue 1, 2, 3 or 5 times, then pauses at the previous position. This also works at the end of the lesson without advancing the queue. Moving the slider exits replay.

**导出摘录** exports all matching cues and their timestamps to a local Markdown file. Caption files are kept in memory only until reload or removal. Each file is limited to 1 MiB and 5,000 cues, with up to 5 MiB per page. The app does not transcribe audio. To search a file from the command line, try `node bin/studyloop.mjs --captions examples/intro.vtt --find "Setup.md" --format json`. Each match includes `startMs`, `endMs` and `text`.

You can also select recordings and matching subtitles together. A batch pairs unambiguous file stems, ignoring case. Duplicate matches, missing stems and already attached captions are skipped with an explanation. Select a single subtitle to replace the current lesson's captions.

## Turn a transcript into a quiz

Select **用字幕出题**. Enter two to eight exact words, one per line, from different sentences. Each word becomes the missing part of one original sentence. The choices are the supplied words. The answer includes the original line and the time range. Choose **开始自测** to practice or **下载题库** to save a reusable JSON bank. The bank contains answers and source lines. Answering the questions records the relevant lines in your local practice history.

```sh
node bin/studyloop.mjs --captions examples/intro.vtt --term "磁盘" --term "大小写" --term "Setup.md" --format json
```

## First practice session

Use **课程** for the playlist, **练习** for question banks and **错题本** for review. Select **自动讲解答案** to show answers after each lesson, **先做随堂题** to try them yourself, or **连播下一讲** to play continuously.

Under **练习**, pick **导入题库**. Paste a UTF-8 CSV, TSV, JSON array or one arithmetic expression per line. This small bank links one question to `Lesson 1.mp4` and reserves the other for the last lesson.

```json
[
  {"question":"How many seconds are in a minute?", "options":["30","60","90"], "answer":"B", "lesson":"Lesson 1"},
  {"question":"12 * (8 - 3)", "options":["48","60","72"]}
]
```

Use **自己练** for practice, **自动演示** to see solutions, and **批量批改** to grade a full answer sheet. Paste `["B","C"]` to try one correct and one incorrect choice. Results stay in preview until you choose **计入我的练习**. Two consecutive correct attempts move a missed question to **已掌握**. Skips and demonstrations do not count.

Expressions accept decimals, signs, parentheses, percentages, and the four arithmetic operations. Computation uses exact rational arithmetic. Other questions require a supplied answer key. Choice letters are case-insensitive, and the order of a multi-select answer does not matter. Each file is limited to 1 MiB and each bank to 600 questions.

## Offline and local data

Open `StudyLoop.html` in a current browser. The page needs no account, remote model, library or build tool. It keeps progress, question banks, file metadata and answer history in local browser storage. Reselect the original media to resume after reopening the page. Media format support and autoplay depend on the browser.

Use **学习数据** → **下载备份** to export a JSON backup. Backups contain private answers and file names. Keep them out of public bug reports. The player does not send progress or submissions to course platforms.

Try [a two-backup preview](https://cjy-cwj.github.io/studyloop/#recover) with fictional data. Pick only **练习记录** and click **试算补入**. The example grows from one practiced question to three and retains the first lesson's eight-second bookmark. Nothing is saved by the example.

To import your own backup, choose a StudyLoop JSON file under **学习数据**. Review the local, incoming and added counts. **确认补入** adds missing items only. It keeps your playback settings and existing bookmarks. A matching question keeps its local history without adding attempts. A bank with a matching name or ID is skipped. **改用整份备份替换…** opens a separate full replacement confirmation, covering all categories, even unchecked ones. Save a copy first. Reselect media files and captions as needed.

For a portable exercise set, choose **错题本** → **导出本组题目**. When size, question count or duplicate prompts require multiple files, download one JSON or a ZIP of all the parts. Extract the ZIP first. Each JSON contains an answer key and can be imported separately.

## CLI and Skill

With Node.js 22 or newer, run the following from the repository root. No package installation is required.

```sh
node bin/studyloop.mjs examples/math.txt -f md
node bin/studyloop.mjs examples/math.txt -a examples/answers.json -f json
node bin/studyloop.mjs examples/math.txt -a examples/answers.json -f review
```

The sample has five positions, with three correct, one wrong and one skipped. The review command outputs just the missed exercise. For an agent that supports `SKILL.md`, extract the `studyloop` folder from the Skill ZIP into its skills directory. For a Codex project, use `.agents/skills/studyloop/`. Run the bundled `scripts/studyloop.mjs` directly in other environments.

For a large review export, pass `--part list` to `--format review`, then request each part separately with `--part 1` and so on. The part list gives one-based positions within the missed questions.

Run `node bin/studyloop.mjs --compare-backups current.json old.json --format json` to compare two local backups without printing prompts, answers or filenames. The first argument is the baseline. Reversing the arguments can change the count of additions. The command never writes to either file.

To contribute, see [CONTRIBUTING.md](../CONTRIBUTING.md). Licensed under [MIT](../LICENSE).
