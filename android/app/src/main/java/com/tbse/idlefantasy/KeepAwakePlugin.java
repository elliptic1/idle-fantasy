package com.tbse.idlefantasy;

import android.app.Activity;
import android.view.WindowManager;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Keep the screen on while the game is in front (JS name "IdleKeepAwake", see src/keepAwake.ts).
 * Todd: an idle game is often left running untouched, and the phone's screen timeout turned it off.
 * Uses FLAG_KEEP_SCREEN_ON on the activity window: no WAKE_LOCK permission, and it only ever applies
 * while the window is visible. JS turns it on/off with the "Keep screen on" setting and the app
 * lifecycle; here it is also cleared when the activity stops and put back when it starts again.
 */
@CapacitorPlugin(name = "IdleKeepAwake")
public class KeepAwakePlugin extends Plugin {

    private boolean wanted;

    /** {on: boolean}: keep the screen on (true) or restore the normal timeout (false). */
    @PluginMethod
    public void set(PluginCall call) {
        wanted = Boolean.TRUE.equals(call.getBoolean("on", false));
        apply(wanted);
        call.resolve();
    }

    @Override
    protected void handleOnStart() {
        super.handleOnStart();
        if (wanted) apply(true);
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        apply(false);
    }

    private void apply(boolean on) {
        Activity a = getActivity();
        if (a == null) return;
        a.runOnUiThread(() -> {
            if (on) a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
    }
}
