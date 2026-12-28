using System;
using System.Globalization;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace TiXu
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "TiXu", "BrowserData");
            if (args.Length == 2 && args[0] == "--profile")
                profile = Path.GetFullPath(args[1]);
            Application.Run(new StudyWindow(profile));
        }
    }

    internal sealed class StudyWindow : Form
    {
        private const string Host = "tixu.invalid";
        private const string Home = "https://" + Host + "/index.html";
        private const string Policy = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; "
            + "style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; worker-src 'self' blob:; "
            + "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; frame-src 'none'";

        private readonly string profile;
        private readonly string webRoot;
        private readonly WebView2 web = new WebView2();

        internal StudyWindow(string profilePath)
        {
            profile = profilePath;
            webRoot = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "web"));
            Text = "题序";
            ClientSize = new System.Drawing.Size(1120, 760);
            MinimumSize = new System.Drawing.Size(390, 520);
            StartPosition = FormStartPosition.CenterScreen;
            var appIcon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            if (appIcon != null) Icon = appIcon;
            web.Dock = DockStyle.Fill;
            web.DefaultBackgroundColor = System.Drawing.Color.FromArgb(247, 245, 239);
            Controls.Add(web);
            Shown += OpenStudy;
        }

        private async void OpenStudy(object sender, EventArgs args)
        {
            try
            {
                var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: profile);
                if (IsDisposed) return;
                await web.EnsureCoreWebView2Async(environment);
                if (IsDisposed) return;
                var core = web.CoreWebView2;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.IsPasswordAutosaveEnabled = false;
                core.Settings.IsGeneralAutofillEnabled = false;
                core.NavigationStarting += (_, eventArgs) => eventArgs.Cancel = !IsAppUrl(eventArgs.Uri);
                core.NewWindowRequested += (_, eventArgs) => eventArgs.Handled = true;
                core.PermissionRequested += (_, eventArgs) => eventArgs.State = CoreWebView2PermissionState.Deny;
                core.DownloadStarting += SaveDownload;
                foreach (string scheme in new[] { "http", "https" })
                {
                    core.AddWebResourceRequestedFilter(scheme + "://*", CoreWebView2WebResourceContext.All,
                        CoreWebView2WebResourceRequestSourceKinds.All);
                }
                core.WebResourceRequested += ServeAsset;
                core.Navigate(Home);
            }
            catch (WebView2RuntimeNotFoundException)
            {
                MessageBox.Show(this, "题序需要 Microsoft Edge WebView2 Runtime。请安装该运行时后，重新打开题序。",
                    "无法打开题序", MessageBoxButtons.OK, MessageBoxIcon.Information);
                Close();
            }
            catch (Exception)
            {
                if (IsDisposed) return;
                MessageBox.Show(this, "题序无法打开本地运行环境。请关闭其他题序窗口并重新启动。",
                    "无法打开题序", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
            }
        }

        private static bool IsAppUrl(string value)
        {
            Uri url;
            return Uri.TryCreate(value, UriKind.Absolute, out url) && url.Scheme == Uri.UriSchemeHttps &&
                url.Host == Host && url.IsDefaultPort;
        }

        private void ServeAsset(object sender, CoreWebView2WebResourceRequestedEventArgs args)
        {
            var environment = web.CoreWebView2.Environment;
            if (!IsAppUrl(args.Request.Uri) || args.Request.Method != "GET")
            {
                args.Response = environment.CreateWebResourceResponse(new MemoryStream(), 403, "Forbidden", "");
                return;
            }
            try
            {
                var url = new Uri(args.Request.Uri);
                var relative = Uri.UnescapeDataString(url.AbsolutePath.TrimStart('/'));
                var path = Path.GetFullPath(Path.Combine(webRoot, relative.Replace('/', Path.DirectorySeparatorChar)));
                if (!path.StartsWith(webRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) || !File.Exists(path))
                {
                    args.Response = environment.CreateWebResourceResponse(new MemoryStream(), 404, "Not Found", "");
                    return;
                }
                var stream = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.Read);
                var headers = "Content-Type: " + ContentType(path)
                    + "\r\nContent-Length: " + stream.Length.ToString(CultureInfo.InvariantCulture)
                    + "\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: " + Policy;
                try
                {
                    args.Response = environment.CreateWebResourceResponse(stream, 200, "OK", headers);
                }
                catch
                {
                    stream.Dispose();
                    throw;
                }
            }
            catch (IOException)
            {
                args.Response = environment.CreateWebResourceResponse(new MemoryStream(), 404, "Not Found", "");
            }
            catch (ArgumentException)
            {
                args.Response = environment.CreateWebResourceResponse(new MemoryStream(), 400, "Bad Request", "");
            }
        }

        private static string ContentType(string path)
        {
            switch (Path.GetExtension(path).ToLowerInvariant())
            {
                case ".html": return "text/html; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".mjs":
                case ".js": return "text/javascript; charset=utf-8";
                case ".json": return "application/json";
                case ".svg": return "image/svg+xml";
                case ".webp": return "image/webp";
                case ".png": return "image/png";
                case ".jpg": return "image/jpeg";
                case ".woff2": return "font/woff2";
                case ".wasm": return "application/wasm";
                default: return "application/octet-stream";
            }
        }

        private void SaveDownload(object sender, CoreWebView2DownloadStartingEventArgs args)
        {
            var deferral = args.GetDeferral();
            BeginInvoke(new Action(() =>
            {
                try
                {
                    string filename = Path.GetFileName(args.ResultFilePath);
                    using (var picker = new SaveFileDialog())
                    {
                        picker.FileName = filename.StartsWith("TiXu-Share-", StringComparison.OrdinalIgnoreCase) ? filename.Substring("TiXu-Share-".Length) : filename;
                        picker.Filter = "全部文件 (*.*)|*.*";
                        args.Handled = true;
                        if (picker.ShowDialog(this) == DialogResult.OK)
                        {
                            args.ResultFilePath = picker.FileName;
                            if (filename.StartsWith("TiXu-Share-", StringComparison.OrdinalIgnoreCase))
                            {
                                var operation = args.DownloadOperation;
                                var target = picker.FileName;
                                operation.StateChanged += (origin, change) =>
                                {
                                    if (operation.State != CoreWebView2DownloadState.Completed) return;
                                    BeginInvoke(new Action(() =>
                                    {
                                        try
                                        {
                                            var files = new System.Collections.Specialized.StringCollection();
                                            files.Add(target);
                                            if (MessageBox.Show(this, "将刚保存的文件复制到剪贴板以便分享？", "分享题库",
                                                MessageBoxButtons.YesNo) != DialogResult.Yes) return;
                                            Clipboard.SetFileDropList(files);
                                            MessageBox.Show(this, "已复制文件。在 QQ、微信等聊天窗口按 Ctrl+V 粘贴。", "分享题库");
                                        }
                                        catch (System.Runtime.InteropServices.ExternalException)
                                        {
                                            MessageBox.Show(this, "已保存文件，可从保存位置拖入聊天窗口。", "分享题库");
                                        }
                                    }));
                                };
                            }
                        }
                        else args.Cancel = true;
                    }
                }
                finally { deferral.Complete(); }
            }));
        }
    }
}
