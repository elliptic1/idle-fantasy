package com.tbse.idlefantasy;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Android audio focus for the WebAudio soundtrack (JS name "IdleAudioFocus", see src/audioFocus.ts).
 * The WebView does not take audio focus for WebAudio, so without this the title music would play
 * over a phone call or another music app. JS asks for focus only while sound is on (`want`), so a
 * muted game never pauses the player's podcast. Losing focus (call, another app's music, a
 * navigation prompt) emits {has:false} and the game goes silent; regaining it emits {has:true}.
 * Focus is given back when the app goes to the background and asked for again on return.
 */
@CapacitorPlugin(name = "IdleAudioFocus")
public class AudioFocusPlugin extends Plugin {

    private AudioManager am;
    private AudioFocusRequest request; // API 26+
    private boolean wanted;
    private boolean held;

    private final AudioManager.OnAudioFocusChangeListener listener = change -> {
        boolean has = change == AudioManager.AUDIOFOCUS_GAIN;
        // A short duck (navigation voice) is not a loss worth stopping the music for.
        if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) return;
        held = has;
        emit(has);
    };

    @Override
    public void load() {
        am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    /** {want: boolean}: the game has sound on (true) or is muted (false). Resolves {has}. */
    @PluginMethod
    public void want(PluginCall call) {
        wanted = Boolean.TRUE.equals(call.getBoolean("want", false));
        boolean has = wanted ? acquire() : release();
        JSObject ret = new JSObject();
        ret.put("has", has);
        call.resolve(ret);
    }

    @Override
    protected void handleOnStart() {
        super.handleOnStart();
        if (wanted) emit(acquire());
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        release();
    }

    private boolean acquire() {
        if (am == null) return true;
        if (held) return true;
        int r;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (request == null) {
                request = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                        .setAudioAttributes(new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_GAME)
                                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                                .build())
                        .setWillPauseWhenDucked(false)
                        .setOnAudioFocusChangeListener(listener)
                        .build();
            }
            r = am.requestAudioFocus(request);
        } else {
            r = am.requestAudioFocus(listener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        }
        held = r == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        return held;
    }

    /** Give focus back. Returns false (no focus held), for want(). */
    private boolean release() {
        if (am == null || !held) { held = false; return false; }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (request != null) am.abandonAudioFocusRequest(request);
        } else {
            am.abandonAudioFocus(listener);
        }
        held = false;
        return false;
    }

    private void emit(boolean has) {
        JSObject data = new JSObject();
        data.put("has", has);
        notifyListeners("focus", data);
    }
}
