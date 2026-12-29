# 题序

题序是一款本地刷题工具。可将文档、表格、图片和文字整理为选择题或判断题，在预览里核对答案后加入题库。

## 安装

两个平台的安装包都可从 [GitHub Releases](../../releases/latest) 下载。

| 平台 | 安装包 | 运行环境 |
| --- | --- | --- |
| Android | TiXu-Android-1.4.1.apk | Android 8.0 或更新版本，使用系统 WebView |
| Windows | TiXu-Windows-x64-1.4.1-Setup.exe | Windows 10 或 11 x64，使用 .NET Framework 4.8 和 WebView2 Runtime |

Windows 如果提示缺少运行时，可从 Microsoft 获取 WebView2。 [WebView2 下载](https://developer.microsoft.com/microsoft-edge/webview2/)

## 1.4.1 更新

- 错题本显示累计错误次数和最近错误时间，支持手动移出。在学习计划里展开完成日历，查看每天实刷题量，同一天的同一道题只计一次。
- 我的题库支持批量备份、移入回收站、恢复和永久删除。批量备份只含所选题库及其独立记录。
- 数据备份支持合并、覆盖同一题库和保留较新记录。本机保留最近 3 个学习日的备份和 1 份恢复前备份，可单独导出或删除。清除应用数据会同时清除这些本机备份。

- 模考区分答错、漏选和未答。未答得 0 分，保留原有练习、掌握与错题记录。覆盖进度按实际作答题目统计。
- 合并备份可补齐已有题库中的新增题和更新的学习记录，保留仅有分数的模考场次。
- 校对题目后，普通练习中的旧判分会清除。调整日程保留实际完成日期，依赖选项顺序的表述增加了识别规则。

- 错题连续答对 3 次后移出。连对 1 次、2 次后分别安排在 1 天、3 天后复习，也可以提前重练。题库里可按未学习、易错、熟悉和已掌握筛选。
- 「新一轮选项乱序」独立于题目顺序，新开练习和模考生效。判断题和识别到选项位置依赖的题目保留原序。
- 模考页显示单选和多选覆盖量，点击历次成绩可按当时的题目、选项顺序和作答回看。旧版只有成绩的场次标注为「仅成绩」。

- 模拟考只抽选择题，15 道单选各 1 分，5 道多选各 2 分，全选对才得分。优先抽取考得少的题。交卷后可回看试卷，每次得分保存在本机，同一范围连续 5 次满分达成目标。

- 在答题卡点题号，或在超过 20 题的练习中输入题号跳转。多选草稿随题保存，结束后可从结果页按题号回看。
- 在题库点序号开始顺序练习，点击题干编辑。日程里点击当天的题目即可定位，提前刷题时保留这一轮的未完成进度。
- 「我的题库」和题库详情均可导出 JSON。点「分享」可选 JSON、TXT 或本机留存的原件。Android 通过系统分享面板发送，Windows 保存文件后可选择复制到聊天窗口。
- 沿用原配色，更新图标和移动端控件间距。刷题页标明所属题库与原题号。

## 使用

- 首次打开后，通过「导入题库」选择自己的文件或粘贴题目。题库页支持按章节、题型和题数练习，进度自动保存。
- 导入支持 Word DOCX 和 DOCM、Excel XLSX 和 XLS、XLSM、XLSB、ODS、CSV、TSV、TXT、Markdown、JSON、PDF 和常用图片格式。图片和扫描 PDF 识别在本机运行。
- 题干、选项和答案在预览中可校对。重号、缺答案和冲突会标为待校对，补全后可以练习。
- 可以重练错题或收藏题目。通过「数据备份」导出和恢复 JSON，可在设备间迁移题库和已保存的学习记录。

## 每日练习

在「学习计划」选择全部题库或单个题库，设置开始和完成日期，也可以直接输入天数。每天的分组可以顺序练、随机练或重刷，切换日期能补练和预习。每道题在计划创建后作答一次就计入进度，答错的题同时进入错题本。调整计划会用当前可练习的题目重新排期，保留已刷记录。备份 JSON 包含计划。

单选和判断题点选即判分，答错会显示正确答案和题目自带的解析。多选题选完后点击「提交答案」。

## 在 Android 应用里接入

从同版本发布页下载 TiXu-Study-1.4.1.aar，放入宿主项目的 app/libs 目录。在 app/build.gradle.kts 的 dependencies 中加入以下一行。

```kotlin
implementation(files("libs/TiXu-Study-1.4.1.aar"))
```

在宿主 Activity 的菜单点击事件里指定页面。下面一行打开学习计划。

```java
app.tixu.study.TiXu.open(this, app.tixu.study.TiXu.Page.PLAN);
```

可选入口为 HOME、LIBRARY、PLAN、IMPORT。最低 Android 8.0。组件自带本地页面、识别模型与非导出的练习 Activity，题库初始为空。返回键可回到宿主。不同应用包名分别保存题库，可用 JSON 手动迁移。组件只接收固定页面枚举，文件由用户在本机选择。宿主与嵌入模块共享宿主进程和权限边界，接入时请遵循最小权限并保护宿主自己的本地数据。

## 开发

有 Node.js 的 Windows 环境可以双击 `start.cmd` 启动浏览器版。运行 `node --test tests/*.test.mjs` 检查题目识别规则。

Android 构建脚本为 `build/Build-Android.ps1`。依赖 JDK 17、Android SDK 平台 35 和 Build Tools 35.0.0。脚本产出对齐的待签名 APK，使用 Android SDK 的 `apksigner` 完成签名。 [Android apksigner](https://developer.android.com/tools/apksigner)

Windows 构建脚本为 `build/Build-Windows.ps1`。依赖 .NET Framework 的 C# 编译器、Microsoft WebView2 SDK 1.0.4370.26 和 NSIS Unicode。两个脚本均可传入仓库的 `web` 目录作为网页资源。 [WebView2 本地内容](https://learn.microsoft.com/microsoft-edge/webview2/concepts/working-with-local-content)

解析组件的随附许可放在 [web/vendor/licenses](web/vendor/licenses)。
