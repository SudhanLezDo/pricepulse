package com.pricepulse.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

/**
 * Shared price fetching + notification code used by both the foreground app (MainActivity)
 * and the background PriceCheckJobService, so background checks are exactly as capable as
 * the checks that run when the app is open.
 */
final class PriceFetcher {
    static final String CHANNEL_ID = "pricepulse_drops";
    static final String API_ENDPOINT = "https://price-tracker-chi-two.vercel.app/api/price";
    private static final String UA =
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

    private static final String[] PRICE_PATTERNS = new String[] {
        "\"priceAmount\"\\s*:\\s*\"?([0-9,.]+)\"?",
        "\"price\"\\s*:\\s*\"?([0-9,.]+)\"?",
        "class=[\"'][^\"']*a-price-whole[^\"']*[\"'][^>]*>([^<]+)<",
        "class=[\"'][^\"']*a-offscreen[^\"']*[\"'][^>]*>[₹$€£\\s]*([0-9,.]+)<",
        "class=[\"'][^\"']*(?:Nx9bqj|_30jeq3)[^\"']*[\"'][^>]*>[₹$€£\\s]*([0-9,.]+)<",
        "(?:product:price:amount|og:price:amount)[\"'][^>]+content=[\"']([0-9,.]+)[\"']"
    };

    private PriceFetcher() {}

    /** Downloads a product page like a mobile browser (manual redirects, gzip). Returns null on failure. */
    static String fetchHtml(String urlStr, JSONObject statusOut) {
        try {
            String currentUrl = urlStr;
            HttpURLConnection conn = null;
            for (int i = 0; i < 6; i++) {
                URL u = new URL(currentUrl);
                conn = (HttpURLConnection) u.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(12000);
                conn.setRequestProperty("User-Agent", UA);
                conn.setRequestProperty("Accept-Language", "en-IN,en-US;q=0.9,en;q=0.8");
                conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
                conn.setRequestProperty("Accept-Encoding", "gzip");
                int code = conn.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = conn.getHeaderField("Location");
                    if (loc == null) break;
                    currentUrl = new URL(u, loc).toString();
                    continue;
                }
                break;
            }
            if (conn == null) return null;
            int code = conn.getResponseCode();
            if (code != 200) {
                if (statusOut != null) statusOut.put("httpStatus", code);
                return null;
            }
            InputStream is = conn.getInputStream();
            if ("gzip".equalsIgnoreCase(conn.getContentEncoding())) is = new GZIPInputStream(is);
            BufferedReader br = new BufferedReader(new InputStreamReader(is, "UTF-8"));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null && sb.length() < 450000) sb.append(line).append('\n');
            br.close();
            return sb.toString();
        } catch (Exception e) {
            try { if (statusOut != null) statusOut.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) {}
            return null;
        }
    }

    static Double parsePrice(String html) {
        if (html == null) return null;
        for (String pat : PRICE_PATTERNS) {
            Matcher m = Pattern.compile(pat, Pattern.CASE_INSENSITIVE).matcher(html);
            if (m.find()) {
                try {
                    double v = Double.parseDouble(m.group(1).replaceAll("[,\\s]", ""));
                    if (v > 0) return v;
                } catch (NumberFormatException ignored) {}
            }
        }
        return null;
    }

    /** Falls back to the PricePulse server scraper (same as the app does when on-device fetch fails). */
    static JSONObject fetchFromApi(String productUrl) {
        try {
            URL u = new URL(API_ENDPOINT + "?url=" + URLEncoder.encode(productUrl, "UTF-8"));
            HttpURLConnection conn = (HttpURLConnection) u.openConnection();
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(25000);
            conn.setRequestProperty("Accept", "application/json");
            if (conn.getResponseCode() != 200) return null;
            BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            br.close();
            return new JSONObject(sb.toString());
        } catch (Exception e) {
            return null;
        }
    }

    /** Best-effort price for background checks: on-device fetch first, then the server API. */
    static Double fetchPriceForBackground(String url) {
        Double p = parsePrice(fetchHtml(url, null));
        if (p != null) return p;
        JSONObject api = fetchFromApi(url);
        if (api != null) {
            double v = api.optDouble("price", 0);
            if (v > 0) return v;
        }
        return null;
    }

    static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = ctx.getSystemService(NotificationManager.class);
            if (manager == null) return;
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Price Drop Alerts", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Instant notifications when tracked product prices drop.");
            manager.createNotificationChannel(channel);
        }
    }

    /** Posts a price alert with View / Ignore / Mute actions. Works from the app or a background job. */
    static void showPriceNotification(Context ctx, String title, String body, String productId) {
        ensureChannel(ctx);
        String pid = productId != null ? productId : "";
        int notifId = !pid.isEmpty()
            ? (pid.hashCode() & 0x7fffffff)
            : (int) (System.currentTimeMillis() & 0x7fffffff);

        Intent viewIntent = new Intent(ctx, MainActivity.class);
        viewIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        viewIntent.putExtra("notif_action", "view");
        viewIntent.putExtra("product_id", pid);
        PendingIntent viewPi = PendingIntent.getActivity(ctx, notifId + 1, viewIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent ignoreIntent = new Intent(ctx, NotificationActionReceiver.class);
        ignoreIntent.putExtra("notif_id", notifId);
        ignoreIntent.putExtra("notif_action", "ignore");
        PendingIntent ignorePi = PendingIntent.getBroadcast(ctx, notifId + 2, ignoreIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent muteIntent = new Intent(ctx, NotificationActionReceiver.class);
        muteIntent.putExtra("notif_id", notifId);
        muteIntent.putExtra("notif_action", "mute");
        muteIntent.putExtra("product_id", pid);
        PendingIntent mutePi = PendingIntent.getBroadcast(ctx, notifId + 3, muteIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(ctx, CHANNEL_ID)
            : new Notification.Builder(ctx);

        Notification notif = builder
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setColor(0xFF22D3EE)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setContentIntent(viewPi)
            .setCategory(Notification.CATEGORY_RECOMMENDATION)
            .addAction(new Notification.Action.Builder(null, "View", viewPi).build())
            .addAction(new Notification.Action.Builder(null, "Ignore", ignorePi).build())
            .addAction(new Notification.Action.Builder(null, "Mute", mutePi).build())
            .setAutoCancel(true)
            .build();

        NotificationManager manager = ctx.getSystemService(NotificationManager.class);
        if (manager != null) manager.notify(notifId, notif);
    }
}
