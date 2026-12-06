package com.compass.musicplayer;

import android.os.Bundle;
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
    }

    /* keep the page's timers running with the screen off or another app in front, so the next song starts */
    @Override
    public void onPause() {
        super.onPause();
        if (getBridge() != null && getBridge().getWebView() != null) getBridge().getWebView().resumeTimers();
    }
}
