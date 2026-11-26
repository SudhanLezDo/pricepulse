package com.pricepulse.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

public class PriceCheckJobService extends JobService {
    private static final String PREFS = "pricepulse_bg";
    private static final String CHANNEL_ID = "pricepulse_drops";

    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(() -> {
            try {
                SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
                String raw = sp.getString("watchlist_json", "[]");
                JSONArray list = new JSONArray(raw);
                long now = System.currentTimeMillis();
                boolean changed = false;

                for (int i = 0; i < list.length(); i++) {
                    JSONObject p = list.getJSONObject(i);
                    if (p.optBoolean("paused", false) || p.optBoolean("muted", false)) continue;
                    long nextCheck = p.optLong("nextCheckAt", 0);
                    if (nextCheck > now) continue;

                    String url = p.optString("url", "");
                    if (url.isEmpty()) continue;

                    Double newPrice = fetchPriceQuick(url);
                    long days = Math.max(1, p.optLong("intervalDays", 1));
                    p.put("lastCheckedAt", now);
                    p.put("nextCheckAt", now + days * 86400000L);
                    changed = true;

                    double oldPrice = p.optDouble("currentPrice", 0);
                    if (newPrice != null && newPrice > 0 && oldPrice > 0 && newPrice != oldPrice) {
                        p.put("currentPrice", newPrice);
                        boolean notifyDrop = p.optBoolean("notifyDrop", true);
                        boolean notifyInc = p.optBoolean("notifyIncrease", false);
                        boolean notifySig = p.optBoolean("notifySignificant", false);
                        double pct = Math.abs(newPrice - oldPrice) / oldPrice * 100.0;

                        if ((newPrice < oldPrice && notifyDrop) ||
                            (newPrice > oldPrice && notifyInc) ||
                            (pct >= 5.0 && notifySig)) {
                            String store = p.optString("store", "Store");
                            String title = p.optString("title", "Tracked Product");
                            String verb = newPrice < oldPrice ? "Dropped" : "Changed";
                            fireNotification(
                                "Price " + verb + " on " + store + "!",
                                title + " is now ₹" + Math.round(newPrice) + " (was ₹" + Math.round(oldPrice) + ")",
                                p.optString("id", "")
                            );
                        }
                    }
                }

                if (changed) {
                    sp.edit().putString("watchlist_json", list.toString()).apply();
                }
            } catch (Exception ignored) {
            } finally {
                jobFinished(params, false);
            }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    private Double fetchPriceQuick(String urlStr) {
        try {
            HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(9000);
            conn.setReadTimeout(10000);
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36");
            conn.setRequestProperty("Accept-Encoding", "gzip");
            if (conn.getResponseCode() != 200) return null;

            InputStream is = conn.getInputStream();
            if ("gzip".equalsIgnoreCase(conn.getContentEncoding())) is = new GZIPInputStream(is);
            BufferedReader br = new BufferedReader(new InputStreamReader(is, "UTF-8"));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null && sb.length() < 300000) sb.append(line);
            br.close();
            String html = sb.toString();

            String[] pats = {
                "\"price\"\\s*:\\s*\"?([0-9,.]+)\"?",
                "class=[\"'][^\"']*a-price-whole[^\"']*[\"'][^>]*>([^<]+)<",
                "class=[\"'][^\"']*(?:Nx9bqj|_30jeq3)[^\"']*[\"'][^>]*>[₹$€£\\s]*([0-9,.]+)<"
            };
            for (String pat : pats) {
                Matcher m = Pattern.compile(pat, Pattern.CASE_INSENSITIVE).matcher(html);
                if (m.find()) {
                    double v = Double.parseDouble(m.group(1).replaceAll("[,\\s]", ""));
                    if (v > 0) return v;
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private void fireNotification(String title, String body, String productId) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Price Drop Alerts", NotificationManager.IMPORTANCE_HIGH);
            manager.createNotificationChannel(ch);
        }
        int notifId = (int) (System.currentTimeMillis() & 0x7fffffff);
        Intent viewIntent = new Intent(this, MainActivity.class);
        viewIntent.putExtra("notif_action", "view");
        viewIntent.putExtra("product_id", productId);
        PendingIntent pi = PendingIntent.getActivity(this, notifId, viewIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        Notification notif = b.setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build();
        manager.notify(notifId, notif);
    }
}
