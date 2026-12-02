package com.seisakusho.albumjacket;

import android.annotation.SuppressLint;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import android.app.Activity;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * 专辑封面制作所 · 手机版
 *
 * 纯 WebView 外壳：界面与渲染全部在 assets/index.html 里（与桌面版同源），
 * 原生这边只负责三件 WebView 自己做不了的事：
 *   1. 选图（onShowFileChooser）
 *   2. 保存图片到相册（saveImage，走 MediaStore）
 *   3. 返回键先关面板、再退出
 */
public class MainActivity extends Activity {

    private static final int REQ_FILE = 1001;

    private WebView web;
    private ValueCallback<Uri[]> filePathCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        Window w = getWindow();
        w.setStatusBarColor(Color.parseColor("#FFFFFF"));
        w.setNavigationBarColor(Color.parseColor("#FFFFFF"));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#EEF1F5"));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);   // 尊重 viewport meta，不要自己缩
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(true);

        web.addJavascriptInterface(new Bridge(), "AndroidBridge");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return true;   // 单页应用，禁止跳走
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb,
                                             FileChooserParams params) {
                // 上一次的 callback 必须先结掉，否则 WebView 会一直挂住后续选择
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = cb;
                try {
                    startActivityForResult(buildPickerIntent(params), REQ_FILE);
                    return true;
                } catch (Exception e) {
                    // 极少数精简系统没有 DocumentsUI，退回 WebView 自带的意图
                    try {
                        startActivityForResult(params.createIntent(), REQ_FILE);
                        return true;
                    } catch (Exception e2) {
                        filePathCallback = null;
                        toast("打不开文件选择器：" + e2.getMessage());
                        return false;
                    }
                }
            }
        });

        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    /**
     * 用 ACTION_OPEN_DOCUMENT 而不是 getContent：前者返回的 URI 可以持久化授权，
     * 在部分国产 ROM 上也不会出现「选了文件但 data 为空」的情况。
     */
    private Intent buildPickerIntent(WebChromeClient.FileChooserParams params) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);

        boolean imageOnly = false;
        String[] accepts = params.getAcceptTypes();
        if (accepts == null || accepts.length == 0) {
            imageOnly = true;               // 本应用只选图片，默认给图片过滤
        } else {
            for (String t : accepts) {
                if (t != null && !t.isEmpty() && t.startsWith("image/")) {
                    imageOnly = true;
                    break;
                }
            }
        }
        i.setType(imageOnly ? "image/*" : "*/*");
        if (params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
            i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        return i;
    }

    /** 把选择结果收敛成 URI 数组；没结果时返回 null */
    private Uri[] collectUris(int res, Intent data) {
        if (res != RESULT_OK || data == null) return null;

        java.util.List<Uri> list = new java.util.ArrayList<>();
        android.content.ClipData clip = data.getClipData();
        if (clip != null) {
            for (int k = 0; k < clip.getItemCount(); k++) {
                Uri u = clip.getItemAt(k).getUri();
                if (u != null) list.add(u);
            }
        }
        if (list.isEmpty() && data.getData() != null) list.add(data.getData());
        if (list.isEmpty()) return null;

        for (Uri u : list) {
            try {
                getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (Exception ignore) {
                // 授权是"能拿就拿"，拿不到不影响本次读取
            }
        }
        return list.toArray(new Uri[0]);
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req != REQ_FILE) {
            super.onActivityResult(req, res, data);
            return;
        }
        ValueCallback<Uri[]> cb = filePathCallback;
        filePathCallback = null;          // 先清，避免重复回调
        if (cb == null) return;

        Uri[] picked = collectUris(res, data);
        cb.onReceiveValue(picked);
        if (picked == null) {
            // 以前这里是静默返回，用户看不到任何反馈，现在明确提示
            toast("没有拿到图片，换个来源（文件管理）再试");
        }
    }

    /** 返回键：先让页面关面板，页面不收才退出 */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.__mBack ? window.__mBack() : 'false'", value -> {
            // evaluateJavascript 回调拿到的是 JSON，字符串会带引号
            if (value == null || !value.contains("true")) finish();
        });
    }

    private void toast(final String msg) {
        runOnUiThread(() -> Toast.makeText(this, msg, Toast.LENGTH_SHORT).show());
    }

    /** 给 JS 调的原生能力 */
    private class Bridge {

        /** 把 dataURL 写进相册，返回给 JS 一个短提示 */
        @JavascriptInterface
        public String saveImage(String dataUrl, String filename) {
            try {
                int comma = dataUrl.indexOf(',');
                if (comma < 0) return "数据格式不对";
                String meta = dataUrl.substring(5, comma);
                String mime = meta.split(";")[0];
                if (mime.isEmpty()) mime = "image/png";
                byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);

                String name = filename == null || filename.isEmpty()
                        ? "cover_" + System.currentTimeMillis() + ".png" : filename;

                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                    cv.put(MediaStore.Images.Media.MIME_TYPE, mime);
                    cv.put(MediaStore.Images.Media.RELATIVE_PATH,
                            Environment.DIRECTORY_PICTURES + "/专辑封面制作所");
                    cv.put(MediaStore.Images.Media.IS_PENDING, 1);
                    Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) return "写入相册失败";
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        if (os == null) return "写入相册失败";
                        os.write(bytes);
                    }
                    cv.clear();
                    cv.put(MediaStore.Images.Media.IS_PENDING, 0);
                    getContentResolver().update(uri, cv, null, null);
                    return "已保存到相册/专辑封面制作所";
                }

                File dir = new File(getExternalFilesDir(Environment.DIRECTORY_PICTURES), "专辑封面制作所");
                if (!dir.exists() && !dir.mkdirs()) return "建目录失败";
                File out = new File(dir, name);
                try (FileOutputStream fos = new FileOutputStream(out)) {
                    fos.write(bytes);
                }
                return "已保存到 " + out.getAbsolutePath();
            } catch (Exception e) {
                return "保存失败：" + e.getMessage();
            }
        }
    }
}
