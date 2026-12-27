# StudyLoop 学练助手

导入课程录音和同名字幕，按关键词找到没听清的一句。把想记住的词填进去，StudyLoop 会用原句出题，答错的题留到下次重练。

[试试字幕自测](https://cjy-cwj.github.io/studyloop/#listen) · [试算两份备份](https://cjy-cwj.github.io/studyloop/#recover) · [打开课程](https://cjy-cwj.github.io/studyloop/) · [口算演示](https://cjy-cwj.github.io/studyloop/#math) · [离线网页](https://github.com/cjy-cwj/studyloop/releases/latest/download/StudyLoop.html) · [下载 Skill](https://github.com/cjy-cwj/studyloop/releases/latest/download/studyloop-skill.zip) · [English](docs/en.md)

[![三节文件管理示例课，右侧可以设置每讲结束后做什么](docs/course.jpg)](https://cjy-cwj.github.io/studyloop/)

## 先试一次

想先做三道题，打开[字幕自测](https://cjy-cwj.github.io/studyloop/#listen)，在示例课程第一讲点「用字幕出题」再点「开始自测」。示例课只有画面，复听原声时请换成自己的音视频和字幕。

想试试连播、讲解和批改，可以按下面三步操作。

1. 打开示例课，在「每讲结束后」选「自动讲解答案」，点播放。第一讲用 24 秒解释为什么 `Guide.md` 和 `guide.md` 可能撞名。
2. 看完两道随堂题的解析，播放器会进入第二讲。想自己作答就改选「先做随堂题」。
3. 在「练习」选「口算热身」的「批量批改」，粘贴下面的作答。第四题故意留空。

```json
["B", "0.31", "27", null, "1/3", "14"]
```

结果为答对 4 题、答错 1 题、跳过 1 题。点「导出错题」能拿到只含 `0.1 + 0.2` 的题库。点「计入我的练习」才会保存这次作答。错题连续答对两次会移入「已掌握」，首次作答结果仍会保留。

## 用自己的材料

| 你手里的材料 | 怎么用 |
| --- | --- |
| 课程视频、录音 | 在课程页多选或拖入。每次添加的文件按名称自然排序，可调 0.75 到 2 倍速。 |
| SRT 或 WebVTT 字幕 | 与同名音视频一起选择可自动配对。也可以选中一讲，展开「逐句复听」，单独选择或拖入一份字幕。 |
| 表格题库 | 复制表格到「导入题库」，或选择 UTF-8 的 CSV、TSV、JSON 文件。可先试[五题模板](examples/课后练习.csv)。 |
| 只有算式 | 粘贴[每行一道的文本](examples/math.txt)，支持小数、分数、括号、百分号和四则运算。 |
| 做完的一张答题纸 | 在题库旁点「批量批改」，每行一个答案或粘贴等长的 JSON 数组。可下载 Markdown 报告和错题 JSON。 |

要让练习跟着课程走，在题库的「课程」列填写文件名，如 `第一讲.mp4` 或 `第一讲`。到「本地课程」选择关联题库。没填课程的题在最后一讲出现。多个目录中同名的课会匹配同一个标签，需要不同练习时请先区分文件名。

算式可以留空答案，程序按分数精确计算。遇到算术选择题，只有一个选项匹配时才会选它。普通文字题按自带参考答案批改。自动演示、看解法和跳过均不计分。详见[题库格式、匹配和容量限制](docs/banks.md)。

[![12 × (8 − 3) 的逐步解法，右侧显示演示计数](docs/walkthrough.jpg)](https://cjy-cwj.github.io/studyloop/#math)

## 再听刚才那句话

[打开逐句复听](https://cjy-cwj.github.io/studyloop/#listen)。切换到示例课程第一讲，搜 `磁盘 大小写`。两个词都出现在第 8 秒那句，另两句会暂时隐藏。内置示例只有画面，使用自己的音视频时可听原声。

- **点时间或文字**跳到句首并暂停，点播放即可从这里接着学。
- **点复听**可选 1、2、3 或 5 遍。听完或点「退出复听」都会回到原位置并暂停。即使最后一句覆盖片尾，也不会触发下一讲或随堂题。拖动进度条会退出复听并移动断点。
- **导出摘录**把所有匹配的字幕和时间点保存到 `studyloop-excerpt.md`，包括其他页的匹配项。可用 Markdown 编辑器打开。个人字幕和摘录请留在本机。

本地课程可手动配一份 UTF-8 的 `.srt` 或 `.vtt`，例如[示例字幕](examples/intro.vtt)。每份最多 1 MiB、5000 句，每句最多 2000 个 UTF-16 码元。当前页的字幕合计最多 5 MiB。整份字幕只在本页暂存，刷新后需重新选择。自测作答涉及的原句会随练习记录进入本地备份。请自行核对音视频和字幕的版本。小于 0.2 秒的片段可定位，复听需要更长的片段。详见[字幕用法和限制](docs/captions.md)。

## 让字幕变成自测题

在第一讲的「逐句复听」里点「用字幕出题」。三个预填词是 `磁盘`、`大小写` 和 `Setup.md`。点「开始自测」，第一题会问“Guide.md 和 guide.md，只有第一个字母的____不同。”答完能看到原句和时间。

换成自己的课程时，从不同句子中挑 2 至 8 个词，每行写一个，字母大小写要和原句一致。出题会查找整讲字幕。每个词用一道题，每道题用一句原话，选项来自你填的词。有的词找不到、出现位置太少或缺少上下文时，程序会告诉你该换哪个词。

点「下载题库」可得到含答案和解析的 JSON，供 StudyLoop 重练或用 [DeskRelay Kit](https://cjy-cwj.github.io/deskrelay-skills/kit/) 生成空白试卷。自测作答会把相关题目和原句保存在本机，备份时请注意隐私。

## 换了设备，怎么接着练？

在旧设备打开「学习数据」并下载备份。在新设备打开同一个入口，选择备份 JSON。预览会列出本机有多少条、备份有多少条，以及勾选后能新增多少条。

- **只想取回错题**，只勾选「练习记录」，点「确认补入」。每条记录带着原题，题库没有一起带过来也能重练。已经做过的同一道题保留本机记录，次数不会累加。
- **两边都在学**，可一起补回缺少的断点和题库。已有断点保留本机位置，同名或同编号的题库不会覆盖本机版本。要完整迁移到空白设备，包括当前选课和播放设置，可单独选择「改用整份备份替换…」。
- **担心试错**，先[用两份示例试算](https://cjy-cwj.github.io/studyloop/#recover)。只选练习记录，已练题目从 1 道变为 3 道，第一讲仍从第 8 秒继续。示例不会写入你的学习记录。

在「错题本」点「导出本组题目」可以带走能重练的 JSON。如果同一题有不同答案、题数较多或导出后文件太大，会出现分卷选项。可以下载一份，也可以下载完整 ZIP，解压后逐份导入。题库含答案，备份还含个人记录。[查看分卷、容量与冲突规则](docs/banks.md#容量与数据迁移)。

## 离线使用和隐私

下载 `StudyLoop.html`，用新版浏览器直接打开。使用网页无需安装 Node.js、注册账号或填写 API 密钥。应用不会上传课程或题库，也不会向第三方课程平台发送进度、考勤或作答。

- 音视频内容留在原处。重新打开页面后，选回原文件即可恢复断点。更改文件名、修改时间或文件内容可能需要作为新文件导入。支持的编码和连续播放能力取决于浏览器。
- 记录存在当前浏览器的本地存储。在线版、离线版以及不同浏览器可能各自保存数据。移动 HTML、清理网站数据或升级前，先在「学习数据」下载备份。只有「确认替换全部」会用备份覆盖当前记录。
- 备份包含文件名、题库和个人作答记录。请勿将备份、个人课程或原始答题纸上传到公开 Issue。涉及敏感材料时，优先使用下载的离线网页。

## 在终端或编程助手中使用

命令行和 Skill 需要 Node.js 22 或更新版本，无需安装依赖。在仓库目录运行以下命令。

```sh
node bin/studyloop.mjs examples/math.txt --format md
node bin/studyloop.mjs examples/math.txt --answers examples/answers.json --format json
node bin/studyloop.mjs examples/math.txt --answers examples/answers.json --format review
node bin/studyloop.mjs --captions examples/intro.vtt --find "磁盘 大小写" --format md
node bin/studyloop.mjs --captions examples/intro.vtt --term "磁盘" --term "大小写" --term "Setup.md" --format json
```

下载 [studyloop-skill.zip](https://github.com/cjy-cwj/studyloop/releases/latest/download/studyloop-skill.zip)，解压后保留 `studyloop/SKILL.md` 和旁边的目录。可以放到 Codex 项目的 `.agents/skills/studyloop/`，或按支持 `SKILL.md` 的工具所用目录安装。其他环境可直接运行包里的 `scripts/studyloop.mjs`。不要把整个 ZIP 当作浏览器扩展加载。

可以试试这个请求。

> 用 $studyloop 批改这份自测和我的答案。逐步解释算错的题，把错题整理成能导回网页的 JSON。跳过的题单独列出。

换设备前，可以在本地只读比较旧备份和本机当前导出的备份。先写作为保留基准的那一份。命令只输出数量、冲突数和容量提示，不输出原题、文件名或个人作答。

```sh
node bin/studyloop.mjs --compare-backups current.json old.json --format json
```

## 参与开发

```sh
node scripts/build.mjs
node scripts/build.mjs --check
node --test
node scripts/preview.mjs
```

预览服务只监听 `127.0.0.1:49774`。打开 [媒体测试页](http://127.0.0.1:49774/checks/media.html)，点「运行媒体测试」，可用浏览器生成的静音 WAV 复现暂停、断点、切换及坏文件场景。终端输入 `stop` 退出。

[贡献指南](CONTRIBUTING.md) · [反馈问题](https://github.com/cjy-cwj/studyloop/issues/new/choose) · [MIT 许可](LICENSE)
