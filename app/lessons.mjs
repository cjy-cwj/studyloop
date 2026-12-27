import { validateBank } from '../lib/questions.mjs';

export const lessons = [
  { id:'s1', name:'大小写藏着的冲突', time:24, accent:'mint', icon:'case', frames:[
    ['两个文件名，\n真的不同吗？', 'Guide.md 和 guide.md，只有第一个字母的大小写不同。'],
    ['先问磁盘，\n再问眼睛。', '在不区分大小写的磁盘上，这两个名字可能指向同一个位置。'],
    ['给它们起个\n不同的名字。', '例如用 Guide.md 和 Setup.md。文件各有用途，名字也要能区分。']
  ]},
  { id:'s2', name:'截图时间里的冒号', time:24, accent:'peach', icon:'time', frames:[
    ['14:30 为什么\n存不下来？', 'Windows 文件名不能直接使用冒号。先看哪里是时间分隔符。'],
    ['换一根短横线，\n再查一次重名。', '把「截图 14:30.png」改成「截图 14-30.png」，先确认新名字没有被占用。'],
    ['新名字已有人用，\n就多加一个编号。', '例如用「截图 14-30-2.png」。两份文件都能留下。']
  ]},
  { id:'s3', name:'保留名也会撞车', time:24, accent:'lavender', icon:'device', frames:[
    ['短短三个字母，\n也能难倒系统。', 'AUX、CON、NUL 是 Windows 中常见的设备保留名。'],
    ['添上扩展名，\n问题还在。', 'AUX.txt 仍可能被识别成设备名。只把字母变成小写也不够。'],
    ['加上用途，\n读起来更清楚。', '把 AUX.txt 改成 notes-aux.txt。打包前，再检查一次目标文件夹。']
  ]}
];

export const lessonTerms = {
  s1:['磁盘','大小写','Setup.md'],
  s2:['两份文件','冒号','确认'],
  s3:['小写','目标文件夹','设备保留名']
};

const sample = [
  {question:'把 Guide.md 和 guide.md 放进不区分大小写的目录时，可能出现什么问题？',options:['扩展名会改变','两个名字指向同一位置','文件自动合并成 PDF'],answer:'B',explanation:'只有字母大小写不同，目录可能无法分别保存这两个名字。'},
  {question:'要把两个文件清楚地区分开，哪个改法更合适？',options:['Guide.md 和 Setup.md','Guide.md 和 GUIDE.md','Guide.md 和 guide.md'],answer:'A',explanation:'修改主要文字，在不区分大小写的磁盘上也能区分。'},
  {question:'「截图 14:30.png」在 Windows 上需要先改哪个符号？',options:['扩展名前的点','中间的空格','时间里的冒号'],answer:'C',explanation:'时间中的冒号可以换成短横线。'},
  {question:'如果「截图 14-30.png」已经存在，可以采取哪些做法？',options:['增加编号','补上用途说明','直接覆盖原图'],answer:'AB',explanation:'添加编号或用途能区分两张图。保留文件前要检查目标名称。'},
  {question:'给 AUX 添加 .txt 后就一定能作为普通 Windows 文件名使用。',answer:'错误',explanation:'扩展名前的 AUX 仍可能匹配设备保留名。'},
  {question:'以下哪些是更合适的常规笔记文件名？',options:['CON.txt','notes-aux.txt','NUL.txt','meeting.md'],answer:'BD',explanation:'CON 和 NUL 是设备保留名，另外两个名称没有这一问题。'}
].map((q,i) => ({ ...q, lesson: lessons[Math.floor(i / 2)].name }));

export const builtInBanks = [
  { id:'intro', name:'文件管理入门', questions:validateBank(sample) },
  { id:'math', name:'口算热身', questions:validateBank([
    {question:'12 × (8 − 3) = ?', options:['36','60','72','93']},
    '0.1 + 0.2 = ?', '180 × 15% = ?', '(42 + 18) ÷ 5 = ?', '1 ÷ 3 = ?', '2.5 × (7 − 1.4) = ?'
  ])}
];

export const templateCSV = [
  '题目,A,B,C,D,答案,解析,课程',
  '一刻钟等于多少分钟？,10,15,20,25,B,一小时的四分之一是 15 分钟。,第一讲',
  '哪些数是偶数？,2,3,4,7,AC,能被 2 整除的整数是偶数。,第一讲',
  '一小时等于 3600 秒。,,,,,正确,60 分钟乘以 60 秒。,第二讲',
  '25 × (8 - 2) = ?,,,,,,,第二讲',
  '一周有几天？请填阿拉伯数字。,,,,,7,一周共 7 天。,'
].join('\r\n');
