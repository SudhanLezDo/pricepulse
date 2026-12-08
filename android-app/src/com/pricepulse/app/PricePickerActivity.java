package com.pricepulse.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public class PricePickerActivity extends Activity {
    private WebView webView;
    private ProgressBar progressBar;
    private TextView priceValueText;
    private TextView priceHintText;
    private Button btnAuto;
    private Button btnManual;
    private Button btnContinue;

    private final List<Double> detectedPrices = new ArrayList<>();
    private int selectedPriceIndex = 0;
    private String detectedTitle = "";
    private String detectedImage = "";
    private String currentUrl = "";
    private boolean manualMode = false;

    private int dp(int v) {
        return (int) TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()
        );
    }

    private GradientDrawable roundedBg(int color, int radiusDp) {
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(color);
        gd.setCornerRadius(dp(radiusDp));
        return gd;
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        currentUrl = getIntent().getStringExtra("url");
        if (currentUrl == null) currentUrl = "https://www.amazon.in";

        getWindow().setStatusBarColor(Color.parseColor("#0E0E14"));
        getWindow().setNavigationBarColor(Color.parseColor("#1D1D2A"));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#0E0E14"));

        // Top Bar
        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setPadding(dp(12), dp(12), dp(12), dp(10));
        topBar.setBackgroundColor(Color.parseColor("#0E0E14"));

        Button backBtn = new Button(this);
        backBtn.setText("←");
        backBtn.setTextColor(Color.WHITE);
        backBtn.setTextSize(18);
        backBtn.setBackground(roundedBg(Color.parseColor("#1D1D2A"), 14));
        LinearLayout.LayoutParams backLp = new LinearLayout.LayoutParams(dp(42), dp(42));
        topBar.addView(backBtn, backLp);
        backBtn.setOnClickListener(v -> {
            setResult(RESULT_CANCELED);
            finish();
        });

        LinearLayout titleCol = new LinearLayout(this);
        titleCol.setOrientation(LinearLayout.VERTICAL);
        titleCol.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        titleCol.setPadding(dp(8), 0, dp(8), 0);

        TextView headerTitle = new TextView(this);
        headerTitle.setText("SELECT PRICE");
        headerTitle.setTextColor(Color.WHITE);
        headerTitle.setTextSize(13);
        headerTitle.setGravity(Gravity.CENTER);
        titleCol.addView(headerTitle);

        TextView domainSub = new TextView(this);
        domainSub.setText(currentUrl);
        domainSub.setTextColor(Color.parseColor("#A9A6BE"));
        domainSub.setTextSize(11);
        domainSub.setSingleLine(true);
        domainSub.setEllipsize(TextUtils.TruncateAt.END);
        domainSub.setGravity(Gravity.CENTER);
        titleCol.addView(domainSub);

        topBar.addView(titleCol, titleLp);

        Button rescanBtn = new Button(this);
        rescanBtn.setText("Rescan");
        rescanBtn.setTextColor(Color.parseColor("#EAE3FF"));
        rescanBtn.setTextSize(12);
        rescanBtn.setAllCaps(false);
        rescanBtn.setBackground(roundedBg(Color.parseColor("#4934A0"), 14));
        rescanBtn.setPadding(dp(12), 0, dp(12), 0);
        LinearLayout.LayoutParams rescanLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(40));
        topBar.addView(rescanBtn, rescanLp);
        rescanBtn.setOnClickListener(v -> runDomScan());

        root.addView(topBar);

        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int topInset = 0;
            int bottomInset = 0;
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets sys = insets.getInsets(android.view.WindowInsets.Type.systemBars());
                topInset = sys.top;
                bottomInset = sys.bottom;
            } else {
                topInset = insets.getSystemWindowInsetTop();
                bottomInset = insets.getSystemWindowInsetBottom();
            }
            topBar.setPadding(dp(12), dp(10) + topInset, dp(12), dp(10));
            return insets;
        });

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setIndeterminate(true);
        progressBar.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));
        root.addView(progressBar);

        // WebView Container
        FrameLayout webWrap = new FrameLayout(this);
        LinearLayout.LayoutParams webWrapLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
        webView = new WebView(this);
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setLoadsImagesAutomatically(true);
        ws.setUserAgentString("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36");
        webView.addJavascriptInterface(new PickerBridge(), "PickerBridge");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                currentUrl = url;
                domainSub.setText(url);
                progressBar.setVisibility(View.GONE);
                webView.postDelayed(() -> runDomScan(), 1100);
                webView.postDelayed(() -> {
                    if (detectedPrices.isEmpty()) runDomScan();
                }, 2800);
            }
        });
        webWrap.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(webWrap, webWrapLp);

        // Bottom Picker Sheet
        LinearLayout sheet = new LinearLayout(this);
        sheet.setOrientation(LinearLayout.VERTICAL);
        sheet.setBackground(roundedBg(Color.parseColor("#1D1D2A"), 24));
        sheet.setPadding(dp(16), dp(14), dp(16), dp(18));

        sheet.setOnApplyWindowInsetsListener((v, insets) -> {
            int bottomInset = android.os.Build.VERSION.SDK_INT >= 30
                ? insets.getInsets(android.view.WindowInsets.Type.systemBars()).bottom
                : insets.getSystemWindowInsetBottom();
            sheet.setPadding(dp(16), dp(14), dp(16), dp(16) + bottomInset);
            return insets;
        });

        // Segmented Automatic / Manual
        LinearLayout modeRow = new LinearLayout(this);
        modeRow.setOrientation(LinearLayout.HORIZONTAL);
        modeRow.setBackground(roundedBg(Color.parseColor("#161620"), 14));
        modeRow.setPadding(dp(4), dp(4), dp(4), dp(4));
        LinearLayout.LayoutParams modeLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        modeLp.bottomMargin = dp(12);

        btnAuto = new Button(this);
        btnAuto.setText("AUTOMATIC");
        btnAuto.setTextSize(12);
        btnAuto.setTextColor(Color.parseColor("#2D1878"));
        btnAuto.setBackground(roundedBg(Color.parseColor("#C8BFFF"), 11));
        modeRow.addView(btnAuto, new LinearLayout.LayoutParams(0, dp(38), 1f));

        btnManual = new Button(this);
        btnManual.setText("MANUAL");
        btnManual.setTextSize(12);
        btnManual.setTextColor(Color.parseColor("#A9A6BE"));
        btnManual.setBackgroundColor(Color.TRANSPARENT);
        modeRow.addView(btnManual, new LinearLayout.LayoutParams(0, dp(38), 1f));

        sheet.addView(modeRow, modeLp);

        // Selected Price Card
        LinearLayout priceBox = new LinearLayout(this);
        priceBox.setOrientation(LinearLayout.VERTICAL);
        priceBox.setBackground(roundedBg(Color.parseColor("#133A2C"), 16));
        priceBox.setPadding(dp(14), dp(12), dp(14), dp(12));
        LinearLayout.LayoutParams priceBoxLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        priceBoxLp.bottomMargin = dp(12);

        priceValueText = new TextView(this);
        priceValueText.setText("Scanning page for price…");
        priceValueText.setTextColor(Color.parseColor("#34D399"));
        priceValueText.setTextSize(20);
        priceBox.addView(priceValueText);

        priceHintText = new TextView(this);
        priceHintText.setText("Tap here to cycle detected prices");
        priceHintText.setTextColor(Color.parseColor("#A7F3D0"));
        priceHintText.setTextSize(11.5f);
        priceBox.addView(priceHintText);

        priceBox.setOnClickListener(v -> {
            if (detectedPrices.size() > 1) {
                selectedPriceIndex = (selectedPriceIndex + 1) % detectedPrices.size();
                updatePriceDisplay();
            }
        });
        sheet.addView(priceBox, priceBoxLp);

        btnContinue = new Button(this);
        btnContinue.setText("CONTINUE");
        btnContinue.setTextColor(Color.parseColor("#06281E"));
        btnContinue.setTextSize(14);
        btnContinue.setBackground(roundedBg(Color.parseColor("#34D399"), 999));
        btnContinue.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48)));
        btnContinue.setOnClickListener(v -> finishWithSelection());
        sheet.addView(btnContinue);

        root.addView(sheet);
        setContentView(root);

        btnAuto.setOnClickListener(v -> {
            manualMode = false;
            btnAuto.setBackground(roundedBg(Color.parseColor("#C8BFFF"), 11));
            btnAuto.setTextColor(Color.parseColor("#2D1878"));
            btnManual.setBackgroundColor(Color.TRANSPARENT);
            btnManual.setTextColor(Color.parseColor("#A9A6BE"));
            runDomScan();
        });

        btnManual.setOnClickListener(v -> {
            manualMode = true;
            btnManual.setBackground(roundedBg(Color.parseColor("#C8BFFF"), 11));
            btnManual.setTextColor(Color.parseColor("#2D1878"));
            btnAuto.setBackgroundColor(Color.TRANSPARENT);
            btnAuto.setTextColor(Color.parseColor("#A9A6BE"));
            priceHintText.setText("Tap any price directly on the webpage above!");
            enableManualTap();
        });

        webView.loadUrl(currentUrl);
    }

    private void runDomScan() {
        String js = "(function(){" +
            "var tEl=document.querySelector('#productTitle,#title,h1,.VU-ZEz,.B_NuCI,.pdp-title,.pdp-name,[data-testid=\"product-name\"]');" +
            "var title=tEl?tEl.innerText.trim():document.title;" +
            "var img='';" +
            "var iEl=document.querySelector('#landingImage,#main-image,#imgBlkFront,.a-dynamic-image,.DByuf4,.image-grid-image,img[src*=\"media-amazon.com/images/I/\"],img[src*=\"flixcart.com/image/\"],img[src*=\"images.meesho.com/\"],img[src*=\"assets.myntassets.com/\"]');" +
            "if(iEl){" +
            "  img=iEl.getAttribute('data-old-hires')||iEl.getAttribute('data-src')||'';" +
            "  if(!img&&iEl.getAttribute('data-a-dynamic-image')){try{var ks=Object.keys(JSON.parse(iEl.getAttribute('data-a-dynamic-image')));if(ks.length)img=ks[0];}catch(e){}}" +
            "  if(!img)img=iEl.src||'';" +
            "}" +
            "if(!img){var og=document.querySelector('meta[property=\"og:image\"]');if(og)img=og.content||'';}" +
            "var map={};" +
            "function addCand(v,score){if(v>10&&v<10000000&&(!map[v]||map[v]<score))map[v]=score;}" +
            "document.querySelectorAll('script[type=\"application/ld+json\"]').forEach(function(s){" +
            "  try{var d=JSON.parse(s.textContent||'{}');var arr=Array.isArray(d)?d:(d['@graph']||[d]);" +
            "    arr.forEach(function(it){if(!it)return;var off=it.offers?(Array.isArray(it.offers)?it.offers[0]:it.offers):null;" +
            "      if(off){var pv=parseFloat(String(off.price||off.lowPrice||'').replace(/[,\\s]/g,''));if(pv>10)addCand(pv,125);}" +
            "    });}catch(e){}" +
            "});" +
            "var sels=[" +
            "  {q:'.priceToPay .a-offscreen',w:130},{q:'.priceToPay .a-price-whole',w:125},{q:'.apexPriceToPay .a-offscreen',w:120}," +
            "  {q:'.pdp-price strong',w:125},{q:'.pdp-discount-container .pdp-price',w:115}," +
            "  {q:'.Nx9bqj.CxhGGd',w:125},{q:'.Nx9bqj',w:110},{q:'._30jeq3._16Jk6d',w:115},{q:'._30jeq3',w:105}," +
            "  {q:'[data-testid=\"price\"]',w:115},{q:'h4[class*=\"Price\"]',w:110},{q:'[itemprop=\"price\"]',w:95}," +
            "  {q:'.a-price:not([data-a-strike=\"true\"]) .a-offscreen',w:85},{q:'.a-price:not([data-a-strike=\"true\"]) .a-price-whole',w:80}" +
            "];" +
            "sels.forEach(function(item){" +
            "  document.querySelectorAll(item.q).forEach(function(el){" +
            "    if(el.closest('.basisPrice,.a-text-strike,[data-a-strike=\"true\"],s,del,#emi_feature_div,#inemi_feature_div'))return;" +
            "    var pBox=el.closest('div,span,p');" +
            "    var ctx=pBox?(pBox.innerText||'').toLowerCase():'';" +
            "    if(/\\bemi\\b|per month|\\/mo|exchange|cashback/.test(ctx))return;" +
            "    var st=window.getComputedStyle(el);" +
            "    if(st&&st.textDecorationLine&&st.textDecorationLine.indexOf('line-through')!==-1)return;" +
            "    var txt=(el.innerText||el.getAttribute('content')||'').replace(/[,\\s]/g,'');" +
            "    var m=txt.match(/\\d+(\\.\\d{1,2})?/);" +
            "    if(m){var fs=st?parseFloat(st.fontSize)||14:14;addCand(parseFloat(m[0]),item.w+fs);}" +
            "  });" +
            "});" +
            "document.querySelectorAll('div,span,p,strong,h1,h2,h3,h4,b').forEach(function(el){" +
            "  if(el.children.length>1)return;" +
            "  var raw=(el.innerText||'').trim();" +
            "  if(!raw||raw.length>22)return;" +
            "  if(!/^[₹$€£]\\s?[\\d,]+(\\.\\d{1,2})?$/.test(raw))return;" +
            "  if(el.closest('s,del,.a-text-strike,[data-a-strike=\"true\"]'))return;" +
            "  var st=window.getComputedStyle(el);" +
            "  if(!st||st.display==='none'||st.visibility==='hidden')return;" +
            "  if(st.textDecorationLine&&st.textDecorationLine.indexOf('line-through')!==-1)return;" +
            "  var rect=el.getBoundingClientRect();" +
            "  if(rect.width===0||rect.height===0||rect.top<40||rect.top>1200)return;" +
            "  var pBox=el.parentElement;" +
            "  var ctx=pBox?(pBox.innerText||'').toLowerCase():'';" +
            "  if(/\\bemi\\b|per month|\\/mo|save\\s|off\\b|cashback|shipping|delivery|mrp/.test(ctx))return;" +
            "  var v=parseFloat(raw.replace(/[^0-9.]/g,''));" +
            "  var fs=parseFloat(st.fontSize)||14;" +
            "  addCand(v,60+fs*2-(rect.top/60));" +
            "});" +
            "var found=Object.keys(map).map(function(k){return{v:parseFloat(k),s:map[k]};})" +
            "  .sort(function(a,b){return b.s-a.s;}).map(function(x){return x.v;});" +
            "return JSON.stringify({prices:found.slice(0,6),title:title||'',image:img||''});" +
            "})()";

        webView.evaluateJavascript(js, val -> {
            try {
                String unquoted = new org.json.JSONTokener(val).nextValue().toString();
                JSONObject obj = new JSONObject(unquoted);
                detectedTitle = obj.optString("title", "");
                detectedImage = obj.optString("image", "");
                JSONArray arr = obj.optJSONArray("prices");
                detectedPrices.clear();
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        detectedPrices.add(arr.getDouble(i));
                    }
                }
                selectedPriceIndex = 0;
                updatePriceDisplay();
            } catch (Exception e) {
                priceValueText.setText("Could not auto-detect price");
                priceHintText.setText("Switch to MANUAL and tap the price on the page");
            }
        });
    }

    private void enableManualTap() {
        String js = "(function(){" +
            "if(window.__ppTapBound)return;window.__ppTapBound=true;" +
            "document.addEventListener('click',function(e){" +
            "  var txt=(e.target.innerText||'').replace(/[,\\s]/g,'');" +
            "  var m=txt.match(/\\d+(\\.\\d{1,2})?/);" +
            "  if(m){e.preventDefault();e.stopPropagation();PickerBridge.onManualPrice(parseFloat(m[0]));}" +
            "},true);" +
            "})()";
        webView.evaluateJavascript(js, null);
    }

    private void updatePriceDisplay() {
        if (detectedPrices.isEmpty()) {
            priceValueText.setText("No price detected yet");
            priceHintText.setText("Tap Rescan or switch to MANUAL");
            return;
        }
        double p = detectedPrices.get(selectedPriceIndex);
        java.text.NumberFormat nf = java.text.NumberFormat.getNumberInstance(new java.util.Locale("en", "IN"));
        nf.setMaximumFractionDigits(2);
        priceValueText.setText("₹" + nf.format(p));
        if (detectedPrices.size() > 1) {
            priceHintText.setText("Likely price (" + (selectedPriceIndex + 1) + "/" + detectedPrices.size() + ") · Tap to pick another");
        } else {
            priceHintText.setText("Confirmed from live page · Tap Continue");
        }
    }

    private void finishWithSelection() {
        Intent res = new Intent();
        if (!detectedPrices.isEmpty()) {
            res.putExtra("price", detectedPrices.get(selectedPriceIndex));
        }
        res.putExtra("title", detectedTitle);
        res.putExtra("image", detectedImage);
        res.putExtra("url", currentUrl);
        setResult(RESULT_OK, res);
        finish();
    }

    public class PickerBridge {
        @JavascriptInterface
        public void onManualPrice(double val) {
            runOnUiThread(() -> {
                detectedPrices.clear();
                detectedPrices.add(val);
                selectedPriceIndex = 0;
                updatePriceDisplay();
            });
        }
    }
}
