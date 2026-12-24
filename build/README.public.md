# 题序

题序是一款本地刷题工具。可将文档、表格、图片和文字整理为选择题或判断题，在预览里核对答案后加入题库。

## 安装

两个平台的安装包都可从 [GitHub Releases](../../releases/latest) 下载。

| 平台 | 安装包 | 运行环境 |
| --- | --- | --- |
| Android | TiXu-Android-1.0.1.apk | Android 8.0 或更新版本，使用系统 WebView |
| Windows | TiXu-Windows-x64-1.0.1-Setup.exe | Windows 10 或 11 x64，使用 .NET Framework 4.8 和 WebView2 Runtime |

Windows 如果提示缺少运行时，可从 Microsoft 获取 WebView2。 [WebView2 下载](https://developer.microsoft.com/microsoft-edge/webview2/)

## 使用

- 首次打开后，通过「导入题库」选择自己的文件或粘贴题目。题库页支持按章节、题型和题数练习，进度自动保存。
- 导入支持 Word DOCX 和 DOCM、Excel XLSX 和 XLS、XLSM、XLSB、ODS、CSV、TSV、TXT、Markdown、JSON、PDF 和常用图片格式。图片和扫描 PDF 识别在本机运行。
- 题干、选项和答案在预览中可校对。重号、缺答案和冲突会标为待校对，补全后可以练习。
- 可以重练错题或收藏题目。通过「数据备份」导出和恢复 JSON，可在设备间迁移题库和已保存的学习记录。

## 开发

有 Node.js 的 Windows 环境可以双击 `start.cmd` 启动浏览器版。运行 `node --test tests/import.test.mjs` 检查题目识别规则。

Android 构建脚本为 `build/Build-Android.ps1`。依赖 JDK 17、Android SDK 平台 35 和 Build Tools 35.0.0。脚本产出对齐的待签名 APK，使用 Android SDK 的 `apksigner` 完成签名。 [Android apksigner](https://developer.android.com/tools/apksigner)

Windows 构建脚本为 `build/Build-Windows.ps1`。依赖 .NET Framework 的 C# 编译器、Microsoft WebView2 SDK 1.0.4370.26 和 NSIS Unicode。两个脚本均可传入仓库的 `web` 目录作为网页资源。 [WebView2 本地内容](https://learn.microsoft.com/microsoft-edge/webview2/concepts/working-with-local-content)

解析组件的随附许可放在 [web/vendor/licenses](web/vendor/licenses)。
