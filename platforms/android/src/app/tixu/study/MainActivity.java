package app.tixu.study;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final String HOST = "tixu.invalid";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final int PICK_FILES = 101;
    private static final int SAVE_FILE = 102;
    private static final int MAX_EXPORT = 40 * 1024 * 1024;
    private static final String CONTENT_POLICY = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; "
        + "style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; worker-src 'self' blob:; "
        + "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; frame-src 'none'";

    private WebView web;
    private ValueCallback<Uri[]> chosenFiles;
    private byte[] exportText;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout layout = new FrameLayout(this);
        layout.setBackgroundColor(Color.rgb(247, 245, 239));
        setContentView(layout);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController bars = getWindow().getInsetsController();
            if (bars != null) {
                int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
                    WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                bars.setSystemBarsAppearance(light, light);
            }
            layout.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars() |
                    WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        try {
            web = new WebView(this);
        } catch (RuntimeException unavailable) {
            TextView message = new TextView(this);
            message.setText("题序需要可用的 Android 系统 WebView。请检查系统 WebView 是否已启用。");
            message.setPadding(32, 32, 32, 32);
            layout.addView(message);
            return;
        }
        layout.addView(web, new FrameLayout.LayoutParams(-1, -1));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setBlockNetworkLoads(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        web.addJavascriptInterface(new LocalExport(), "TixuAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !fromApp(request.getUrl());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (!fromApp(request.getUrl()) || !"GET".equals(request.getMethod())) return missing();
                String path = request.getUrl().getPath();
                if (path == null || path.length() < 2 || path.contains("\\") || path.contains("..")) return missing();
                try {
                    String mime = contentType(path);
                    return new WebResourceResponse(mime, mime.startsWith("text/") || mime.endsWith("javascript") ? "UTF-8" : null,
                        200, "OK", headers(path), getAssets().open("tixu/web/" + path.substring(1)));
                } catch (IOException missingAsset) {
                    return missing();
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (chosenFiles != null) chosenFiles.onReceiveValue(null);
                chosenFiles = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true);
                try {
                    startActivityForResult(intent, PICK_FILES);
                } catch (RuntimeException unavailable) {
                    chosenFiles = null;
                    callback.onReceiveValue(null);
                    toast("无法打开系统文件选择器。");
                }
                return true;
            }
        });
        web.loadUrl(HOME + TiXu.startPage(getIntent()));
    }

    private static boolean fromApp(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getHost()) && url.getPort() == -1;
    }

    private static Map<String, String> headers(String path) {
        Map<String, String> values = new HashMap<>();
        boolean ocrWorker = "/vendor/ocr/worker.min.js".equals(path);
        String policy = CONTENT_POLICY;
        if (ocrWorker || "/document-worker.js".equals(path)) {
            policy = policy.replace("script-src 'self'", "script-src 'self' blob:");
        }
        if (ocrWorker) policy += "; connect-src 'self' data:";
        values.put("Content-Security-Policy", policy);
        values.put("X-Content-Type-Options", "nosniff");
        return values;
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private static String contentType(String path) {
        int dot = path.lastIndexOf('.');
        if (dot < 0) return "application/octet-stream";
        switch (path.substring(dot + 1).toLowerCase(Locale.ROOT)) {
            case "html": return "text/html";
            case "css": return "text/css";
            case "js":
            case "mjs": return "text/javascript";
            case "json": return "application/json";
            case "svg": return "image/svg+xml";
            case "webp": return "image/webp";
            case "png": return "image/png";
            case "jpg": return "image/jpeg";
            case "woff2": return "font/woff2";
            case "wasm": return "application/wasm";
            default: return "application/octet-stream";
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK_FILES && chosenFiles != null) {
            ValueCallback<Uri[]> callback = chosenFiles;
            chosenFiles = null;
            ArrayList<Uri> uris = new ArrayList<>();
            if (result == RESULT_OK && data != null) {
                ClipData items = data.getClipData();
                if (items == null) addContentUri(uris, data.getData());
                else for (int index = 0; index < items.getItemCount(); index++) {
                    addContentUri(uris, items.getItemAt(index).getUri());
                }
            }
            callback.onReceiveValue(uris.isEmpty() ? null : uris.toArray(new Uri[0]));
        }
        if (request == SAVE_FILE) {
            byte[] body = exportText;
            exportText = null;
            Uri destination = data == null ? null : data.getData();
            if (result == RESULT_OK && body != null && destination != null && "content".equals(destination.getScheme())) {
                new Thread(() -> writeExport(destination, body), "tixu-export").start();
            }
        }
    }

    private static void addContentUri(ArrayList<Uri> list, Uri uri) {
        if (uri != null && "content".equals(uri.getScheme())) list.add(uri);
    }

    private void writeExport(Uri destination, byte[] bytes) {
        try {

            if (bytes.length > MAX_EXPORT) throw new IOException("Export size exceeded");
            try (OutputStream stream = getContentResolver().openOutputStream(destination, "wt")) {
                if (stream == null) throw new IOException("Missing document output");
                stream.write(bytes);
            }
            runOnUiThread(() -> toast("文件已保存。"));
        } catch (IOException | SecurityException error) {
            runOnUiThread(() -> toast("保存失败，请检查可用空间和导出文件大小。"));
        }
    }

    private void toast(String message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }

    private final class LocalExport {
        @JavascriptInterface
        public void saveText(String fileName, String text, String mime) {
            if (text == null || text.length() > MAX_EXPORT ||
                !("application/json".equals(mime) || "text/csv".equals(mime))) return;
            String name = fileName == null ? "tixu-export" : fileName.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-");
            export(name, text.getBytes(StandardCharsets.UTF_8), mime);
        }

        @JavascriptInterface
        public void writeFile(String fileName, String base64, boolean share) {
            if (fileName == null || base64 == null || base64.length() > MAX_EXPORT * 2) return;
            String name = new java.io.File(fileName).getName().replace('/', '-').replace((char)92, '-');
            if (name.isEmpty() || name.equals(".") || name.equals("..")) return;
            byte[] bytes;
            try { bytes = android.util.Base64.decode(base64, android.util.Base64.DEFAULT); }
            catch (IllegalArgumentException badData) { return; }
            if (bytes.length > MAX_EXPORT) {
                runOnUiThread(() -> toast("文件过大，请分批导出题库。"));
                return;
            }
            String mime = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(
                name.substring(name.lastIndexOf('.')+1).toLowerCase(Locale.ROOT));
            if (mime == null) mime = "application/octet-stream";
            if (!share) {
                export(name, bytes, mime);
                return;
            }
            final String type = mime;
            try {
                Uri uri = ShareProvider.prepare(MainActivity.this, name, bytes);
                runOnUiThread(() -> {
                    Intent intent = new Intent(Intent.ACTION_SEND).setType(type);
                    intent.putExtra(Intent.EXTRA_STREAM, uri);
                    intent.setClipData(ClipData.newRawUri(name, uri));
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    try { startActivity(Intent.createChooser(intent, "分享文件")); }
                    catch (RuntimeException unavailable) { toast("请先保存文件，再从聊天应用中选择。"); }
                });
            } catch (IOException error) {
                runOnUiThread(() -> toast("准备分享失败，请检查可用空间。"));
            }
        }

        private void export(String name, byte[] bytes, String mime) {
            runOnUiThread(() -> {
                if (exportText != null || isFinishing()) return;
                exportText = bytes;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(mime);
                intent.putExtra(Intent.EXTRA_TITLE, name);
                intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true);
                try {
                    startActivityForResult(intent, SAVE_FILE);
                } catch (RuntimeException unavailable) {
                    exportText = null;
                    toast("无法打开系统保存对话框。");
                }
            });
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (chosenFiles != null) chosenFiles.onReceiveValue(null);
        chosenFiles = null;
        exportText = null;
        if (web != null) {
            web.removeJavascriptInterface("TixuAndroid");
            FrameLayout parent = (FrameLayout) web.getParent();
            if (parent != null) parent.removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }
}
