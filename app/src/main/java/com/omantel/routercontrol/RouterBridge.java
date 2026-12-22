package com.omantel.routercontrol;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.DhcpInfo;
import android.net.Uri;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Native Android bridge exposing local-network HTTP/cookie/LAN-scan/ping capabilities
 * to the bundled Arabic RTL WebView UI without browser CORS limitations.
 */
public class RouterBridge {
    private static final String PREFS_NAME = "omantel_router_prefs";
    private static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB cap per response

    private final Context context;
    private final WebView webView;
    private final SharedPreferences prefs;
    private final ExecutorService executor = Executors.newFixedThreadPool(6);
    private final ConcurrentHashMap<String, ConcurrentHashMap<String, String>> cookieJar = new ConcurrentHashMap<>();
    private final SSLSocketFactory localTrustSocketFactory;
    private final HostnameVerifier localHostnameVerifier;

    public RouterBridge(Context context, WebView webView) {
        this.context = context.getApplicationContext();
        this.webView = webView;
        this.prefs = this.context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        this.localTrustSocketFactory = createLocalTrustSocketFactory();
        this.localHostnameVerifier = (hostname, session) -> isPrivateLanHost(hostname);
    }

    private SSLSocketFactory createLocalTrustSocketFactory() {
        try {
            TrustManager[] trustAll = new TrustManager[]{
                new X509TrustManager() {
                    @Override
                    public void checkClientTrusted(X509Certificate[] chain, String authType) {}
                    @Override
                    public void checkServerTrusted(X509Certificate[] chain, String authType) {}
                    @Override
                    public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
                }
            };
            SSLContext sc = SSLContext.getInstance("TLS");
            sc.init(null, trustAll, new SecureRandom());
            return sc.getSocketFactory();
        } catch (Exception e) {
            return null;
        }
    }

    public static boolean isPrivateLanHost(String host) {
        if (host == null || host.isEmpty()) return false;
        String h = host.toLowerCase(Locale.US).trim();
        if (h.equals("localhost") || h.equals("hi.link") || h.equals("tplinkmodem.net")
                || h.equals("my.router") || h.endsWith(".local")) {
            return true;
        }
        String[] parts = h.split("\\.");
        if (parts.length == 4) {
            try {
                int a = Integer.parseInt(parts[0]);
                int b = Integer.parseInt(parts[1]);
                int c = Integer.parseInt(parts[2]);
                int d = Integer.parseInt(parts[3]);
                if (a < 0 || a > 255 || b < 0 || b > 255 || c < 0 || c > 255 || d < 0 || d > 255) {
                    return false;
                }
                if (a == 192 && b == 168) return true;
                if (a == 10) return true;
                if (a == 127) return true;
                if (a == 172 && b >= 16 && b <= 31) return true;
            } catch (NumberFormatException ignored) {
                return false;
            }
        }
        return false;
    }

    private void emitCallback(final String callbackName, final String reqId, final JSONObject payload) {
        final String encoded = Base64.encodeToString(
                payload.toString().getBytes(StandardCharsets.UTF_8),
                Base64.NO_WRAP
        );
        final String safeId = reqId.replace("'", "");
        webView.post(() -> {
            String js = "if (window." + callbackName + ") {" +
                    "try { var _b=atob('" + encoded + "'),_u=new Uint8Array(_b.length);" +
                    "for(var _i=0;_i<_b.length;_i++)_u[_i]=_b.charCodeAt(_i);" +
                    "var _s=new TextDecoder('utf-8').decode(_u);" +
                    "window." + callbackName + "('" + safeId + "', JSON.parse(_s)); } catch(_e) {} }";
            webView.evaluateJavascript(js, null);
        });
    }

    @JavascriptInterface
    public void httpRequest(
            final String reqId,
            final String method,
            final String urlStr,
            final String headersJson,
            final String body,
            final boolean trustLocalSelfSigned,
            final int timeoutMs
    ) {
        executor.execute(() -> {
            JSONObject result = doHttpRequest(method, urlStr, headersJson, body, trustLocalSelfSigned, timeoutMs);
            emitCallback("__nativeHttpCallback", reqId, result);
        });
    }

    private JSONObject doHttpRequest(
            String method,
            String urlStr,
            String headersJson,
            String body,
            boolean trustLocalSelfSigned,
            int timeoutMs
    ) {
        JSONObject res = new JSONObject();
        long start = System.currentTimeMillis();
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            String host = url.getHost();
            String protocol = url.getProtocol().toLowerCase(Locale.US);
            if (!protocol.equals("http") && !protocol.equals("https")) {
                res.put("ok", false);
                res.put("status", 0);
                res.put("error", "بروتوكول غير مدعوم: " + protocol);
                return res;
            }

            conn = (HttpURLConnection) url.openConnection();
            // Opt-in self-signed cert bypass applies STRICTLY to private RFC1918 LAN router hosts
            if (conn instanceof HttpsURLConnection && trustLocalSelfSigned && isPrivateLanHost(host)) {
                HttpsURLConnection https = (HttpsURLConnection) conn;
                if (localTrustSocketFactory != null) {
                    https.setSSLSocketFactory(localTrustSocketFactory);
                }
                https.setHostnameVerifier(localHostnameVerifier);
            }

            int effTimeout = Math.max(1000, Math.min(timeoutMs > 0 ? timeoutMs : 8000, 20000));
            conn.setConnectTimeout(effTimeout);
            conn.setReadTimeout(effTimeout);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestMethod(method != null ? method.toUpperCase(Locale.US) : "GET");
            conn.setUseCaches(false);
            conn.setRequestProperty("User-Agent", "OmantelRouterController/1.0 Android");
            conn.setRequestProperty("Accept", "*/*");

            // Inject stored session cookies for this host
            ConcurrentHashMap<String, String> hostCookies = cookieJar.get(host);
            if (hostCookies != null && !hostCookies.isEmpty()) {
                StringBuilder cookieBuilder = new StringBuilder();
                for (Map.Entry<String, String> entry : hostCookies.entrySet()) {
                    if (cookieBuilder.length() > 0) cookieBuilder.append("; ");
                    cookieBuilder.append(entry.getKey()).append("=").append(entry.getValue());
                }
                conn.setRequestProperty("Cookie", cookieBuilder.toString());
            }

            // Custom headers from JS driver
            if (headersJson != null && !headersJson.trim().isEmpty()) {
                JSONObject headers = new JSONObject(headersJson);
                Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    String v = headers.optString(k, "");
                    if (!v.isEmpty()) {
                        conn.setRequestProperty(k, v);
                    }
                }
            }

            // Request body for POST/PUT
            if (body != null && !body.isEmpty() && ("POST".equalsIgnoreCase(method) || "PUT".equalsIgnoreCase(method))) {
                conn.setDoOutput(true);
                byte[] outBytes = body.getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(outBytes.length);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(outBytes);
                    os.flush();
                }
            }

            int status = conn.getResponseCode();

            // Persist Set-Cookie headers per host
            JSONObject respHeaders = new JSONObject();
            Map<String, List<String>> rawHeaders = conn.getHeaderFields();
            if (rawHeaders != null) {
                for (Map.Entry<String, List<String>> entry : rawHeaders.entrySet()) {
                    String key = entry.getKey();
                    List<String> values = entry.getValue();
                    if (key == null || values == null || values.isEmpty()) continue;
                    String lowerKey = key.toLowerCase(Locale.US);
                    if ("set-cookie".equals(lowerKey)) {
                        ConcurrentHashMap<String, String> jar = cookieJar.computeIfAbsent(host, k -> new ConcurrentHashMap<>());
                        for (String sc : values) {
                            String pair = sc.split(";", 2)[0].trim();
                            int eq = pair.indexOf('=');
                            if (eq > 0) {
                                jar.put(pair.substring(0, eq).trim(), pair.substring(eq + 1).trim());
                            }
                        }
                    }
                    respHeaders.put(lowerKey, values.get(0));
                }
            }

            InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String respBody = "";
            if (is != null) {
                try (InputStream stream = is; ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[4096];
                    int read;
                    int total = 0;
                    while ((read = stream.read(buf)) != -1 && total < MAX_RESPONSE_BYTES) {
                        bos.write(buf, 0, read);
                        total += read;
                    }
                    respBody = bos.toString("UTF-8");
                }
            }

            res.put("ok", status >= 200 && status < 300);
            res.put("status", status);
            res.put("body", respBody);
            res.put("headers", respHeaders);
            res.put("durationMs", System.currentTimeMillis() - start);
        } catch (Exception e) {
            try {
                res.put("ok", false);
                res.put("status", 0);
                res.put("body", "");
                res.put("error", e.getClass().getSimpleName() + ": " + (e.getMessage() != null ? e.getMessage() : "Connection failed"));
                res.put("durationMs", System.currentTimeMillis() - start);
            } catch (Exception ignored) {}
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
        return res;
    }

    @JavascriptInterface
    public void clearCookiesForHost(String host) {
        if (host == null || host.isEmpty()) {
            cookieJar.clear();
        } else {
            cookieJar.remove(host);
        }
    }

    @JavascriptInterface
    public String getWifiInfo() {
        JSONObject info = new JSONObject();
        try {
            WifiManager wm = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
            if (wm != null && wm.isWifiEnabled()) {
                DhcpInfo dhcp = wm.getDhcpInfo();
                WifiInfo wi = wm.getConnectionInfo();
                info.put("enabled", true);
                if (dhcp != null) {
                    info.put("gatewayIp", intToIp(dhcp.gateway));
                    info.put("localIp", intToIp(dhcp.ipAddress));
                    info.put("dns1", intToIp(dhcp.dns1));
                    info.put("dns2", intToIp(dhcp.dns2));
                    info.put("netmask", intToIp(dhcp.netmask));
                }
                if (wi != null) {
                    info.put("rssi", wi.getRssi());
                    info.put("linkSpeedMbps", wi.getLinkSpeed());
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        info.put("frequencyMhz", wi.getFrequency());
                    }
                    String ssid = wi.getSSID();
                    if (ssid != null && ssid.startsWith("\"") && ssid.endsWith("\"") && ssid.length() > 2) {
                        ssid = ssid.substring(1, ssid.length() - 1);
                    }
                    info.put("ssid", ssid != null && !ssid.contains("unknown") ? ssid : "");
                }
            } else {
                info.put("enabled", false);
            }
        } catch (Exception e) {
            try {
                info.put("enabled", false);
                info.put("error", e.getMessage());
            } catch (Exception ignored) {}
        }
        return info.toString();
    }

    private String intToIp(int ip) {
        if (ip == 0) return "";
        return (ip & 0xFF) + "." +
                ((ip >> 8) & 0xFF) + "." +
                ((ip >> 16) & 0xFF) + "." +
                ((ip >> 24) & 0xFF);
    }

    @JavascriptInterface
    public void probeRouters(final String reqId, final String extraIpsJson) {
        executor.execute(() -> {
            JSONObject out = new JSONObject();
            JSONArray found = new JSONArray();
            Set<String> candidates = new LinkedHashSet<>();
            try {
                JSONObject wifi = new JSONObject(getWifiInfo());
                String gw = wifi.optString("gatewayIp", "");
                if (!gw.isEmpty() && !gw.equals("0.0.0.0")) {
                    candidates.add(gw);
                }
                if (extraIpsJson != null && !extraIpsJson.trim().isEmpty()) {
                    JSONArray arr = new JSONArray(extraIpsJson);
                    for (int i = 0; i < arr.length(); i++) {
                        String ip = arr.optString(i, "").trim();
                        if (!ip.isEmpty() && isPrivateLanHost(ip)) candidates.add(ip);
                    }
                }
                candidates.addAll(Arrays.asList(
                        "192.168.8.1", "192.168.0.1", "192.168.1.1",
                        "192.168.3.1", "192.168.100.1", "192.168.254.254"
                ));

                List<Future<JSONObject>> futures = new ArrayList<>();
                for (final String ip : candidates) {
                    futures.add(executor.submit(() -> fingerprintRouter(ip)));
                }
                for (Future<JSONObject> f : futures) {
                    try {
                        JSONObject r = f.get(4500, TimeUnit.MILLISECONDS);
                        if (r != null) found.put(r);
                    } catch (Exception ignored) {}
                }
                out.put("ok", true);
                out.put("routers", found);
                out.put("checkedCount", candidates.size());
            } catch (Exception e) {
                try {
                    out.put("ok", false);
                    out.put("error", e.getMessage());
                    out.put("routers", found);
                } catch (Exception ignored) {}
            }
            emitCallback("__nativeProbeCallback", reqId, out);
        });
    }

    private JSONObject fingerprintRouter(String ip) {
        try {
            // Fast TCP reachability probe on HTTP (80) or HTTPS (443)
            boolean httpOpen = isTcpPortOpen(ip, 80, 900);
            boolean httpsOpen = !httpOpen && isTcpPortOpen(ip, 443, 900);
            if (!httpOpen && !httpsOpen) return null;

            String scheme = httpsOpen ? "https" : "http";
            String baseUrl = scheme + "://" + ip;

            // 1. Probe Huawei HiLink XML endpoint
            JSONObject hw = doHttpRequest("GET", baseUrl + "/api/webserver/SesTokInfo", null, null, true, 1600);
            if (hw.optBoolean("ok") && hw.optString("body").contains("<SesInfo>")) {
                JSONObject item = new JSONObject();
                item.put("ip", ip);
                item.put("scheme", scheme);
                item.put("vendor", "huawei");
                item.put("label", "Huawei 5G/4G CPE (HiLink API)");
                return item;
            }

            // 2. Probe ZTE goform endpoint
            JSONObject zte = doHttpRequest("GET", baseUrl + "/goform/goform_get_cmd_process?isTest=false&cmd=Language,wa_inner_version", null, null, true, 1600);
            if (zte.optBoolean("ok") && zte.optString("body").contains("wa_inner_version")) {
                JSONObject item = new JSONObject();
                item.put("ip", ip);
                item.put("scheme", scheme);
                item.put("vendor", "zte");
                item.put("label", "ZTE 5G/4G CPE (goform API)");
                return item;
            }

            // 3. Probe Nokia FastMile radio status endpoint
            JSONObject nokia = doHttpRequest("GET", baseUrl + "/fastmile_radio_status_web_app.cgi", null, null, true, 1600);
            if (nokia.optInt("status") == 200 && (nokia.optString("body").contains("cell_LTE") || nokia.optString("body").contains("cell_5G"))) {
                JSONObject item = new JSONObject();
                item.put("ip", ip);
                item.put("scheme", scheme);
                item.put("vendor", "nokia");
                item.put("label", "Nokia FastMile 5G/4G Gateway");
                return item;
            }

            // 4. Fallback root HTML marker detection
            JSONObject root = doHttpRequest("GET", baseUrl + "/", null, null, true, 1600);
            String body = root.optString("body", "").toLowerCase(Locale.US);
            String vendor = "generic";
            String label = "راوتر محلي (" + ip + ")";
            if (body.contains("huawei") || body.contains("hilink")) {
                vendor = "huawei";
                label = "Huawei CPE (" + ip + ")";
            } else if (body.contains("zte") || body.contains("mc801") || body.contains("mc888")) {
                vendor = "zte";
                label = "ZTE CPE (" + ip + ")";
            } else if (body.contains("nokia") || body.contains("fastmile")) {
                vendor = "nokia";
                label = "Nokia FastMile (" + ip + ")";
            } else if (body.contains("greenpacket") || body.contains("d5h")) {
                vendor = "generic";
                label = "GreenPacket 5G (" + ip + ")";
            } else if (body.contains("tp-link") || body.contains("archer")) {
                vendor = "generic";
                label = "TP-Link 5G/LTE (" + ip + ")";
            }
            JSONObject item = new JSONObject();
            item.put("ip", ip);
            item.put("scheme", scheme);
            item.put("vendor", vendor);
            item.put("label", label);
            return item;
        } catch (Exception ignored) {
            return null;
        }
    }

    private boolean isTcpPortOpen(String host, int port, int timeoutMs) {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(host, port), timeoutMs);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    @JavascriptInterface
    public void tcpPing(final String reqId, final String host, final int port, final int count) {
        executor.execute(() -> {
            JSONObject out = new JSONObject();
            JSONArray samples = new JSONArray();
            int safeCount = Math.max(1, Math.min(count, 10));
            int safePort = port > 0 && port <= 65535 ? port : 80;
            int success = 0;
            double sum = 0;
            double min = Double.MAX_VALUE;
            double max = 0;
            String resolvedIp = "";
            try {
                InetAddress addr = InetAddress.getByName(host.trim());
                resolvedIp = addr.getHostAddress();
                for (int i = 0; i < safeCount; i++) {
                    long t0 = System.nanoTime();
                    boolean ok = false;
                    try (Socket s = new Socket()) {
                        s.connect(new InetSocketAddress(addr, safePort), 2000);
                        ok = true;
                    } catch (Exception ignored) {}
                    double ms = (System.nanoTime() - t0) / 1_000_000.0;
                    if (ok) {
                        success++;
                        sum += ms;
                        if (ms < min) min = ms;
                        if (ms > max) max = ms;
                        samples.put(Math.round(ms * 10.0) / 10.0);
                    } else {
                        samples.put(-1);
                    }
                    if (i < safeCount - 1) Thread.sleep(150);
                }
                out.put("ok", true);
                out.put("host", host);
                out.put("resolvedIp", resolvedIp);
                out.put("port", safePort);
                out.put("samples", samples);
                out.put("sent", safeCount);
                out.put("received", success);
                out.put("lossPct", Math.round(((safeCount - success) * 100.0) / safeCount));
                out.put("minMs", success > 0 ? Math.round(min * 10.0) / 10.0 : 0);
                out.put("avgMs", success > 0 ? Math.round((sum / success) * 10.0) / 10.0 : 0);
                out.put("maxMs", success > 0 ? Math.round(max * 10.0) / 10.0 : 0);
            } catch (Exception e) {
                try {
                    out.put("ok", false);
                    out.put("host", host);
                    out.put("error", e.getMessage());
                } catch (Exception ignored) {}
            }
            emitCallback("__nativePingCallback", reqId, out);
        });
    }

    @JavascriptInterface
    public void savePref(String key, String value) {
        if (key != null && !key.isEmpty()) {
            prefs.edit().putString(key, value != null ? value : "").apply();
        }
    }

    @JavascriptInterface
    public String loadPref(String key, String defaultVal) {
        if (key == null || key.isEmpty()) return defaultVal;
        return prefs.getString(key, defaultVal);
    }

    @JavascriptInterface
    public void removePref(String key) {
        if (key != null && !key.isEmpty()) {
            prefs.edit().remove(key).apply();
        }
    }

    @JavascriptInterface
    public void shareTextFile(String filename, String content, String mimeType) {
        try {
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType(mimeType != null && !mimeType.isEmpty() ? mimeType : "text/plain");
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, filename != null ? filename : "omantel-router-backup.json");
            sendIntent.putExtra(Intent.EXTRA_TEXT, content != null ? content : "");
            Intent chooser = Intent.createChooser(sendIntent, "حفظ / مشاركة نسخة الإعدادات");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(chooser);
        } catch (Exception e) {
            showToast("تعذر فتح المشاركة: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void openExternalUrl(String url) {
        try {
            if (url == null || url.isEmpty()) return;
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        } catch (Exception e) {
            showToast("تعذر فتح الرابط");
        }
    }

    @JavascriptInterface
    public void copyToClipboard(String text) {
        webView.post(() -> {
            ClipboardManager cm = (ClipboardManager) context.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText("OmantelRouter", text != null ? text : ""));
                Toast.makeText(context, "تم النسخ", Toast.LENGTH_SHORT).show();
            }
        });
    }

    @JavascriptInterface
    public void showToast(String msg) {
        webView.post(() -> Toast.makeText(context, msg, Toast.LENGTH_SHORT).show());
    }

    @JavascriptInterface
    public void haptic() {
        try {
            Vibrator v = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null && v.hasVibrator()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    v.vibrate(VibrationEffect.createOneShot(18, VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    v.vibrate(18);
                }
            }
        } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public String getAppInfo() {
        JSONObject info = new JSONObject();
        try {
            info.put("platform", "android");
            info.put("appVersion", "1.0.0");
            info.put("sdkInt", Build.VERSION.SDK_INT);
            info.put("device", Build.MANUFACTURER + " " + Build.MODEL);
        } catch (Exception ignored) {}
        return info.toString();
    }

    public void shutdown() {
        executor.shutdownNow();
    }
}
