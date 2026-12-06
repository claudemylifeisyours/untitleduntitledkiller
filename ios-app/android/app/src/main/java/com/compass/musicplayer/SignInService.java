package com.compass.musicplayer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/**
 * Keeps Compass Music Player running while you sign in with Google in the browser. A phone short on memory would otherwise
 * close the app behind the browser, and Google's answer (to this app's one-time port, 127.0.0.1) would find nobody there:
 * "127.0.0.1 refused to connect". A small "Signing in" notification shows meanwhile; it goes when sign-in ends (3 minutes at most).
 */
public class SignInService extends Service {
    private static final String CH = "signin";

    static void start(Context c) {
        try {
            Intent i = new Intent(c, SignInService.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception ignored) { }
    }

    static void stop(Context c) {
        try { c.stopService(new Intent(c, SignInService.class)); } catch (Exception ignored) { }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CH) == null)
                nm.createNotificationChannel(new NotificationChannel(CH, "Sign-in", NotificationManager.IMPORTANCE_LOW));
            Notification n = new Notification.Builder(this, CH)
                    .setSmallIcon(getApplicationInfo().icon)
                    .setContentTitle("Compass Music Player")
                    .setContentText("Signing in with Google…")
                    .setOngoing(true)
                    .build();
            if (Build.VERSION.SDK_INT >= 34) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE);
            else startForeground(7, n);
        } catch (Exception e) {
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    /* Android ends a short service after 3 minutes: stop on time */
    @Override
    public void onTimeout(int startId) {
        stopSelf();
    }

    @Override
    public void onTimeout(int startId, int fgsType) {
        stopSelf();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
