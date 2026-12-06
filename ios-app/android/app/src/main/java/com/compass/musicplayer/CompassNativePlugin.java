package com.compass.musicplayer;

import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;

/**
 * The Android app's native helpers (the iPhone app has its own, in Swift).
 * googleSignIn: Google sign-in in the phone's browser, the same way the desktop app signs in (an installed-app OAuth client,
 * PKCE, answered on a one-time port on this phone). The page then signs in to Firebase with the Google ID token.
 * audioActive: nothing to do on Android (kept so the page can call it on both platforms).
 */
@CapacitorPlugin(name = "CompassNative")
public class CompassNativePlugin extends Plugin {
    private static final SecureRandom RNG = new SecureRandom();
    private volatile ServerSocket waiting;
    /* a sign-in already open in the browser: tapping Sign in again opens the same page (and answers both taps), instead of
       closing its port, which left that browser tab with "127.0.0.1 refused to connect" */
    private volatile String pendingUrl;
    private final java.util.List<PluginCall> calls = new java.util.ArrayList<>();

    private void openUrl(String url) {
        getActivity().runOnUiThread(() -> {
            try { getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) { }
        });
    }

    private void finish(JSObject ok, String err) {
        java.util.List<PluginCall> L;
        synchronized (calls) { L = new java.util.ArrayList<>(calls); calls.clear(); }
        for (PluginCall c : L) { if (ok != null) c.resolve(ok); else c.reject(err); }
        pendingUrl = null;
        SignInService.stop(getContext());
    }

    private static String b64url(byte[] b) {
        return Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
    }

    private static String rand(int n) {
        byte[] b = new byte[n];
        RNG.nextBytes(b);
        return b64url(b);
    }

    private static String enc(String s) {
        try { return URLEncoder.encode(s, "UTF-8"); } catch (Exception e) { return s; }
    }

    /** a TV (Fire TV, Android TV): the app shows its TV player */
    @PluginMethod
    public void isTV(PluginCall call) {
        boolean tv = false;
        try {
            android.app.UiModeManager ui = (android.app.UiModeManager) getContext().getSystemService(android.content.Context.UI_MODE_SERVICE);
            tv = ui != null && ui.getCurrentModeType() == android.content.res.Configuration.UI_MODE_TYPE_TELEVISION;
            if (!tv) tv = getContext().getPackageManager().hasSystemFeature("android.software.leanback") || getContext().getPackageManager().hasSystemFeature("amazon.hardware.fire_tv");
        } catch (Exception ignored) { }
        JSObject r = new JSObject();
        r.put("tv", tv);
        call.resolve(r);
    }

    /** TV sign-in, step 1: a code to enter at google.com/device (a "TVs and limited input devices" client) */
    @PluginMethod
    public void deviceCode(PluginCall call) {
        final String clientId = call.getString("clientId", "");
        new Thread(() -> {
            try {
                JSONObject j = post("https://oauth2.googleapis.com/device/code", "client_id=" + enc(clientId) + "&scope=" + enc("openid email profile"));
                JSObject r = new JSObject();
                r.put("device_code", j.optString("device_code"));
                r.put("user_code", j.optString("user_code"));
                r.put("verification_url", j.optString("verification_url", j.optString("verification_uri", "https://www.google.com/device")));
                r.put("interval", j.optInt("interval", 5));
                r.put("expires_in", j.optInt("expires_in", 900));
                call.resolve(r);
            } catch (Exception e) { call.reject(e.getMessage() != null ? e.getMessage() : "Could not start sign-in"); }
        }).start();
    }

    /** TV sign-in, step 2: asked every few seconds until the person has entered the code ({error: authorization_pending} until then) */
    @PluginMethod
    public void devicePoll(PluginCall call) {
        final String clientId = call.getString("clientId", ""), secret = call.getString("clientSecret", ""), code = call.getString("deviceCode", "");
        new Thread(() -> {
            JSObject r = new JSObject();
            try {
                JSONObject j = post("https://oauth2.googleapis.com/token", "client_id=" + enc(clientId) + (secret.isEmpty() ? "" : "&client_secret=" + enc(secret))
                        + "&device_code=" + enc(code) + "&grant_type=" + enc("urn:ietf:params:oauth:grant-type:device_code"));
                r.put("idToken", j.optString("id_token", ""));
                r.put("accessToken", j.optString("access_token", ""));
            } catch (Exception e) { r.put("error", e.getMessage() != null ? e.getMessage() : "error"); }
            call.resolve(r);
        }).start();
    }

    /** keep the screen on (the TV player while music plays: the case keeps turning instead of the screensaver) */
    @PluginMethod
    public void keepOn(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    @PluginMethod
    public void audioActive(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void googleSignIn(PluginCall call) {
        final String clientId = call.getString("clientId", "");
        final String secret = call.getString("clientSecret", "");
        if (clientId.isEmpty()) { call.reject("Sign-in is not set up in this build"); return; }
        synchronized (calls) {
            calls.add(call);
            if (waiting != null && pendingUrl != null) { openUrl(pendingUrl); return; }
        }
        SignInService.start(getContext());
        new Thread(() -> {
            ServerSocket srv = null;
            try {
                final String verifier = rand(48), state = rand(16);
                final String challenge = b64url(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
                srv = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
                waiting = srv;
                srv.setSoTimeout(5 * 60 * 1000);
                final String redirect = "http://127.0.0.1:" + srv.getLocalPort();
                final String url = "https://accounts.google.com/o/oauth2/v2/auth?client_id=" + enc(clientId) + "&redirect_uri=" + enc(redirect)
                        + "&response_type=code&scope=" + enc("openid email profile") + "&code_challenge=" + challenge
                        + "&code_challenge_method=S256&state=" + state + "&prompt=select_account";
                pendingUrl = url;
                final boolean[] opened = { true };
                final Object lock = new Object();
                getActivity().runOnUiThread(() -> {
                    try { getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); }
                    catch (Exception e) { opened[0] = false; }
                    synchronized (lock) { lock.notifyAll(); }
                });
                synchronized (lock) { lock.wait(3000); }
                if (!opened[0]) { finish(null, "This device has no web browser to sign in with"); return; }

                String code = null, err = null;
                while (code == null && err == null) {
                    Socket s = srv.accept();
                    try {
                        BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8));
                        String line = in.readLine();
                        if (line == null) continue;
                        String[] parts = line.split(" ");
                        Uri q = Uri.parse("http://127.0.0.1" + (parts.length > 1 ? parts[1] : "/"));
                        if (!"/".equals(q.getPath())) { reply(s, 404, ""); continue; }
                        boolean ok = state.equals(q.getQueryParameter("state")) && q.getQueryParameter("code") != null;
                        if (ok) code = q.getQueryParameter("code");
                        else err = q.getQueryParameter("error") != null ? q.getQueryParameter("error") : "Sign-in was cancelled";
                        reply(s, 200, page(ok));
                    } finally {
                        try { s.close(); } catch (Exception ignored) { }
                    }
                }
                if (code == null) { finish(null, err); return; }

                String body = "client_id=" + enc(clientId) + (secret.isEmpty() ? "" : "&client_secret=" + enc(secret)) + "&code=" + enc(code)
                        + "&code_verifier=" + enc(verifier) + "&redirect_uri=" + enc(redirect) + "&grant_type=authorization_code";
                JSONObject tok = post("https://oauth2.googleapis.com/token", body);
                String idToken = tok.optString("id_token", "");
                if (idToken.isEmpty()) { finish(null, "Google did not return an ID token"); return; }
                JSObject r = new JSObject();
                r.put("idToken", idToken);
                r.put("accessToken", tok.optString("access_token", ""));
                finish(r, null);
                bringBack();
            } catch (SocketTimeoutException e) {
                finish(null, "Sign-in timed out");
            } catch (java.net.SocketException e) {
                finish(null, "Sign-in was cancelled");
            } catch (Exception e) {
                finish(null, e.getMessage() != null ? e.getMessage() : "Could not sign in");
            } finally {
                try { if (srv != null) srv.close(); } catch (Exception ignored) { }
                if (waiting == srv) waiting = null;
                if (pendingUrl != null) finish(null, "Sign-in was cancelled");
            }
        }).start();
    }

    /* back to the app from the browser tab */
    private void bringBack() {
        try {
            Intent i = new Intent(getContext(), MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception ignored) { }
    }

    private static String page(boolean ok) {
        return "<!doctype html><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Compass Music Player</title>"
                + "<body style=\"font:18px Arial,sans-serif;background:#06080c;color:#eef3fa;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center\"><div>"
                + "<h2>" + (ok ? "Signed in" : "Sign-in did not finish") + "</h2>"
                + "<p style=\"color:#a9b4c4\">" + (ok ? "Going back to Compass Music Player…" : "Go back to Compass Music Player and try again.") + "</p>"
                + "<p><a href=\"compassmusicplayer://signed-in\" style=\"display:inline-block;padding:14px 22px;border-radius:12px;background:linear-gradient(#f4f6fa,#b9c0cb);color:#0b0e13;text-decoration:none;font-weight:bold\">Open Compass Music Player</a></p>"
                + "</div><script>setTimeout(function(){location.href='compassmusicplayer://signed-in'},400)</script></body>";
    }

    private static void reply(Socket s, int status, String html) throws Exception {
        byte[] b = html.getBytes(StandardCharsets.UTF_8);
        OutputStream o = s.getOutputStream();
        o.write(("HTTP/1.1 " + status + (status == 200 ? " OK" : " Not Found") + "\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + b.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        o.write(b);
        o.flush();
    }

    private static JSONObject post(String url, String form) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        c.setConnectTimeout(20000);
        c.setReadTimeout(20000);
        c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
        c.getOutputStream().write(form.getBytes(StandardCharsets.UTF_8));
        int code = c.getResponseCode();
        InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
        StringBuilder sb = new StringBuilder();
        if (in != null) { BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8)); String l; while ((l = r.readLine()) != null) sb.append(l); }
        JSONObject j = sb.length() > 0 ? new JSONObject(sb.toString()) : new JSONObject();
        if (code >= 400) { String e = j.optString("error", ""); if (e.equals("authorization_pending") || e.equals("slow_down") || e.equals("access_denied") || e.equals("expired_token")) throw new Exception(e); throw new Exception(j.optString("error_description", e.isEmpty() ? "HTTP " + code : e)); }
        return j;
    }
}
