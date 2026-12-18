package com.tbse.idlefantasy;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.util.Log;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.InstallStateUpdatedListener;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.InstallStatus;
import com.google.android.play.core.install.model.UpdateAvailability;

/**
 * Google Play in-app updates (JS name "IdleAppUpdate", see src/appUpdate.ts). Todd 2026-12-12: while
 * he plays, an "Update" pill appears when the Play internal test track has a newer build; one tap
 * downloads it in the background (FLEXIBLE) and the game restarts into the new version.
 *
 * Every method resolves (never rejects) with at least {ok: boolean}; when Play cannot answer (the
 * side-by-side .debug build is not installed from Play, no Play Store, offline, ...) the answer is
 * {ok: false, reason}, and the game simply shows nothing.
 *
 * Events: "state" {status, bytes, total} on every install-state change of a flexible download;
 * "flowResult" {result: ok|canceled|failed, type} when Play's confirmation dialog closes.
 */
@CapacitorPlugin(name = "IdleAppUpdate")
public class InAppUpdatePlugin extends Plugin {

    private static final String TAG = "IdleAppUpdate";

    private AppUpdateManager manager;
    private ActivityResultLauncher<IntentSenderRequest> launcher;
    private AppUpdateInfo cached;
    private String pendingType = "";

    private final InstallStateUpdatedListener installListener = state -> {
        JSObject o = new JSObject();
        o.put("status", statusName(state.installStatus()));
        o.put("bytes", state.bytesDownloaded());
        o.put("total", state.totalBytesToDownload());
        notifyListeners("state", o);
    };

    @Override
    public void load() {
        try {
            manager = AppUpdateManagerFactory.create(getContext());
            manager.registerListener(installListener);
            Log.i(TAG, "AppUpdateManager ready");
        } catch (Throwable t) {
            Log.w(TAG, "AppUpdateManager unavailable: " + t);
            manager = null;
        }
        try {
            launcher = getActivity().registerForActivityResult(
                    new ActivityResultContracts.StartIntentSenderForResult(),
                    result -> {
                        JSObject o = new JSObject();
                        int rc = result.getResultCode();
                        o.put("result", rc == Activity.RESULT_OK ? "ok" : rc == Activity.RESULT_CANCELED ? "canceled" : "failed");
                        o.put("type", pendingType);
                        notifyListeners("flowResult", o);
                    });
        } catch (Throwable t) {
            Log.w(TAG, "update launcher unavailable: " + t);
            launcher = null;
        }
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        if (manager != null) {
            try { manager.unregisterListener(installListener); } catch (Throwable ignored) { }
        }
    }

    private static String statusName(int s) {
        switch (s) {
            case InstallStatus.PENDING: return "pending";
            case InstallStatus.DOWNLOADING: return "downloading";
            case InstallStatus.DOWNLOADED: return "downloaded";
            case InstallStatus.INSTALLING: return "installing";
            case InstallStatus.INSTALLED: return "installed";
            case InstallStatus.FAILED: return "failed";
            case InstallStatus.CANCELED: return "canceled";
            default: return "unknown";
        }
    }

    private static JSObject fail(String reason) {
        Log.w(TAG, "update check/flow failed: " + reason);
        JSObject o = new JSObject();
        o.put("ok", false);
        o.put("reason", reason == null ? "unknown" : reason);
        return o;
    }

    private JSObject describe(AppUpdateInfo info) {
        JSObject o = new JSObject();
        o.put("ok", true);
        int a = info.updateAvailability();
        String availability = a == UpdateAvailability.UPDATE_AVAILABLE ? "available"
                : a == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS ? "in_progress"
                : a == UpdateAvailability.UPDATE_NOT_AVAILABLE ? "none" : "unknown";
        o.put("availability", availability);
        o.put("installStatus", statusName(info.installStatus()));
        o.put("flexibleAllowed", info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE));
        o.put("immediateAllowed", info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE));
        o.put("versionCode", info.availableVersionCode());
        o.put("stalenessDays", info.clientVersionStalenessDays() == null ? -1 : info.clientVersionStalenessDays());
        Log.i(TAG, "Play update info: availability=" + availability + " availableVersionCode=" + info.availableVersionCode()
                + " installStatus=" + statusName(info.installStatus()) + " flexibleAllowed=" + info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)
                + " immediateAllowed=" + info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE) + " priority=" + info.updatePriority()
                + " staleness=" + info.clientVersionStalenessDays());
        return o;
    }

    /** Ask Play whether a newer version is available. */
    @PluginMethod
    public void check(PluginCall call) {
        if (manager == null) { call.resolve(fail("no_manager")); return; }
        try {
            manager.getAppUpdateInfo()
                    .addOnSuccessListener(info -> { cached = info; call.resolve(describe(info)); })
                    .addOnFailureListener(e -> call.resolve(fail(e.getClass().getSimpleName() + ": " + e.getMessage())));
        } catch (Throwable t) {
            call.resolve(fail(t.getClass().getSimpleName()));
        }
    }

    private void start(PluginCall call, int type, String typeName) {
        if (manager == null || launcher == null) { call.resolve(fail("no_manager")); return; }
        Activity activity = getActivity();
        if (activity == null) { call.resolve(fail("no_activity")); return; }
        // Always re-read the info: a stale AppUpdateInfo can make startUpdateFlow fail.
        try {
            manager.getAppUpdateInfo()
                    .addOnSuccessListener(info -> {
                        cached = info;
                        boolean downloaded = info.installStatus() == InstallStatus.DOWNLOADED;
                        boolean inProgress = info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS;
                        boolean available = info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE;
                        if (downloaded) {
                            JSObject o = new JSObject();
                            o.put("ok", true);
                            o.put("started", false);
                            o.put("downloaded", true);
                            call.resolve(o);
                            return;
                        }
                        if (!(available || inProgress) || !info.isUpdateTypeAllowed(type)) {
                            JSObject o = fail(!(available || inProgress) ? "not_available" : "type_not_allowed");
                            o.put("flexibleAllowed", info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE));
                            o.put("immediateAllowed", info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE));
                            call.resolve(o);
                            return;
                        }
                        activity.runOnUiThread(() -> {
                            try {
                                pendingType = typeName;
                                boolean started = manager.startUpdateFlowForResult(info, launcher,
                                        AppUpdateOptions.newBuilder(type).build());
                                JSObject o = new JSObject();
                                o.put("ok", started);
                                o.put("started", started);
                                if (!started) o.put("reason", "not_started");
                                call.resolve(o);
                            } catch (Throwable t) {
                                call.resolve(fail(t.getClass().getSimpleName()));
                            }
                        });
                    })
                    .addOnFailureListener(e -> call.resolve(fail(e.getClass().getSimpleName())));
        } catch (Throwable t) {
            call.resolve(fail(t.getClass().getSimpleName()));
        }
    }

    /** Start a FLEXIBLE update: Play asks once, then downloads in the background while the game runs. */
    @PluginMethod
    public void startFlexible(PluginCall call) { start(call, AppUpdateType.FLEXIBLE, "flexible"); }

    /** Start an IMMEDIATE update: Play's full-screen flow downloads, installs and restarts. */
    @PluginMethod
    public void startImmediate(PluginCall call) { start(call, AppUpdateType.IMMEDIATE, "immediate"); }

    // ---- resume after update (src/resumeAfterUpdate.ts) ------------------------------------------
    // The "skip the splash on the relaunch" flag, kept here because localStorage is not on disk when
    // setItem returns: the WebView commits it later (rate limited, about once a minute when the page
    // writes often), and Play kills the process a moment after completeUpdate(). commit() is
    // synchronous: when setResume resolves, the flag is on disk and survives the kill and the update.

    private static final String PREFS = "idle_update";
    private static final String RESUME_AT = "resumeAt";

    private SharedPreferences prefs() { return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    private long versionCode() {
        try {
            PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
        } catch (Throwable t) {
            return -1;
        }
    }

    /** Set the flag ({at: ms}) and write it to disk now. */
    @PluginMethod
    public void setResume(PluginCall call) {
        JSObject o = new JSObject();
        try {
            Double at = call.getDouble("at");
            long v = at == null ? System.currentTimeMillis() : at.longValue();
            boolean ok = prefs().edit().putLong(RESUME_AT, v).commit();
            Log.i(TAG, "resume flag set at=" + v + " ok=" + ok);
            o.put("ok", ok);
        } catch (Throwable t) {
            o.put("ok", false);
            o.put("reason", t.getClass().getSimpleName());
        }
        call.resolve(o);
    }

    /** The update was cancelled or failed: the next launch is a normal one. */
    @PluginMethod
    public void clearResume(PluginCall call) {
        JSObject o = new JSObject();
        try { o.put("ok", prefs().edit().remove(RESUME_AT).commit()); } catch (Throwable t) { o.put("ok", false); }
        call.resolve(o);
    }

    /** On boot: read and ALWAYS remove the flag ({at: 0} when none), with this app's versionCode. */
    @PluginMethod
    public void takeResume(PluginCall call) {
        JSObject o = new JSObject();
        try {
            SharedPreferences p = prefs();
            long at = p.getLong(RESUME_AT, 0L);
            if (at != 0L) p.edit().remove(RESUME_AT).commit();
            o.put("ok", true);
            o.put("at", at);
            o.put("versionCode", versionCode());
            Log.i(TAG, "resume flag taken at=" + at + " versionCode=" + versionCode());
        } catch (Throwable t) {
            o.put("ok", false);
            o.put("reason", t.getClass().getSimpleName());
        }
        call.resolve(o);
    }

    @PluginMethod
    public void openStore(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) { call.resolve(fail("no_activity")); return; }
        Uri listing = Uri.parse("https://play.google.com/store/apps/details?id=" + activity.getPackageName());
        try {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, listing).setPackage("com.android.vending"));
            } catch (android.content.ActivityNotFoundException missing) {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, listing));
            }
            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
        } catch (RuntimeException e) {
            call.resolve(fail(e.getClass().getSimpleName()));
        }
    }

    /** Install a downloaded flexible update and restart the app. Save the game BEFORE calling this. */
    @PluginMethod
    public void complete(PluginCall call) {
        if (manager == null) { call.resolve(fail("no_manager")); return; }
        try {
            manager.completeUpdate()
                    .addOnSuccessListener(v -> { JSObject o = new JSObject(); o.put("ok", true); call.resolve(o); })
                    .addOnFailureListener(e -> call.resolve(fail(e.getClass().getSimpleName())));
        } catch (Throwable t) {
            call.resolve(fail(t.getClass().getSimpleName()));
        }
    }
}
