package com.frostlink.client;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.VpnService;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONObject;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.MultiFormatWriter;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;
import java.util.EnumMap;
import java.util.Map;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

public final class MainActivity extends Activity {
    private static final int VPN_REQUEST = 7016;
    private WebView webView;
    private String pendingConfig;

    private final BroadcastReceiver vpnReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            String state = intent.getStringExtra("state");
            String detail = intent.getStringExtra("detail");
            if (webView == null) return;
            final boolean active = "connected".equals(state);
            final String safeDetail = JSONObject.quote(detail == null ? "" : detail);
            webView.post(() -> webView.evaluateJavascript("window.FrostLinkUI && window.FrostLinkUI.setConnected(" + active + ", " + safeDetail + ");", null));
        }
    };

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !url.startsWith("file:///android_asset/web/");
            }
        });
        webView.addJavascriptInterface(new FrostLinkBridge(this), "AndroidFrostLink");
        setContentView(webView);
        webView.loadUrl("file:///android_asset/web/index.html");
        IntentFilter filter = new IntentFilter(FrostVpnService.ACTION_STATE);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(vpnReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(vpnReceiver, filter);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == IntentIntegrator.REQUEST_CODE) {
            IntentResult result = IntentIntegrator.parseActivityResult(requestCode, resultCode, data);
            if (result != null && result.getContents() != null) {
                final String quoted = JSONObject.quote(result.getContents());
                if (webView != null) webView.post(() -> webView.evaluateJavascript("window.FrostLinkUI && window.FrostLinkUI.acceptQr(" + quoted + ");", null));
            } else {
                if (webView != null) webView.post(() -> webView.evaluateJavascript("window.FrostLinkUI && window.FrostLinkUI.showMessage('Сканирование отменено.');", null));
            }
            return;
        }
        if (requestCode != VPN_REQUEST) return;
        if (resultCode == RESULT_OK && pendingConfig != null) startVpnService(pendingConfig);
        else {
            pendingConfig = null;
            notifyUi(false, "Разрешение VPN не выдано.");
        }
    }

    private void requestAndStart(String config) {
        pendingConfig = config;
        Intent prepare = VpnService.prepare(this);
        if (prepare != null) startActivityForResult(prepare, VPN_REQUEST);
        else startVpnService(config);
    }

    private void startVpnService(String config) {
        Intent intent = new Intent(this, FrostVpnService.class);
        intent.setAction(FrostVpnService.ACTION_START);
        intent.putExtra(FrostVpnService.EXTRA_CONFIG, config);
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(intent);
        else startService(intent);
        pendingConfig = null;
    }

    private void notifyUi(boolean pending, String detail) {
        if (webView == null) return;
        String safe = JSONObject.quote(detail);
        webView.post(() -> webView.evaluateJavascript("window.FrostLinkUI && window.FrostLinkUI.setConnected(false, " + safe + ");", null));
    }

    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        try { unregisterReceiver(vpnReceiver); } catch (Exception ignored) { }
        if (webView != null) { webView.removeJavascriptInterface("AndroidFrostLink"); webView.destroy(); webView = null; }
        super.onDestroy();
    }

    private static String downloadText(String source) throws Exception {
        URL current = new URL(source);
        for (int redirects = 0; redirects <= 5; redirects++) {
            if (!"https".equalsIgnoreCase(current.getProtocol())) {
                throw new IllegalArgumentException("Для защиты данных подписки используй только HTTPS.");
            }
            HttpURLConnection c = (HttpURLConnection) current.openConnection();
            try {
                c.setConnectTimeout(15000);
                c.setReadTimeout(20000);
                c.setInstanceFollowRedirects(false);
                c.setRequestProperty("User-Agent", "FrostLink/0.6 Android");
                c.setRequestProperty("Accept", "text/plain, */*");
                int code = c.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String location = c.getHeaderField("Location");
                    if (location == null || location.trim().isEmpty()) throw new IllegalStateException("Сервер вернул пустое перенаправление.");
                    if (redirects == 5) throw new IllegalStateException("Слишком много перенаправлений подписки.");
                    current = new URL(current, location);
                    continue;
                }
                if (code < 200 || code >= 300) throw new IllegalStateException("HTTP " + code);
                try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (out.size() + n > 2 * 1024 * 1024) throw new IllegalStateException("Подписка больше 2 МБ.");
                        out.write(buf, 0, n);
                    }
                    return out.toString("UTF-8");
                }
            } finally {
                c.disconnect();
            }
        }
        throw new IllegalStateException("Не удалось загрузить подписку.");
    }

    private final class FrostLinkBridge {
        private final MainActivity activity;
        FrostLinkBridge(MainActivity activity) { this.activity = activity; }
        @JavascriptInterface public String getPlatform() { return "android"; }
        @JavascriptInterface public String getDeviceName() { return activity.getPackageManager().hasSystemFeature(PackageManager.FEATURE_LEANBACK) ? "Android TV" : "Android телефон/планшет"; }
        @JavascriptInterface public String getStatus() { return FrostVpnService.isRunning() ? "{\"connected\":true}" : "{\"connected\":false}"; }
        @JavascriptInterface public String connect(String config) {
            activity.runOnUiThread(() -> activity.requestAndStart(config));
            return "{\"ok\":true,\"pending\":true}";
        }
        @JavascriptInterface public String disconnect() {
            activity.runOnUiThread(() -> { Intent i = new Intent(activity, FrostVpnService.class); i.setAction(FrostVpnService.ACTION_STOP); activity.startService(i); });
            return "{\"ok\":true}";
        }
        @JavascriptInterface public String scanQr() {
            activity.runOnUiThread(() -> new IntentIntegrator(activity)
                    .setDesiredBarcodeFormats(IntentIntegrator.QR_CODE_TYPES)
                    .setPrompt("Наведите камеру на QR-код FrostLink на экране телевизора")
                    .setBeepEnabled(false)
                    .setOrientationLocked(false)
                    .initiateScan());
            return "{\"ok\":true,\"pending\":true}";
        }
        @JavascriptInterface public String makeQr(String payload) {
            try {
                if (payload == null || payload.length() > 1800) throw new IllegalArgumentException("Профиль слишком большой для QR-переноса.");
                Map<EncodeHintType, Object> hints = new EnumMap<>(EncodeHintType.class);
                hints.put(EncodeHintType.CHARACTER_SET, "UTF-8");
                hints.put(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.M);
                hints.put(EncodeHintType.MARGIN, 2);
                int size = 640;
                BitMatrix matrix = new MultiFormatWriter().encode(payload, BarcodeFormat.QR_CODE, size, size, hints);
                Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
                int[] pixels = new int[size * size];
                for (int y = 0; y < size; y++) for (int x = 0; x < size; x++) pixels[y * size + x] = matrix.get(x, y) ? Color.BLACK : Color.WHITE;
                bitmap.setPixels(pixels, 0, size, 0, 0, size, size);
                ByteArrayOutputStream imageBytes = new ByteArrayOutputStream();
                bitmap.compress(Bitmap.CompressFormat.PNG, 100, imageBytes);
                bitmap.recycle();
                return "data:image/png;base64," + Base64.encodeToString(imageBytes.toByteArray(), Base64.NO_WRAP);
            } catch (Exception e) {
                throw new RuntimeException(e.getMessage() == null ? "Не удалось создать QR-код." : e.getMessage());
            }
        }
        @JavascriptInterface public String importSubscription(String url) {
            try { return downloadText(url); }
            catch (Exception e) { throw new RuntimeException(e.getMessage()); }
        }
    }
}
