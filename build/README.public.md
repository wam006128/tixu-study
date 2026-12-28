# 题序

题序是一款本地刷题工具。可将文档、表格、图片和文字整理为选择题或判断题，在预览里核对答案后加入题库。

## 安装

两个平台的安装包都可从 [GitHub Releases](../../releases/latest) 下载。

| 平台 | 安装包 | 运行环境 |
| --- | --- | --- |
| Android | TiXu-Android-1.2.0.apk | Android 8.0 或更新版本，使用系统 WebView |
| Windows | TiXu-Windows-x64-1.2.0-Setup.exe | Windows 10 或 11 x64，使用 .NET Framework 4.8 和 WebView2 Runtime |

Windows 如果提示缺少运行时，可从 Microsoft 获取 WebView2。 [WebView2 下载](https://developer.microsoft.com/microsoft-edge/webview2/)

## 1.2.0 新功能

- 在「管理与分享」里选择 JSON 题库、纯文本版或本机原文件。安卓从系统分享面板选择支持对应格式的应用，Windows 保存后可选择将文件复制到剪贴板。

- 在总览或题库页切换顺序、随机、日程三种模式，各自保留题序、当前题、答题和草稿。共用错题本和收藏。
- 日程允许提前练习。按剩余题数和可用天数调整分配，平均每天少于 5 题时可调整截止日期并选择下一轮。
- 在题库管理中保存或分享 JSON，也能取回本版新导入的原件。原件包含文件本身的全部内容，只保存在设备内，删除题库时同步移除。JSON 备份用于迁移题目与学习记录，原件需单独保存。
- Android 通过系统分享面板发送给支持文件的应用。Windows 可在保存后复制文件，粘贴到支持文件的聊天窗口。

## 使用

- 首次打开后，通过「导入题库」选择自己的文件或粘贴题目。题库页支持按章节、题型和题数练习，进度自动保存。
- 导入支持 Word DOCX 和 DOCM、Excel XLSX 和 XLS、XLSM、XLSB、ODS、CSV、TSV、TXT、Markdown、JSON、PDF 和常用图片格式。图片和扫描 PDF 识别在本机运行。
- 题干、选项和答案在预览中可校对。重号、缺答案和冲突会标为待校对，补全后可以练习。
- 可以重练错题或收藏题目。通过「数据备份」导出和恢复 JSON，可在设备间迁移题库和已保存的学习记录。

## 每日练习

在「学习计划」选择全部题库或单个题库，设置开始和完成日期，也可以直接输入天数。每天的分组可以顺序练、随机练或重刷，切换日期能补练和预习。每道题在计划创建后作答一次就计入进度，答错的题同时进入错题本。调整计划会用当前可练习的题目重新排期，保留已刷记录。备份 JSON 包含计划。

单选和判断题点选即判分，答错会显示正确答案和题目自带的解析。多选题选完后点击「提交答案」。

## 在 Android 应用里接入

从同版本发布页下载 TiXu-Study-1.2.0.aar，放入宿主项目的 app/libs 目录。在 app/build.gradle.kts 的 dependencies 中加入以下一行。

```kotlin
implementation(files("libs/TiXu-Study-1.2.0.aar"))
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
