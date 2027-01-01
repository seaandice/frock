package io.moyu.frock.capture;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;

/** An isolated reader. The page receives only the format and the note body. */
final class NotePreview {
    private NotePreview() {}

    private static String asset(Activity activity, String name) throws IOException {
        try (InputStream in = activity.getAssets().open(name);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            for (int n; (n = in.read(buffer)) >= 0;) out.write(buffer, 0, n);
            return out.toString("UTF-8");
        }
    }

    private static String page(Activity activity, boolean board, boolean dark, byte[] data) throws IOException {
        byte[] nonce = new byte[16];
        new SecureRandom().nextBytes(nonce);
        // No raw note text in markup or executable code. Base64's alphabet
        // cannot close the inert data element or introduce HTML attributes.
        return asset(activity, "NotePreview.html")
                .replace("@THEME@", dark ? "dark" : "light")
                .replace("@FORMAT@", board ? "canvas" : "md")
                .replace("@NONCE@", Base64.encodeToString(nonce, Base64.NO_WRAP))
                .replace("@MARKDOWN@", asset(activity, "markdown-it.min.js"))
                .replace("@RENDERER@", asset(activity, "NotePreview.js"))
                .replace("@PAYLOAD@", Base64.encodeToString(data, Base64.NO_WRAP));
    }

    @SuppressLint("SetJavaScriptEnabled")
    @SuppressWarnings("deprecation")
    private static void isolate(WebView web, Dialog dialog, boolean board) {
        WebSettings s = web.getSettings();
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setBlockNetworkLoads(true);
        s.setBlockNetworkImage(true);
        s.setLoadsImagesAutomatically(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setDomStorageEnabled(false);
        s.setDatabaseEnabled(false);
        s.setGeolocationEnabled(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);
        // The board has its own focal-point pinch gesture. Markdown uses
        // WebView's native magnification and text selection.
        s.setSupportZoom(!board);
        s.setBuiltInZoomControls(!board);
        s.setDisplayZoomControls(false);
        web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return true; }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) { return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                dialog.dismiss();
                return true;
            }
        });
        web.setDownloadListener((url, agent, disposition, mime, length) -> {});
        s.setJavaScriptEnabled(true);
    }

    static void show(Activity activity, String title, String format, String content) {
        if (activity.isFinishing() || activity.isDestroyed()) return;
        boolean board = "canvas".equals(format);
        if (!board && !"md".equals(format)) {
            Toast.makeText(activity, "仅支持 Markdown 和逻辑图", Toast.LENGTH_SHORT).show();
            return;
        }
        boolean dark = (activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        byte[] bytes = (content == null ? "" : content).getBytes(StandardCharsets.UTF_8);
        if (bytes.length > 524288) {
            Toast.makeText(activity, "文件超过 512 KB，请在电脑上查看", Toast.LENGTH_SHORT).show();
            return;
        }
        String html;
        try { html = page(activity, board, dark, bytes); }
        catch (IOException e) {
            Toast.makeText(activity, "本地预览资源不可用", Toast.LENGTH_SHORT).show();
            return;
        }

        Dialog dialog = new Dialog(activity, dark ? android.R.style.Theme_Material_NoActionBar
                : android.R.style.Theme_Material_Light_NoActionBar);
        Window window = dialog.getWindow();
        int paper = dark ? 0xff141c28 : 0xffffffff;
        int ink = dark ? 0xfff3f7ff : 0xff141f36;
        int blue = dark ? 0xffa9caff : 0xff2458cb;
        float dp = activity.getResources().getDisplayMetrics().density;
        window.setStatusBarColor(paper);
        window.setNavigationBarColor(paper);
        window.getDecorView().setSystemUiVisibility(dark ? 0 :
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);

        LinearLayout root = new LinearLayout(activity);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(paper);
        LinearLayout bar = new LinearLayout(activity);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(Math.round(18*dp), Math.round(7*dp), Math.round(12*dp), Math.round(7*dp));
        TextView heading = new TextView(activity);
        heading.setText(TextUtils.isEmpty(title) ? (board ? "逻辑图" : "Markdown 笔记") : title);
        heading.setTextColor(ink);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        heading.setTextSize(16);
        heading.setSingleLine(true);
        heading.setEllipsize(TextUtils.TruncateAt.END);
        heading.setPadding(0, 0, Math.round(10*dp), 0);
        bar.addView(heading, new LinearLayout.LayoutParams(0, -2, 1f));
        TextView close = new TextView(activity);
        close.setText("关闭");
        close.setTextColor(blue);
        close.setTextSize(14);
        close.setGravity(Gravity.CENTER);
        close.setFocusable(true);
        close.setMinHeight(Math.round(44*dp));
        close.setPadding(Math.round(14*dp), 0, Math.round(14*dp), 0);
        GradientDrawable fill = new GradientDrawable();
        fill.setColor(dark ? 0xff223650 : 0xffeaf1ff);
        fill.setCornerRadius(14*dp);
        close.setBackground(fill);
        close.setOnClickListener(v -> dialog.dismiss());
        bar.addView(close, new LinearLayout.LayoutParams(-2, -2));
        root.addView(bar, -1, -2);
        View line = new View(activity);
        line.setBackgroundColor(dark ? 0xff2e3949 : 0xffe1e7f0);
        root.addView(line, -1, Math.max(1, Math.round(dp)));

        WebView web = new WebView(activity);
        web.setBackgroundColor(paper);
        isolate(web, dialog, board);
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1f));
        dialog.setContentView(root);
        dialog.setOnDismissListener(d -> {
            root.removeView(web);
            web.destroy();
        });
        dialog.show();
        window.setLayout(-1, -1);
        web.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
    }
}

