package com.pricepulse.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONObject;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends Activity {
    private static final String CHANNEL_ID = "pricepulse_drops";
    private static final int REQ_PRICE_PICKER = 2001;
    private WebView webView;
    private String pendingSharedUrl = null;
    private String pendingNotifAction = null;
    private String pendingProductId = null;
    private String pendingPickerCallbackId = null;
    private boolean pageLoaded = false;
    private float safeTopDp = 0f;
    private float safeBottomDp = 0f;
    private float kbOffsetDp = 0f;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        createNotificationChannel();
        requestNotifPermissionIfNeeded();

        boolean systemDark = isSystemDarkMode();
        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor(systemDark ? "#0E0E14" : "#FAF7FF"));
        setContentView(webView);

        enableEdgeToEdge();
        applySystemBarTheme(systemDark);

        webView.setOnApplyWindowInsetsListener((v, insets) -> {
            float density = getResources().getDisplayMetrics().density;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets sysBars = insets.getInsets(WindowInsets.Type.systemBars());
                android.graphics.Insets ime = insets.getInsets(WindowInsets.Type.ime());
                safeTopDp = sysBars.top / density;
                safeBottomDp = sysBars.bottom / density;
                kbOffsetDp = ime.bottom > 0 ? (ime.bottom / density) : 0f;
            } else {
                safeTopDp = insets.getSystemWindowInsetTop() / density;
                int rawBottom = insets.getSystemWindowInsetBottom();
                float rawDp = rawBottom / density;
                if (rawDp > 80f) {
                    kbOffsetDp = rawDp;
                } else {
                    safeBottomDp = rawDp;
                    kbOffsetDp = 0f;
                }
            }
            if (pageLoaded) {
                injectSafeInsets();
            }
            return insets;
        });

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!"file".equalsIgnoreCase(uri.getScheme())) {
                    Intent browserIntent = new Intent(Intent.ACTION_VIEW, uri);
                    startActivity(browserIntent);
                    return true;
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                injectSafeInsets();
                injectDynamicColors();
                injectSystemTheme(isSystemDarkMode());
                deliverPendingShare();
                deliverPendingNotifAction();
            }
        });

        handleIncomingIntent(getIntent());
        webView.loadUrl("file:///android_asset/www/index.html");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
        if (pageLoaded) {
            deliverPendingShare();
            deliverPendingNotifAction();
        }
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        if (Intent.ACTION_SEND.equals(intent.getAction()) && "text/plain".equals(intent.getType())) {
            String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (sharedText != null) {
                Matcher m = Pattern.compile("https?://\\S+").matcher(sharedText);
                if (m.find()) {
                    pendingSharedUrl = m.group();
                }
            }
        }
        String notifAct = intent.getStringExtra("notif_action");
        String prodId = intent.getStringExtra("product_id");
        if (notifAct != null && prodId != null) {
            pendingNotifAction = notifAct;
            pendingProductId = prodId;
        }
    }

    private void deliverPendingShare() {
        if (pendingSharedUrl == null) return;
        final String urlJson = JSONObject.quote(pendingSharedUrl);
        pendingSharedUrl = null;
        webView.post(() -> webView.evaluateJavascript(
            "if (window.handleSharedUrl) { window.handleSharedUrl(" + urlJson + "); }",
            null
        ));
    }

    private void deliverPendingNotifAction() {
        if (pendingNotifAction == null || pendingProductId == null) return;
        final String actJson = JSONObject.quote(pendingNotifAction);
        final String idJson = JSONObject.quote(pendingProductId);
        pendingNotifAction = null;
        pendingProductId = null;
        webView.post(() -> webView.evaluateJavascript(
            "if (window.handleNotificationAction) { window.handleNotificationAction(" + actJson + "," + idJson + "); }",
            null
        ));
    }

    private String colorHex(int resId) {
        int color = getColor(resId);
        return String.format("#%06X", (0xFFFFFF & color));
    }

    private void injectDynamicColors() {
        if (Build.VERSION.SDK_INT < 31) return;
        try {
            JSONObject palette = new JSONObject();
            palette.put("darkPrimary", colorHex(android.R.color.system_accent1_200));
            palette.put("darkOnPrimary", colorHex(android.R.color.system_accent1_800));
            palette.put("darkPrimaryContainer", colorHex(android.R.color.system_accent1_700));
            palette.put("darkOnPrimaryContainer", colorHex(android.R.color.system_accent1_100));

            palette.put("lightPrimary", colorHex(android.R.color.system_accent1_600));
            palette.put("lightOnPrimary", colorHex(android.R.color.system_accent1_0));
            palette.put("lightPrimaryContainer", colorHex(android.R.color.system_accent1_100));
            palette.put("lightOnPrimaryContainer", colorHex(android.R.color.system_accent1_900));

            final String js = "if (window.applyDynamicColors) { window.applyDynamicColors(" + palette.toString() + "); }";
            webView.post(() -> webView.evaluateJavascript(js, null));
        } catch (Exception ignored) {
        }
    }

    private void injectSafeInsets() {
        final String js = String.format(
            java.util.Locale.US,
            "document.documentElement.style.setProperty('--safe-top','%.1fpx');document.documentElement.style.setProperty('--safe-bottom','%.1fpx');document.documentElement.style.setProperty('--kb-offset','%.1fpx');",
            safeTopDp, safeBottomDp, kbOffsetDp
        );
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    @SuppressWarnings("deprecation")
    private void enableEdgeToEdge() {
        try {
            Window window = getWindow();
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
            if (Build.VERSION.SDK_INT >= 29) {
                window.setNavigationBarContrastEnforced(false);
                window.setStatusBarContrastEnforced(false);
            }
            if (Build.VERSION.SDK_INT >= 30) {
                window.setDecorFitsSystemWindows(false);
            } else {
                View decor = window.getDecorView();
                decor.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                );
            }
        } catch (Throwable ignored) {
        }
    }

    @SuppressWarnings("deprecation")
    private void applySystemBarTheme(boolean isDark) {
        try {
            Window window = getWindow();
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);

            if (Build.VERSION.SDK_INT >= 30) {
                WindowInsetsController controller = window.getInsetsController();
                if (controller != null) {
                    // Status bar: dark icons in light mode, light icons in dark mode
                    controller.setSystemBarsAppearance(
                        isDark ? 0 : WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS,
                        WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    );
                    // Navigation pill: always light (white in light, gray in dark)
                    // — never set APPEARANCE_LIGHT_NAVIGATION_BARS
                    controller.setSystemBarsAppearance(
                        0,
                        WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                    );
                }
            } else {
                View decor = window.getDecorView();
                int flags = decor.getSystemUiVisibility();
                if (isDark) {
                    flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                } else {
                    flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                }
                // Never set SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR — pill stays light
                decor.setSystemUiVisibility(flags);
            }
        } catch (Throwable ignored) {
        }
    }

    private void requestNotifPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 101);
            }
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Price Drop Alerts",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Instant notifications when tracked product prices drop.");
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && pageLoaded) {
            webView.evaluateJavascript(
                "(function(){ return window.handleAndroidBack ? window.handleAndroidBack() : false; })()",
                value -> {
                    if ("true".equals(value)) return;
                    runOnUiThread(() -> {
                        if (webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            MainActivity.super.onBackPressed();
                        }
                    });
                }
            );
        } else if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PRICE_PICKER && pendingPickerCallbackId != null) {
            String cbId = pendingPickerCallbackId;
            pendingPickerCallbackId = null;
            JSONObject obj = new JSONObject();
            try {
                if (resultCode == RESULT_OK && data != null) {
                    if (data.hasExtra("price")) obj.put("price", data.getDoubleExtra("price", 0));
                    obj.put("title", data.getStringExtra("title"));
                    obj.put("image", data.getStringExtra("image"));
                    obj.put("url", data.getStringExtra("url"));
                } else {
                    obj.put("cancelled", true);
                }
            } catch (Exception ignored) {}
            final String jsonStr = JSONObject.quote(obj.toString());
            final String cbJson = JSONObject.quote(cbId);
            webView.post(() -> webView.evaluateJavascript(
                "if (window.__onNativeFetch) { window.__onNativeFetch(" + cbJson + ", JSON.parse(" + jsonStr + ")); }",
                null
            ));
        }
    }

    private boolean isSystemDarkMode() {
        int nightMode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return nightMode == Configuration.UI_MODE_NIGHT_YES;
    }

    private void injectSystemTheme(boolean isDark) {
        if (webView == null) return;
        webView.post(() -> webView.evaluateJavascript(
            "if (window.setSystemTheme) { window.setSystemTheme(" + isDark + "); }",
            null
        ));
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        boolean isDark = (newConfig.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        if (pageLoaded) {
            injectSystemTheme(isDark);
            injectDynamicColors();
        }
    }

    public class AndroidBridge {
        @JavascriptInterface
        public boolean isSystemDark() {
            return isSystemDarkMode();
        }

        @JavascriptInterface
        public void setTheme(boolean isDark) {
            setThemeMode(isDark, false);
        }

        @JavascriptInterface
        public void setThemeMode(boolean isDark, boolean isAmoled) {
            runOnUiThread(() -> {
                applySystemBarTheme(isDark);
                if (webView != null) {
                    String bg = isAmoled ? "#000000" : (isDark ? "#0E0E14" : "#FAF7FF");
                    webView.setBackgroundColor(Color.parseColor(bg));
                }
            });
        }

        @JavascriptInterface
        public void openPricePicker(String url, String callbackId) {
            pendingPickerCallbackId = callbackId;
            runOnUiThread(() -> {
                Intent i = new Intent(MainActivity.this, PricePickerActivity.class);
                i.putExtra("url", url);
                startActivityForResult(i, REQ_PRICE_PICKER);
            });
        }

        @JavascriptInterface
        public void downloadAndInstallUpdate(final String apkUrl) {
            new Thread(() -> {
                try {
                    java.net.URL u = new java.net.URL(apkUrl);
                    java.net.HttpURLConnection conn = (java.net.HttpURLConnection) u.openConnection();
                    conn.setInstanceFollowRedirects(true);
                    conn.setConnectTimeout(12000);
                    conn.setReadTimeout(20000);
                    int total = conn.getContentLength();
                    java.io.File outFile = new java.io.File(getCacheDir(), "PricePulse-update.apk");
                    try (java.io.InputStream is = conn.getInputStream();
                         java.io.FileOutputStream fos = new java.io.FileOutputStream(outFile)) {
                        byte[] buf = new byte[8192];
                        int read;
                        long downloaded = 0;
                        int lastPct = -1;
                        while ((read = is.read(buf)) != -1) {
                            fos.write(buf, 0, read);
                            downloaded += read;
                            if (total > 0) {
                                int pct = (int) ((downloaded * 100) / total);
                                if (pct != lastPct && (pct % 10 == 0 || pct == 100)) {
                                    lastPct = pct;
                                    final int p = pct;
                                    webView.post(() -> webView.evaluateJavascript(
                                        "if (window.__onUpdateProgress) window.__onUpdateProgress(" + p + ");", null
                                    ));
                                }
                            }
                        }
                    }
                    runOnUiThread(() -> {
                        Uri apkUri = Uri.parse("content://com.pricepulse.app.apkprovider/update.apk");
                        Intent install = new Intent(Intent.ACTION_VIEW);
                        install.setDataAndType(apkUri, "application/vnd.android.package-archive");
                        install.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(install);
                        webView.evaluateJavascript("if (window.__onUpdateReady) window.__onUpdateReady();", null);
                    });
                } catch (Exception e) {
                    webView.post(() -> webView.evaluateJavascript(
                        "if (window.__onUpdateError) window.__onUpdateError();", null
                    ));
                }
            }).start();
        }

        @JavascriptInterface
        public void syncWatchlist(String json) {
            try {
                getSharedPreferences("pricepulse_bg", MODE_PRIVATE)
                    .edit()
                    .putString("watchlist_json", json)
                    .apply();
                android.app.job.JobScheduler js = getSystemService(android.app.job.JobScheduler.class);
                if (js != null && js.getPendingJob(901) == null) {
                    android.content.ComponentName cn = new android.content.ComponentName(MainActivity.this, PriceCheckJobService.class);
                    android.app.job.JobInfo info = new android.app.job.JobInfo.Builder(901, cn)
                        .setRequiredNetworkType(android.app.job.JobInfo.NETWORK_TYPE_ANY)
                        .setPeriodic(2 * 60 * 60 * 1000L)
                        .setPersisted(true)
                        .build();
                    js.schedule(info);
                }
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void fetchPrice(final String urlStr, final String callbackId) {
            new Thread(() -> {
                JSONObject result = new JSONObject();
                try {
                    String currentUrl = urlStr;
                    java.net.HttpURLConnection conn = null;
                    for (int i = 0; i < 6; i++) {
                        java.net.URL u = new java.net.URL(currentUrl);
                        conn = (java.net.HttpURLConnection) u.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(10000);
                        conn.setReadTimeout(12000);
                        conn.setRequestProperty("User-Agent",
                            "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36");
                        conn.setRequestProperty("Accept-Language", "en-IN,en-US;q=0.9,en;q=0.8");
                        conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
                        conn.setRequestProperty("Accept-Encoding", "gzip");
                        int code = conn.getResponseCode();
                        if (code >= 300 && code < 400) {
                            String loc = conn.getHeaderField("Location");
                            if (loc == null) break;
                            currentUrl = new java.net.URL(u, loc).toString();
                            continue;
                        }
                        break;
                    }

                    if (conn != null && conn.getResponseCode() == 200) {
                        java.io.InputStream is = conn.getInputStream();
                        if ("gzip".equalsIgnoreCase(conn.getContentEncoding())) {
                            is = new java.util.zip.GZIPInputStream(is);
                        }
                        java.io.BufferedReader br = new java.io.BufferedReader(new java.io.InputStreamReader(is, "UTF-8"));
                        StringBuilder sb = new StringBuilder();
                        String line;
                        int maxChars = 450000;
                        while ((line = br.readLine()) != null && sb.length() < maxChars) {
                            sb.append(line).append('\n');
                        }
                        br.close();
                        String html = sb.toString();

                        Double price = null;
                        String[] pricePatterns = new String[] {
                            "\"priceAmount\"\\s*:\\s*\"?([0-9,.]+)\"?",
                            "\"price\"\\s*:\\s*\"?([0-9,.]+)\"?",
                            "class=[\"'][^\"']*a-price-whole[^\"']*[\"'][^>]*>([^<]+)<",
                            "class=[\"'][^\"']*a-offscreen[^\"']*[\"'][^>]*>[₹$€£\\s]*([0-9,.]+)<",
                            "class=[\"'][^\"']*(?:Nx9bqj|_30jeq3)[^\"']*[\"'][^>]*>[₹$€£\\s]*([0-9,.]+)<",
                            "(?:product:price:amount|og:price:amount)[\"'][^>]+content=[\"']([0-9,.]+)[\"']"
                        };
                        for (String pat : pricePatterns) {
                            Matcher pm = Pattern.compile(pat, Pattern.CASE_INSENSITIVE).matcher(html);
                            if (pm.find()) {
                                String cleaned = pm.group(1).replaceAll("[,\\s]", "");
                                try {
                                    double v = Double.parseDouble(cleaned);
                                    if (v > 0) {
                                        price = v;
                                        break;
                                    }
                                } catch (NumberFormatException ignored) {}
                            }
                        }
                        if (price != null) result.put("price", price);

                        Matcher tm = Pattern.compile("id=[\"']productTitle[\"'][^>]*>([^<]+)<", Pattern.CASE_INSENSITIVE).matcher(html);
                        if (!tm.find()) {
                            tm = Pattern.compile("property=[\"']og:title[\"'][^>]+content=[\"']([^\"']+)[\"']", Pattern.CASE_INSENSITIVE).matcher(html);
                        }
                        if (!tm.find()) {
                            tm = Pattern.compile("<title[^>]*>([^<]+)</title>", Pattern.CASE_INSENSITIVE).matcher(html);
                        }
                        if (tm.find()) {
                            result.put("title", tm.group(1).trim());
                        }

                        Matcher im = Pattern.compile("data-old-hires=[\"'](https://[^\"']+)[\"']", Pattern.CASE_INSENSITIVE).matcher(html);
                        if (!im.find()) {
                            im = Pattern.compile("\"hiRes\"\\s*:\\s*\"(https://[^\"]+)\"", Pattern.CASE_INSENSITIVE).matcher(html);
                        }
                        if (!im.find()) {
                            im = Pattern.compile("id=[\"']landingImage[\"'][^>]+src=[\"'](https://[^\"']+)[\"']", Pattern.CASE_INSENSITIVE).matcher(html);
                        }
                        if (!im.find()) {
                            im = Pattern.compile("(?:og:image|twitter:image)[\"'][^>]+content=[\"'](https?://[^\"']+)[\"']", Pattern.CASE_INSENSITIVE).matcher(html);
                        }
                        if (im.find()) {
                            result.put("image", im.group(1));
                        }
                    } else if (conn != null) {
                        result.put("httpStatus", conn.getResponseCode());
                    }
                } catch (Exception e) {
                    try { result.put("error", e.getMessage()); } catch (Exception ignored) {}
                }

                if (!result.has("price") || !result.has("image")) {
                    fetchWithHiddenWebView(urlStr, callbackId, result);
                    return;
                }

                final String jsonStr = JSONObject.quote(result.toString());
                final String cbJson = JSONObject.quote(callbackId);
                webView.post(() -> webView.evaluateJavascript(
                    "if (window.__onNativeFetch) { window.__onNativeFetch(" + cbJson + ", JSON.parse(" + jsonStr + ")); }",
                    null
                ));
            }).start();
        }

        @SuppressLint("SetJavaScriptEnabled")
        private void fetchWithHiddenWebView(final String urlStr, final String callbackId, final JSONObject partial) {
            runOnUiThread(() -> {
                final WebView hidden = new WebView(MainActivity.this);
                final boolean[] done = { false };
                WebSettings ws = hidden.getSettings();
                ws.setJavaScriptEnabled(true);
                ws.setDomStorageEnabled(true);
                ws.setLoadsImagesAutomatically(true);

                final Runnable finishFallback = () -> {
                    if (done[0]) return;
                    done[0] = true;
                    try { hidden.stopLoading(); hidden.destroy(); } catch (Throwable ignored) {}
                    final String jsonStr = JSONObject.quote(partial.toString());
                    final String cbJson = JSONObject.quote(callbackId);
                    webView.evaluateJavascript(
                        "if (window.__onNativeFetch) { window.__onNativeFetch(" + cbJson + ", JSON.parse(" + jsonStr + ")); }",
                        null
                    );
                };

                webView.postDelayed(finishFallback, 11000);

                hidden.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (done[0]) return;
                        String extractJs = "(function(){" +
                            "var tEl=document.querySelector('#productTitle,#title,h1,.VU-ZEz,.B_NuCI');" +
                            "var t=tEl?tEl.innerText.trim():document.title;" +
                            "var img='';" +
                            "var iEl=document.querySelector('#landingImage,#main-image,#imgBlkFront,.a-dynamic-image,.DByuf4,img[src*=\"media-amazon.com/images/I/\"],img[src*=\"flixcart.com/image/\"]');" +
                            "if(iEl){" +
                            "  img=iEl.getAttribute('data-old-hires')||iEl.getAttribute('data-src')||'';" +
                            "  if(!img&&iEl.getAttribute('data-a-dynamic-image')){try{var ks=Object.keys(JSON.parse(iEl.getAttribute('data-a-dynamic-image')));if(ks.length)img=ks[0];}catch(e){}}" +
                            "  if(!img)img=iEl.src||'';" +
                            "}" +
                            "if(!img){var og=document.querySelector('meta[property=\"og:image\"]');if(og)img=og.content||'';}" +
                            "var pEl=document.querySelector('.a-price .a-offscreen,.a-price-whole,.Nx9bqj,._30jeq3,[itemprop=\"price\"]');" +
                            "var pTxt=pEl?(pEl.innerText||pEl.getAttribute('content')||''):'';" +
                            "var m=pTxt.replace(/[,\\s]/g,'').match(/\\d+(\\.\\d{1,2})?/);" +
                            "return JSON.stringify({price:m?parseFloat(m[0]):null,title:t||null,image:img||null});" +
                            "})()";
                        hidden.postDelayed(() -> {
                            if (done[0]) return;
                            hidden.evaluateJavascript(extractJs, val -> {
                                if (done[0]) return;
                                done[0] = true;
                                try {
                                    String unquoted = new org.json.JSONTokener(val).nextValue().toString();
                                    JSONObject domObj = new JSONObject(unquoted);
                                    if (!partial.has("price") && !domObj.isNull("price")) partial.put("price", domObj.getDouble("price"));
                                    if (!partial.has("title") && !domObj.isNull("title")) partial.put("title", domObj.getString("title"));
                                    if (!partial.has("image") && !domObj.isNull("image")) partial.put("image", domObj.getString("image"));
                                } catch (Exception ignored) {}
                                try { hidden.destroy(); } catch (Throwable ignored) {}
                                final String jsonStr = JSONObject.quote(partial.toString());
                                final String cbJson = JSONObject.quote(callbackId);
                                webView.evaluateJavascript(
                                    "if (window.__onNativeFetch) { window.__onNativeFetch(" + cbJson + ", JSON.parse(" + jsonStr + ")); }",
                                    null
                                );
                            });
                        }, 1200);
                    }
                });

                hidden.loadUrl(urlStr);
            });
        }

        @JavascriptInterface
        public void notify(String title, String body, String productId) {
            int notifId = (productId != null && !productId.isEmpty())
                ? (productId.hashCode() & 0x7fffffff)
                : (int) (System.currentTimeMillis() & 0x7fffffff);

            Intent viewIntent = new Intent(MainActivity.this, MainActivity.class);
            viewIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            viewIntent.putExtra("notif_action", "view");
            viewIntent.putExtra("product_id", productId != null ? productId : "");
            PendingIntent viewPi = PendingIntent.getActivity(
                MainActivity.this,
                notifId + 1,
                viewIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Intent ignoreIntent = new Intent(MainActivity.this, NotificationActionReceiver.class);
            ignoreIntent.putExtra("notif_id", notifId);
            ignoreIntent.putExtra("notif_action", "ignore");
            PendingIntent ignorePi = PendingIntent.getBroadcast(
                MainActivity.this,
                notifId + 2,
                ignoreIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Intent muteIntent = new Intent(MainActivity.this, NotificationActionReceiver.class);
            muteIntent.putExtra("notif_id", notifId);
            muteIntent.putExtra("notif_action", "mute");
            muteIntent.putExtra("product_id", productId != null ? productId : "");
            PendingIntent mutePi = PendingIntent.getBroadcast(
                MainActivity.this,
                notifId + 3,
                muteIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(MainActivity.this, CHANNEL_ID)
                : new Notification.Builder(MainActivity.this);

            Notification notif = builder
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(viewPi)
                .addAction(new Notification.Action.Builder(null, "View", viewPi).build())
                .addAction(new Notification.Action.Builder(null, "Ignore", ignorePi).build())
                .addAction(new Notification.Action.Builder(null, "Mute", mutePi).build())
                .setAutoCancel(true)
                .build();

            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.notify(notifId, notif);
            }
        }
    }
}
