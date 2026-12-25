package com.tbse.idlefantasy;

import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.FirebaseApp;
import com.google.firebase.analytics.FirebaseAnalytics;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;

/**
 * Thin bridge from src/analytics (JS name "IdleAnalytics") to Firebase Analytics.
 * Params are already validated and trimmed to GA4 limits in TypeScript; this class only converts
 * JSON to a Bundle. If google-services.json was missing at build time Firebase is not initialised
 * and every call resolves as a no-op. No user id, no advertising id (see AndroidManifest.xml).
 *
 * Automated Test Lab / emulator traffic is fully suppressed (collection disabled + event no-op) so
 * Pre-Launch Report farms do not inflate GA4 first_open / activeUsers.
 */
@CapacitorPlugin(name = "IdleAnalytics")
public class AnalyticsPlugin extends Plugin {

    private static final String TAG = "IdleAnalytics";
    private FirebaseAnalytics analytics;
    private boolean debug;
    /** Manifest firebase_analytics_collection_deactivated (true for release builds without -Panalytics=on). */
    private boolean deactivated;
    /** Non-empty when this install looks like Test Lab / a test harness / an emulator. */
    private String testEnvironmentReason = TestEnvironment.REASON_NONE;

    @Override
    public void load() {
        // Debug variant = debuggable APK (BuildConfig is not generated in this project).
        debug = (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        try {
            ApplicationInfo ai = getContext().getPackageManager().getApplicationInfo(getContext().getPackageName(), PackageManager.GET_META_DATA);
            deactivated = ai.metaData != null && ai.metaData.getBoolean("firebase_analytics_collection_deactivated", false);
        } catch (Exception e) {
            deactivated = false;
        }
        testEnvironmentReason = TestEnvironment.suppressReason(getContext());
        try {
            if (!FirebaseApp.getApps(getContext()).isEmpty()) {
                analytics = FirebaseAnalytics.getInstance(getContext());
                if (!testEnvironmentReason.isEmpty()) {
                    // Belt-and-suspenders with IdleFantasyApp: keep collection off and refuse re-enable.
                    analytics.setAnalyticsCollectionEnabled(false);
                    if (debug) Log.d(TAG, "suppressed test environment: " + testEnvironmentReason);
                }
            } else {
                Log.w(TAG, "Firebase not configured (no google-services.json); analytics disabled");
            }
        } catch (Exception e) {
            Log.w(TAG, "Firebase Analytics unavailable", e);
        }
    }

    @PluginMethod
    public void info(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", analytics != null);
        ret.put("debug", debug);
        ret.put("deactivated", deactivated);
        ret.put("testEnvironment", !testEnvironmentReason.isEmpty());
        ret.put("testEnvironmentReason", testEnvironmentReason);
        call.resolve(ret);
    }

    @PluginMethod
    public void logEvent(PluginCall call) {
        String name = call.getString("name");
        if (name == null || name.isEmpty()) { call.reject("name required"); return; }
        if (analytics != null && testEnvironmentReason.isEmpty()) {
            Bundle b = toBundle(call.getObject("params", new JSObject()));
            analytics.logEvent(name, b);
            if (debug) Log.d(TAG, "logEvent " + name + " " + b);
        } else if (debug && !testEnvironmentReason.isEmpty()) {
            Log.d(TAG, "logEvent suppressed (" + testEnvironmentReason + ") " + name);
        }
        call.resolve();
    }

    @PluginMethod
    public void setUserProperty(PluginCall call) {
        String name = call.getString("name");
        if (name == null || name.isEmpty()) { call.reject("name required"); return; }
        String value = call.getData().isNull("value") ? null : call.getString("value");
        if (analytics != null && testEnvironmentReason.isEmpty()) {
            analytics.setUserProperty(name, value);
            if (debug) Log.d(TAG, "setUserProperty " + name + "=" + value);
        }
        call.resolve();
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        Boolean on = call.getBoolean("enabled", true);
        if (analytics != null) {
            // Never re-enable collection on a detected test farm (setting is persisted by Firebase).
            boolean enable = on != null && on && testEnvironmentReason.isEmpty();
            analytics.setAnalyticsCollectionEnabled(enable);
        }
        call.resolve();
    }

    private static Bundle toBundle(JSONObject o) {
        Bundle b = new Bundle();
        if (o == null) return b;
        Iterator<String> keys = o.keys();
        while (keys.hasNext()) {
            String k = keys.next();
            Object v = o.opt(k);
            if (v instanceof String) b.putString(k, (String) v);
            else if (v instanceof Integer || v instanceof Long) b.putLong(k, ((Number) v).longValue());
            else if (v instanceof Number) {
                double d = ((Number) v).doubleValue();
                if (d == Math.rint(d) && Math.abs(d) < 9.0e15) b.putLong(k, (long) d);
                else b.putDouble(k, d);
            } else if (v instanceof Boolean) b.putString(k, ((Boolean) v) ? "true" : "false");
            else if (v instanceof JSONArray && FirebaseAnalytics.Param.ITEMS.equals(k)) {
                JSONArray arr = (JSONArray) v;
                ArrayList<Bundle> items = new ArrayList<>();
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject it = arr.optJSONObject(i);
                    if (it != null) items.add(toBundle(it));
                }
                b.putParcelableArray(k, items.toArray(new Bundle[0]));
            }
        }
        return b;
    }
}
