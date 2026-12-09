package com.pricepulse.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

import java.text.NumberFormat;
import java.util.Locale;

/**
 * Checks tracked prices while the app is closed and posts the price-drop notification itself.
 *
 * Results are stored in SharedPreferences ("watchlist_json" + "bg_alerts_json") and merged back
 * into the web app's state the next time it opens, so the app neither loses the new price nor
 * fires the same notification a second time.
 */
public class PriceCheckJobService extends JobService {
    static final String PREFS = "pricepulse_bg";
    static final int JOB_ID = 901;
    private static final String SCHEDULE_VERSION_KEY = "job_schedule_version";
    private static final int SCHEDULE_VERSION = 2;
    private static final long PERIOD_MS = 60 * 60 * 1000L;          // run roughly every hour
    private static final long RETRY_MS = 3 * 60 * 60 * 1000L;       // failed fetch → retry in 3h, not 1 day
    private static final Object LOCK = new Object();

    private volatile boolean stopped = false;

    /** Schedules (or upgrades) the periodic background check. Safe to call often. */
    static void ensureScheduled(Context ctx) {
        try {
            JobScheduler js = ctx.getSystemService(JobScheduler.class);
            if (js == null) return;
            SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            boolean upToDate = sp.getInt(SCHEDULE_VERSION_KEY, 0) == SCHEDULE_VERSION;
            if (upToDate && js.getPendingJob(JOB_ID) != null) return;
            JobInfo info = new JobInfo.Builder(JOB_ID, new ComponentName(ctx, PriceCheckJobService.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(PERIOD_MS, 20 * 60 * 1000L)
                .setPersisted(true)
                .build();
            if (js.schedule(info) == JobScheduler.RESULT_SUCCESS) {
                sp.edit().putInt(SCHEDULE_VERSION_KEY, SCHEDULE_VERSION).apply();
            }
        } catch (Exception ignored) {}
    }

    /**
     * Stores the watchlist sent by the web app. If the background job has checked a product
     * more recently than the app's copy, its newer price data is kept instead of being overwritten.
     */
    static void storeWatchlistFromApp(Context ctx, String json) {
        synchronized (LOCK) {
            SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            try {
                JSONArray incoming = new JSONArray(json);
                JSONArray stored = new JSONArray(sp.getString("watchlist_json", "[]"));
                for (int i = 0; i < incoming.length(); i++) {
                    JSONObject in = incoming.getJSONObject(i);
                    JSONObject bg = findById(stored, in.optString("id", ""));
                    if (bg != null && bg.optLong("lastCheckedAt", 0) > in.optLong("lastCheckedAt", 0)) {
                        copyCheckedFields(bg, in);
                    }
                }
                sp.edit().putString("watchlist_json", incoming.toString()).apply();
            } catch (Exception e) {
                sp.edit().putString("watchlist_json", json).apply();
            }
        }
    }

    /** Returns {watchlist, alerts} for the web app to merge, and clears the pending alerts. */
    static String consumeUpdates(Context ctx) {
        synchronized (LOCK) {
            SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            try {
                JSONObject out = new JSONObject();
                out.put("watchlist", new JSONArray(sp.getString("watchlist_json", "[]")));
                out.put("alerts", new JSONArray(sp.getString("bg_alerts_json", "[]")));
                sp.edit().remove("bg_alerts_json").apply();
                return out.toString();
            } catch (Exception e) {
                return "{\"watchlist\":[],\"alerts\":[]}";
            }
        }
    }

    private static final String[] CHECKED_FIELDS = {
        "currentPrice", "url", "store", "links", "history", "watchLog",
        "lastCheckedAt", "nextCheckAt", "targetAlerted", "checkCount"
    };

    private static void copyCheckedFields(JSONObject from, JSONObject to) throws Exception {
        for (String k : CHECKED_FIELDS) {
            if (from.has(k)) to.put(k, from.get(k));
        }
    }

    private static JSONObject findById(JSONArray arr, String id) {
        if (id == null || id.isEmpty()) return null;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (o != null && id.equals(o.optString("id", ""))) return o;
        }
        return null;
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(() -> {
            try {
                runChecks();
            } catch (Exception ignored) {
            } finally {
                jobFinished(params, false);
            }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        stopped = true;
        return true;
    }

    private void runChecks() throws Exception {
        SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
        JSONArray snapshot;
        synchronized (LOCK) {
            snapshot = new JSONArray(sp.getString("watchlist_json", "[]"));
        }
        long now = System.currentTimeMillis();
        JSONArray updated = new JSONArray();
        JSONArray newAlerts = new JSONArray();

        for (int i = 0; i < snapshot.length() && !stopped; i++) {
            JSONObject p = snapshot.getJSONObject(i);
            if (p.optBoolean("paused", false)) continue;
            if (p.optLong("nextCheckAt", 0) > now) continue;
            if (checkProduct(p, now, newAlerts)) updated.put(p);
        }

        if (updated.length() == 0) return;

        // Re-read and apply by id, so a watchlist saved by the app during this run is not lost.
        synchronized (LOCK) {
            JSONArray fresh = new JSONArray(sp.getString("watchlist_json", "[]"));
            for (int i = 0; i < updated.length(); i++) {
                JSONObject u = updated.getJSONObject(i);
                JSONObject target = findById(fresh, u.optString("id", ""));
                if (target != null) copyCheckedFields(u, target);
            }
            JSONArray alerts = new JSONArray(sp.getString("bg_alerts_json", "[]"));
            for (int i = 0; i < newAlerts.length(); i++) alerts.put(newAlerts.get(i));
            sp.edit()
                .putString("watchlist_json", fresh.toString())
                .putString("bg_alerts_json", alerts.toString())
                .apply();
        }
    }

    /** Checks one product (all its store links). Returns true if the product record changed. */
    private boolean checkProduct(JSONObject p, long now, JSONArray newAlerts) throws Exception {
        boolean muted = p.optBoolean("muted", false);
        boolean notifyDrop = p.optBoolean("notifyDrop", true);
        boolean notifyInc = p.optBoolean("notifyIncrease", false);
        boolean notifySig = p.optBoolean("notifySignificant", false);
        String title = p.optString("title", "Tracked product");
        String productId = p.optString("id", "");
        double prevCurrent = p.optDouble("currentPrice", 0);
        if (Double.isNaN(prevCurrent)) prevCurrent = 0;

        JSONArray links = p.optJSONArray("links");
        boolean hasLinks = links != null && links.length() > 0;
        boolean anyFetched = false;
        boolean alerted = false;

        if (hasLinks) {
            for (int i = 0; i < links.length() && !stopped; i++) {
                JSONObject link = links.optJSONObject(i);
                if (link == null) continue;
                String url = link.optString("url", "");
                if (url.isEmpty()) continue;
                Double fetched = PriceFetcher.fetchPriceForBackground(url);
                if (fetched == null) continue;
                anyFetched = true;
                double prev = link.optDouble("price", 0);
                if (Double.isNaN(prev)) prev = 0;
                link.put("price", fetched);
                link.put("outOfStock", false);
                link.put("lastCheckedAt", now);
                if (!alerted && !muted && shouldAlert(prev, fetched, notifyDrop, notifyInc, notifySig)) {
                    String store = link.optString("store", p.optString("store", "Store"));
                    alert(newAlerts, productId, title, store, fetched, prev, now, false);
                    alerted = true;
                }
            }
            if (anyFetched) {
                double best = 0;
                JSONObject bestLink = null;
                for (int i = 0; i < links.length(); i++) {
                    JSONObject l = links.optJSONObject(i);
                    if (l == null || l.optBoolean("outOfStock", false)) continue;
                    double v = l.optDouble("price", 0);
                    if (v > 0 && (best == 0 || v < best)) { best = v; bestLink = l; }
                }
                if (bestLink != null) {
                    p.put("currentPrice", best);
                    p.put("url", bestLink.optString("url", p.optString("url")));
                    p.put("store", bestLink.optString("store", p.optString("store")));
                }
            }
        } else {
            String url = p.optString("url", "");
            if (url.isEmpty()) return false;
            Double fetched = PriceFetcher.fetchPriceForBackground(url);
            if (fetched != null) {
                anyFetched = true;
                p.put("currentPrice", fetched);
                if (!muted && shouldAlert(prevCurrent, fetched, notifyDrop, notifyInc, notifySig)) {
                    alert(newAlerts, productId, title, p.optString("store", "Store"), fetched, prevCurrent, now, false);
                    alerted = true;
                }
            }
        }

        if (!anyFetched) {
            // Store blocked us or no network: try again soon instead of waiting a whole interval.
            p.put("nextCheckAt", now + RETRY_MS);
            return true;
        }

        double current = p.optDouble("currentPrice", 0);
        if (current > 0 && current != prevCurrent) {
            JSONArray history = p.optJSONArray("history");
            if (history == null) { history = new JSONArray(); p.put("history", history); }
            history.put(new JSONObject().put("t", now).put("p", current));
            while (history.length() > 90) history.remove(0);
            if (prevCurrent > 0) {
                double pct = Math.round(Math.abs(current - prevCurrent) / prevCurrent * 1000) / 10.0;
                JSONArray log = p.optJSONArray("watchLog");
                if (log == null) log = new JSONArray();
                JSONArray newLog = new JSONArray();
                newLog.put(new JSONObject()
                    .put("type", current < prevCurrent ? "drop" : "up")
                    .put("price", current).put("pct", pct).put("count", 1).put("ts", now));
                for (int i = 0; i < log.length() && newLog.length() < 25; i++) newLog.put(log.get(i));
                p.put("watchLog", newLog);
            }
        }

        double target = p.optDouble("targetPrice", 0);
        if (target > 0 && current > 0) {
            if (current <= target && !p.optBoolean("targetAlerted", false)) {
                p.put("targetAlerted", true);
                if (!alerted && !muted) {
                    alert(newAlerts, productId, title, p.optString("store", "Store"), current,
                        prevCurrent > 0 ? prevCurrent : current, now, true);
                }
            } else if (current > target) {
                p.put("targetAlerted", false);
            }
        }

        long days = Math.max(1, p.optLong("intervalDays", 1));
        p.put("lastCheckedAt", now);
        p.put("nextCheckAt", now + days * 86400000L);
        p.put("checkCount", p.optInt("checkCount", 0) + 1);
        return true;
    }

    private static boolean shouldAlert(double prev, double now, boolean drop, boolean inc, boolean sig) {
        if (prev <= 0 || now <= 0 || now == prev) return false;
        double pct = Math.abs(now - prev) / prev * 100.0;
        return (now < prev && drop) || (now > prev && inc) || (pct >= 5.0 && sig);
    }

    private void alert(JSONArray newAlerts, String productId, String productTitle, String store,
                       double newPrice, double oldPrice, long now, boolean targetHit) throws Exception {
        String title;
        if (targetHit) {
            title = "Target Hit on " + store + "!";
        } else if (newPrice < oldPrice) {
            title = "Price Dropped " + Math.round((oldPrice - newPrice) / oldPrice * 100) + "% on " + store;
        } else {
            title = "Price Increased " + Math.round((newPrice - oldPrice) / oldPrice * 100) + "% on " + store;
        }
        String desc = productTitle + " is now " + money(newPrice) + " (was " + money(oldPrice) + ").";
        PriceFetcher.showPriceNotification(this, title, desc, productId);
        newAlerts.put(new JSONObject()
            .put("productId", productId)
            .put("price", newPrice)
            .put("title", title)
            .put("desc", desc)
            .put("createdAt", now));
    }

    private static String money(double v) {
        NumberFormat nf = NumberFormat.getNumberInstance(new Locale("en", "IN"));
        nf.setMaximumFractionDigits(v == Math.rint(v) ? 0 : 2);
        return "₹" + nf.format(v);
    }
}
