package com.tbse.idlefantasy;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Share on X (JS name "IdleShare", see src/share.ts): the X app with the post written and the picture
 * of the world attached; without the app, X's intent page in the browser (text and link only).
 */
@CapacitorPlugin(name = "IdleShare")
public class SharePlugin extends Plugin {

    private static final String X_PACKAGE = "com.twitter.android";

    /** {text, url, image?: base64 PNG}. Runs on Capacitor's plugin thread, so the file work is off the main one. */
    @PluginMethod
    public void post(PluginCall call) {
        String text = call.getString("text", "");
        String url = call.getString("url", "");
        Uri picture = null;
        try {
            picture = savePicture(call.getString("image"));
        } catch (Exception e) {
            Logger.error("IdleShare: no picture", e); // the words still go
        }
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("no activity");
            return;
        }
        final Uri attached = picture;
        activity.runOnUiThread(() -> open(call, activity, text, url, attached));
    }

    /** One picture at a time in cache/share (res/xml/file_paths.xml covers the cache). */
    private Uri savePicture(String base64) throws Exception {
        if (base64 == null || base64.isEmpty()) return null;
        byte[] png = Base64.decode(base64, Base64.DEFAULT);
        Context context = getContext();
        File dir = new File(context.getCacheDir(), "share");
        if (!dir.isDirectory() && !dir.mkdirs()) return null;
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) f.delete();
        File file = new File(dir, "idle-fantasy-" + System.currentTimeMillis() + ".png");
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(png);
        }
        return FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", file);
    }

    private void open(PluginCall call, Activity activity, String text, String url, Uri picture) {
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setPackage(X_PACKAGE);
            send.putExtra(Intent.EXTRA_TEXT, text + " " + url);
            if (picture != null) {
                send.setType("image/png");
                send.putExtra(Intent.EXTRA_STREAM, picture);
                send.setClipData(ClipData.newRawUri("", picture));
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } else {
                send.setType("text/plain");
            }
            activity.startActivity(send);
            call.resolve();
            return;
        } catch (RuntimeException e) {
            // ActivityNotFoundException: X is not installed.
            Logger.info("IdleShare: opening X in the browser (" + e.getClass().getSimpleName() + ")");
        }
        try {
            Uri web = Uri.parse("https://x.com/intent/post").buildUpon()
                    .appendQueryParameter("text", text)
                    .appendQueryParameter("url", url)
                    .build();
            activity.startActivity(new Intent(Intent.ACTION_VIEW, web));
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("nothing can share", e);
        }
    }
}
