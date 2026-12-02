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
                filePathCallback = cb;
                try {
                    startActivityForResult(params.createIntent(), REQ_FILE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    toast("打不开文件选择器");
                    return false;
                }
            }
        });

        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_FILE) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(req, res, data);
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
