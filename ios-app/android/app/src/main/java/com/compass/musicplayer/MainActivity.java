package com.compass.musicplayer;

import android.os.Bundle;
import android.view.KeyEvent;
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

    /* the remote's three-lines (menu) key: Android keeps it for itself, so the page never saw it (owner: "3 lines button not working").
       Hand it to the page as the ContextMenu key: a press switches the playback island and the song list, held it refreshes from the cloud */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        /* also the remote's rewind and fast-forward (owner: moving through the song didn't work): held they seek, a press changes song */
        int kc = event.getKeyCode();
        String key = kc == KeyEvent.KEYCODE_MENU ? "ContextMenu" : kc == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD ? "MediaFastForward" : kc == KeyEvent.KEYCODE_MEDIA_REWIND ? "MediaRewind" : null;
        if (key != null && getBridge() != null && getBridge().getWebView() != null) {
            int a = event.getAction();
            if (a == KeyEvent.ACTION_DOWN || a == KeyEvent.ACTION_UP) {
                String type = a == KeyEvent.ACTION_DOWN ? "keydown" : "keyup";
                boolean rep = a == KeyEvent.ACTION_DOWN && event.getRepeatCount() > 0;
                getBridge().getWebView().evaluateJavascript("document.dispatchEvent(new KeyboardEvent('" + type + "',{key:'" + key + "',repeat:" + rep + ",bubbles:true}))", null);
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    /* keep the page's timers running with the screen off or another app in front, so the next song starts */
    @Override
    public void onPause() {
        super.onPause();
        if (getBridge() != null && getBridge().getWebView() != null) getBridge().getWebView().resumeTimers();
    }
}
