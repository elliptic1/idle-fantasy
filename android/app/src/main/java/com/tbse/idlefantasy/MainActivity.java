package com.tbse.idlefantasy;

import android.os.Bundle;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BillingPlugin.class);
        registerPlugin(AnalyticsPlugin.class);
        registerPlugin(PlayGamesPlugin.class);
        registerPlugin(AudioFocusPlugin.class);
        registerPlugin(KeepAwakePlugin.class);
        registerPlugin(DecideLogPlugin.class);
        registerPlugin(InAppUpdatePlugin.class);
        registerPlugin(SharePlugin.class);
        PlayGamesPlugin.initialize(this); // no-op until games_ids.xml has a real project id
        super.onCreate(savedInstanceState);
        // The title music starts on the splash screen, before any tap. A WebView by default refuses
        // to start media and WebAudio until a user gesture, which kept the splash silent until the
        // player tapped it. Sound still obeys the game's Sound/Music settings and audio focus.
        WebView w = webView();
        if (w != null) w.getSettings().setMediaPlaybackRequiresUserGesture(false);
    }

    /**
     * Screen off / home / recents: tell the WebView it is paused so the page is marked hidden and
     * fires visibilitychange (Capacitor itself never pauses the WebView). The game's audio listens
     * for that and for the App plugin's pause/appStateChange events and suspends its AudioContext;
     * this is the native backstop that makes sure the page actually hears about it. JavaScript keeps
     * running (WebView.onPause does not stop timers), so saves and notifications still happen.
     */
    @Override
    public void onStop() {
        super.onStop();
        WebView w = webView();
        if (w != null) w.onPause();
    }

    @Override
    public void onStart() {
        super.onStart();
        WebView w = webView();
        if (w != null) w.onResume();
    }

    private WebView webView() {
        return getBridge() != null ? getBridge().getWebView() : null;
    }
}
