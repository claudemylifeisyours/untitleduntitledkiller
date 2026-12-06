package com.compass.musicplayer;

import android.os.Bundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import com.getcapacitor.WebViewListener;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CompassNativePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        /* the page is laid out for its own sizes: the phone's font-size setting (Samsung's is often large) would scale every label
           and break the layout, as Safari doesn't on iPhone */
        if (getBridge() != null && getBridge().getWebView() != null) getBridge().getWebView().getSettings().setTextZoom(100);
        /* the page's renderer can be stopped by the system when a TV runs short of memory; without this the whole app closes.
           Instead the screen starts again (owner: "app keeps crashing") */
        if (getBridge() != null) getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                try { android.util.Log.w("Compass", "renderer gone, crashed=" + (detail != null && detail.didCrash())); } catch (Throwable t) { }
                runOnUiThread(() -> recreate());
                return true;
            }
        });
    }

    /* keep the page's timers running with the screen off or another app in front, so the next song starts */
    @Override
    public void onPause() {
        super.onPause();
        if (getBridge() != null && getBridge().getWebView() != null) getBridge().getWebView().resumeTimers();
    }
}
