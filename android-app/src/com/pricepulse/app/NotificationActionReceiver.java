package com.pricepulse.app;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class NotificationActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        int notifId = intent.getIntExtra("notif_id", -1);
        if (notifId != -1) {
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.cancel(notifId);
            }
        }

        String action = intent.getStringExtra("notif_action");
        String productId = intent.getStringExtra("product_id");

        if ("mute".equals(action) && productId != null && !productId.isEmpty()) {
            Intent openIntent = new Intent(context, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            openIntent.putExtra("notif_action", "mute");
            openIntent.putExtra("product_id", productId);
            context.startActivity(openIntent);
        }
    }
}
