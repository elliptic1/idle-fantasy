package com.tbse.idlefantasy;

import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * The party AI's decision log (JS name "IdleDecideLog", see src/decideSink.ts and
 * src/bigworld/decide-log.ts). Two ways off the phone, both from a debug build over adb:
 *   - log({lines}):  each line to logcat under the tag IFDecide   (adb logcat -s IFDecide)
 *   - save({text}):  the whole ring buffer (last 2000 decisions) to files/decide-log.txt
 *                    (adb shell run-as com.tbse.idlefantasy.debug cat files/decide-log.txt)
 * The file is written to a temp file and renamed, so a reader never sees half a log.
 */
@CapacitorPlugin(name = "IdleDecideLog")
public class DecideLogPlugin extends Plugin {

    static final String TAG = "IFDecide";
    static final String FILE = "decide-log.txt";

    @PluginMethod
    public void log(PluginCall call) {
        JSArray lines = call.getArray("lines");
        if (lines != null) {
            for (int i = 0; i < lines.length(); i++) {
                String s = lines.optString(i, "");
                if (!s.isEmpty()) Log.i(TAG, s);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void save(PluginCall call) {
        String text = call.getString("text", "");
        File dir = getContext().getFilesDir();
        File tmp = new File(dir, FILE + ".tmp"), out = new File(dir, FILE);
        try (FileOutputStream o = new FileOutputStream(tmp)) {
            o.write(text.getBytes(StandardCharsets.UTF_8));
            o.getFD().sync();
        } catch (Exception e) {
            call.reject("write failed: " + e.getMessage());
            return;
        }
        if (!tmp.renameTo(out)) {
            call.reject("rename failed");
            return;
        }
        JSObject r = new JSObject();
        r.put("path", out.getAbsolutePath());
        call.resolve(r);
    }
}
