# StudyLoop

Play a local course, pause for practice, or watch a worked answer before the next lesson starts. Your own mistakes go into a review queue. The current browser interface is in Simplified Chinese.

[Try the playlist](https://cjy-cwj.github.io/studyloop/) · [Watch a worked example](https://cjy-cwj.github.io/studyloop/#math) · [Get the offline HTML](https://github.com/cjy-cwj/studyloop/releases/latest/download/StudyLoop.html) · [Get the Skill](https://github.com/cjy-cwj/studyloop/releases/latest/download/studyloop-skill.zip) · [中文](../README.md)

![Local playlist and follow-up options](course.jpg)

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

Use **学习数据** → **下载备份** to export a JSON backup. Restoring replaces the current records. Backups contain private answers and file names. Keep them out of public bug reports. The player does not send progress or submissions to course platforms.

## CLI and Skill

With Node.js 22 or newer, run the following from the repository root. No package installation is required.

```sh
node bin/studyloop.mjs examples/math.txt -f md
node bin/studyloop.mjs examples/math.txt -a examples/answers.json -f json
node bin/studyloop.mjs examples/math.txt -a examples/answers.json -f review
```

The sample has five positions, with three correct, one wrong and one skipped. The review command outputs just the missed exercise. For an agent that supports `SKILL.md`, extract the `studyloop` folder from the Skill ZIP into its skills directory. For a Codex project, use `.agents/skills/studyloop/`. Run the bundled `scripts/studyloop.mjs` directly in other environments.

To contribute, see [CONTRIBUTING.md](../CONTRIBUTING.md). Licensed under [MIT](../LICENSE).
