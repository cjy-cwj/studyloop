# StudyLoop 学练助手

把本地课程和练习放在一起。播完一讲就做两道题，或让 StudyLoop 展示解法、继续下一讲。亲自答错的题会自动进错题本。

[打开示例课](https://cjy-cwj.github.io/studyloop/) · [直接看口算演示](https://cjy-cwj.github.io/studyloop/#math) · [下载离线网页](https://github.com/cjy-cwj/studyloop/releases/latest/download/StudyLoop.html) · [下载 Skill](https://github.com/cjy-cwj/studyloop/releases/latest/download/studyloop-skill.zip) · [English](docs/en.md)

[![三节文件管理示例课，右侧可以设置每讲结束后做什么](docs/course.jpg)](https://cjy-cwj.github.io/studyloop/)

## 先试一次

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
| 表格题库 | 复制表格到「导入题库」，或选择 UTF-8 的 CSV、TSV、JSON 文件。可先试[五题模板](examples/课后练习.csv)。 |
| 只有算式 | 粘贴[每行一道的文本](examples/math.txt)，支持小数、分数、括号、百分号和四则运算。 |
| 做完的一张答题纸 | 在题库旁点「批量批改」，每行一个答案或粘贴等长的 JSON 数组。可下载 Markdown 报告和错题 JSON。 |

要让练习跟着课程走，在题库的「课程」列填写文件名，如 `第一讲.mp4` 或 `第一讲`。到「本地课程」选择关联题库。没填课程的题在最后一讲出现。多个目录中同名的课会匹配同一个标签，需要不同练习时请先区分文件名。

算式可以留空答案，程序按分数精确计算。遇到算术选择题，只有一个选项匹配时才会选它。普通文字题按自带参考答案批改。自动演示、看解法和跳过均不计分。详见[题库格式、匹配和容量限制](docs/banks.md)。

[![12 × (8 − 3) 的逐步解法，右侧显示演示计数](docs/walkthrough.jpg)](https://cjy-cwj.github.io/studyloop/#math)

## 离线使用和隐私

下载 `StudyLoop.html`，用新版浏览器直接打开。使用网页无需安装 Node.js、注册账号或填写 API 密钥。应用不会上传课程或题库，也不会向第三方课程平台发送进度、考勤或作答。

- 音视频内容留在原处。重新打开页面后，选回原文件即可恢复断点。更改文件名、修改时间或文件内容可能需要作为新文件导入。支持的编码和连续播放能力取决于浏览器。
- 记录存在当前浏览器的本地存储。在线版、离线版以及不同浏览器可能各自保存数据。移动 HTML、清理网站数据或升级前，先在「学习数据」下载备份。恢复会替换当前记录。
- 备份包含文件名、题库和个人作答记录。请勿将备份、个人课程或原始答题纸上传到公开 Issue。涉及敏感材料时，优先使用下载的离线网页。

## 在终端或编程助手中使用

命令行和 Skill 需要 Node.js 22 或更新版本，无需安装依赖。在仓库目录运行以下命令。

```sh
node bin/studyloop.mjs examples/math.txt --format md
node bin/studyloop.mjs examples/math.txt --answers examples/answers.json --format json
node bin/studyloop.mjs examples/math.txt --answers examples/answers.json --format review
```

下载 [studyloop-skill.zip](https://github.com/cjy-cwj/studyloop/releases/latest/download/studyloop-skill.zip)，解压后保留 `studyloop/SKILL.md` 和旁边的目录。可以放到 Codex 项目的 `.agents/skills/studyloop/`，或按支持 `SKILL.md` 的工具所用目录安装。其他环境可直接运行包里的 `scripts/studyloop.mjs`。不要把整个 ZIP 当作浏览器扩展加载。

可以试试这个请求。

> 用 $studyloop 批改这份自测和我的答案。逐步解释算错的题，把错题整理成能导回网页的 JSON。跳过的题单独列出。

## 参与开发

```sh
node scripts/build.mjs
node scripts/build.mjs --check
node --test
node scripts/preview.mjs
```

预览服务只监听 `127.0.0.1:49774`。打开 [媒体测试页](http://127.0.0.1:49774/checks/media.html)，点「运行媒体测试」，可用浏览器生成的静音 WAV 复现暂停、断点、切换及坏文件场景。终端输入 `stop` 退出。

[贡献指南](CONTRIBUTING.md) · [反馈问题](https://github.com/cjy-cwj/studyloop/issues/new/choose) · [MIT 许可](LICENSE)
