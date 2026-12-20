package com.tbse.idlefantasy;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;

import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import com.google.android.gms.games.PlayersClient;
import java.util.ArrayList;
import java.util.Arrays;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.common.images.ImageManager;
import com.google.android.gms.games.AuthenticationResult;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.PlayGamesSdk;
import com.google.android.gms.games.Player;
import com.google.android.gms.games.SnapshotsClient;
import com.google.android.gms.games.snapshot.Snapshot;
import com.google.android.gms.games.snapshot.SnapshotMetadata;
import com.google.android.gms.games.snapshot.SnapshotMetadataChange;
import com.google.android.gms.tasks.Task;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Google Play Games Services v2 bridge. JS name: "PlayGames" (src/games/plugin.ts).
 *
 * Rules: every call resolves (never rejects, never hangs: a watchdog resolves after a timeout), nothing
 * blocks or prompts at launch (v2 signs players in automatically; signIn() is only for the settings
 * button), and when Play Games is unconfigured (game_services_project_id still a placeholder), missing
 * or failing, calls quietly resolve with {signedIn:false} / {ok:false}.
 *
 * Local keys map to string resources mechanically: achievement_<key>, leaderboard_<key> (games_ids.xml).
 */
@CapacitorPlugin(name = "PlayGames")
public class PlayGamesPlugin extends Plugin {

    private static final String TAG = "PlayGames";
    // The slot may have changed on another device since the JS conflict check.
    private volatile byte[] lastRead;
    private static final String EVENT = "signInChanged";
    private static final String SNAPSHOT_NAME = "idle-fantasy-main";
    private static final long TIMEOUT_MS = 30_000;
    private static final int MAX_CONFLICT_ROUNDS = 5;
    private static boolean initialized = false;
    private static boolean loggedUnconfigured = false;

    private final Handler main = new Handler(Looper.getMainLooper());
    private Boolean lastSignedIn = null;

    // ---------------------------------------------------------------- setup

    /**
     * True when the build enabled Play Games (gradle -PplayGames=on sets the play_games_enabled resource) AND
     * games_ids.xml holds a real (numeric) project id. Default builds keep the SDK uninitialised: no sign-in, no network.
     */
    public static boolean isConfigured(Context ctx) {
        try {
            int flag = ctx.getResources().getIdentifier("play_games_enabled", "bool", ctx.getPackageName());
            boolean enabled = flag != 0 && ctx.getResources().getBoolean(flag);
            int id = ctx.getResources().getIdentifier("game_services_project_id", "string", ctx.getPackageName());
            String v = id == 0 ? "" : ctx.getString(id).trim();
            boolean ok = enabled && v.matches("\\d{4,}");
            if (!ok && !loggedUnconfigured) {
                loggedUnconfigured = true;
                Log.i(TAG, "Play Games off (build flag -PplayGames=on not set, or game_services_project_id is a placeholder); all calls no-op.");
            }
            return ok;
        } catch (Exception e) {
            return false;
        }
    }

    /** Called from MainActivity.onCreate (Google's documented v2 setup). Safe to call repeatedly. */
    public static synchronized void initialize(Context ctx) {
        if (initialized || !isConfigured(ctx)) return;
        try {
            PlayGamesSdk.initialize(ctx.getApplicationContext());
            initialized = true;
        } catch (Throwable t) {
            Log.w(TAG, "PlayGamesSdk.initialize failed; Play Games disabled for this session", t);
        }
    }

    private boolean ready() {
        initialize(getContext());
        return initialized && getActivity() != null;
    }

    @Override
    public void load() {
        // Observe the automatic launch sign-in without prompting.
        main.postDelayed(this::refreshAuth, 1500);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        // The player may have signed in/out in the Play Games app or in the achievements UI.
        refreshAuth();
    }

    private void refreshAuth() {
        if (!ready()) return;
        try {
            PlayGames.getGamesSignInClient(getActivity()).isAuthenticated()
                .addOnCompleteListener(t -> emitIfChanged(authenticated(t)));
        } catch (Throwable t) {
            Log.w(TAG, "isAuthenticated failed", t);
        }
    }

    private static boolean authenticated(Task<AuthenticationResult> t) {
        try {
            return t.isSuccessful() && t.getResult() != null && t.getResult().isAuthenticated();
        } catch (Throwable e) {
            return false;
        }
    }

    private void emitIfChanged(boolean signedIn) {
        if (lastSignedIn != null && lastSignedIn == signedIn) return;
        lastSignedIn = signedIn;
        JSObject e = new JSObject();
        e.put("signedIn", signedIn);
        e.put("available", true);
        if (!signedIn) e.put("reason", "signed-out");
        notifyListeners(EVENT, e, true);
    }

    // ---------------------------------------------------------------- once-only resolution

    /** Resolves a call exactly once: from a result, a failure, or the watchdog timeout. */
    private final class Once {
        private final PluginCall call;
        private final AtomicBoolean done = new AtomicBoolean(false);

        Once(PluginCall call, JSObject onTimeout) {
            this.call = call;
            main.postDelayed(() -> resolve(onTimeout), TIMEOUT_MS);
        }

        void resolve(JSObject o) {
            if (done.compareAndSet(false, true)) call.resolve(o);
        }
    }

    private static JSObject notSignedIn(String reason) {
        JSObject o = new JSObject();
        o.put("signedIn", false);
        o.put("available", !"unconfigured".equals(reason) && !"unavailable".equals(reason));
        o.put("reason", reason);
        return o;
    }

    private static JSObject ok(boolean ok, String reason) {
        JSObject o = new JSObject();
        o.put("ok", ok);
        if (reason != null) o.put("reason", reason);
        return o;
    }

    private String unavailableReason() {
        return isConfigured(getContext()) ? "unavailable" : "unconfigured";
    }

    /** Real Play id for a local key, or null if missing / still a placeholder. */
    private String idFor(String prefix, String key) {
        if (key == null || !key.matches("[a-z0-9_]+")) return null;
        Context ctx = getContext();
        int res = ctx.getResources().getIdentifier(prefix + key, "string", ctx.getPackageName());
        if (res == 0) return null;
        String v = ctx.getString(res).trim();
        return v.isEmpty() || v.startsWith("REPLACE_") ? null : v;
    }

    // ---------------------------------------------------------------- sign-in & player

    @PluginMethod
    public void isSignedIn(PluginCall call) {
        if (!ready()) { call.resolve(notSignedIn(unavailableReason())); return; }
        Once once = new Once(call, notSignedIn("timeout"));
        try {
            PlayGames.getGamesSignInClient(getActivity()).isAuthenticated().addOnCompleteListener(t -> {
                boolean s = authenticated(t);
                lastSignedIn = s;
                if (s) loadPlayer(p -> once.resolve(p == null ? notSignedIn("player-unavailable") : withPlayer(signedIn(), p)));
                else once.resolve(notSignedIn("signed-out"));
            });
        } catch (Throwable t) {
            once.resolve(notSignedIn("error"));
        }
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        if (!ready()) { call.resolve(notSignedIn(unavailableReason())); return; }
        AtomicBoolean done = new AtomicBoolean(false);
        // Longer watchdog: the account picker / consent screen may be open for a while.
        main.postDelayed(() -> { if (done.compareAndSet(false, true)) call.resolve(notSignedIn("timeout")); }, 110_000);
        try {
            PlayGames.getGamesSignInClient(getActivity()).signIn().addOnCompleteListener(t -> {
                boolean s = authenticated(t);
                emitIfChanged(s);
                if (!s) {
                    if (done.compareAndSet(false, true)) call.resolve(notSignedIn(t.isSuccessful() ? "canceled" : "error"));
                    return;
                }
                loadPlayer(p -> { if (done.compareAndSet(false, true)) call.resolve(withPlayer(signedIn(), p)); });
            });
        } catch (Throwable t) {
            if (done.compareAndSet(false, true)) call.resolve(notSignedIn("error"));
        }
    }

    @PluginMethod
    public void getPlayer(PluginCall call) {
        if (!ready()) { call.resolve(notSignedIn(unavailableReason())); return; }
        Once once = new Once(call, notSignedIn("timeout"));
        loadPlayer(p -> once.resolve(p == null ? notSignedIn("signed-out") : withPlayer(signedIn(), p)));
    }

    private static JSObject signedIn() {
        JSObject o = new JSObject();
        o.put("signedIn", true);
        o.put("available", true);
        return o;
    }

    private static JSObject withPlayer(JSObject o, JSObject player) {
        if (player != null) o.put("player", player);
        return o;
    }

    private interface PlayerCallback { void done(JSObject player); }

    /** Display name + avatar (loaded through ImageManager into a data: URL the WebView can show). */
    private void loadPlayer(PlayerCallback cb) {
        try {
            PlayGames.getPlayersClient(getActivity()).getCurrentPlayer().addOnCompleteListener(t -> {
                Player p;
                try { p = t.isSuccessful() ? t.getResult() : null; } catch (Throwable e) { p = null; }
                if (p == null) { cb.done(null); return; }
                JSObject o = new JSObject();
                o.put("id", p.getPlayerId());
                o.put("name", p.getDisplayName());
                Uri icon = p.getIconImageUri();
                if (icon == null) { cb.done(o); return; }
                AtomicBoolean sent = new AtomicBoolean(false);
                main.postDelayed(() -> { if (sent.compareAndSet(false, true)) cb.done(o); }, 5_000);
                main.post(() -> {
                    try {
                        ImageManager.create(getContext()).loadImage((uri, drawable, requested) -> {
                            String url = dataUrl(drawable);
                            if (url != null) o.put("avatar", url);
                            if (sent.compareAndSet(false, true)) cb.done(o);
                        }, icon);
                    } catch (Throwable e) {
                        if (sent.compareAndSet(false, true)) cb.done(o);
                    }
                });
            });
        } catch (Throwable t) {
            cb.done(null);
        }
    }

    private static String dataUrl(Drawable d) {
        if (d == null) return null;
        try {
            Bitmap bmp;
            if (d instanceof BitmapDrawable && ((BitmapDrawable) d).getBitmap() != null) {
                bmp = ((BitmapDrawable) d).getBitmap();
            } else {
                int w = Math.max(1, Math.min(256, d.getIntrinsicWidth()));
                int h = Math.max(1, Math.min(256, d.getIntrinsicHeight()));
                bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                Canvas c = new Canvas(bmp);
                d.setBounds(0, 0, w, h);
                d.draw(c);
            }
            if (bmp.getWidth() > 128) bmp = Bitmap.createScaledBitmap(bmp, 128, 128 * bmp.getHeight() / bmp.getWidth(), true);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.PNG, 100, out);
            return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Throwable t) {
            return null;
        }
    }

    // ---------------------------------------------------------------- achievements & leaderboards

    private void track(PluginCall call, Task<?> task) {
        Once once = new Once(call, ok(false, "timeout"));
        task.addOnCompleteListener(t -> once.resolve(ok(t.isSuccessful(), t.isSuccessful() ? null : "error")));
    }

    @PluginMethod
    public void unlockAchievement(PluginCall call) {
        if (!ready()) { call.resolve(ok(false, unavailableReason())); return; }
        String id = idFor("achievement_", call.getString("key"));
        if (id == null) { call.resolve(ok(false, "unknown-id")); return; }
        try { track(call, PlayGames.getAchievementsClient(getActivity()).unlockImmediate(id)); }
        catch (Throwable t) { call.resolve(ok(false, "error")); }
    }

    @PluginMethod
    public void incrementAchievement(PluginCall call) {
        if (!ready()) { call.resolve(ok(false, unavailableReason())); return; }
        String id = idFor("achievement_", call.getString("key"));
        int steps = call.getInt("steps", 1);
        if (id == null || steps <= 0) { call.resolve(ok(false, "unknown-id")); return; }
        try { track(call, PlayGames.getAchievementsClient(getActivity()).incrementImmediate(id, steps)); }
        catch (Throwable t) { call.resolve(ok(false, "error")); }
    }

    /** Idempotent incremental progress: Play keeps the max of current and requested steps. */
    @PluginMethod
    public void setAchievementSteps(PluginCall call) {
        if (!ready()) { call.resolve(ok(false, unavailableReason())); return; }
        String id = idFor("achievement_", call.getString("key"));
        int steps = call.getInt("steps", 0);
        if (id == null || steps <= 0) { call.resolve(ok(false, "unknown-id")); return; }
        try { track(call, PlayGames.getAchievementsClient(getActivity()).setStepsImmediate(id, steps)); }
        catch (Throwable t) { call.resolve(ok(false, "error")); }
    }

    @PluginMethod
    public void submitScore(PluginCall call) {
        if (!ready()) { call.resolve(ok(false, unavailableReason())); return; }
        String id = idFor("leaderboard_", call.getString("key"));
        Double score = call.getDouble("score");
        if (id == null || score == null || score < 0) { call.resolve(ok(false, "unknown-id")); return; }
        try { track(call, PlayGames.getLeaderboardsClient(getActivity()).submitScoreImmediate(id, (long) Math.floor(score))); }
        catch (Throwable t) { call.resolve(ok(false, "error")); }
    }

    private void showIntent(PluginCall call, Task<Intent> task) {
        Once once = new Once(call, ok(false, "timeout"));
        task.addOnCompleteListener(t -> {
            Activity a = getActivity();
            if (!t.isSuccessful() || a == null) { once.resolve(ok(false, "error")); return; }
            try {
                a.startActivityForResult(t.getResult(), 9101);
                once.resolve(ok(true, null));
            } catch (Throwable e) {
                once.resolve(ok(false, "error"));
            }
        });
    }

    @PluginMethod
    public void showFriends(PluginCall call) {
        if (!ready()) { call.resolve(ok(false, unavailableReason())); return; }
        try {
            PlayGames.getPlayersClient(getActivity()).getPlayerSearchIntent().addOnCompleteListener(task -> {
                if (!task.isSuccessful()) { call.resolve(ok(false, "search-unavailable")); return; }
                try { startActivityForResult(call, task.getResult(), "playerSelected"); }
                catch (Exception e) { call.resolve(ok(false, "search-unavailable")); }
            });
        } catch (Exception e) { call.resolve(ok(false, "search-unavailable")); }
    }

    @ActivityCallback
    private void playerSelected(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null) {
            call.resolve(ok(true, null));
            return;
        }
        try {
            ArrayList<Player> players = data.getParcelableArrayListExtra(PlayersClient.EXTRA_PLAYER_SEARCH_RESULTS);
            if (players == null || players.isEmpty()) { call.resolve(ok(true, null)); return; }
            showIntent(call, PlayGames.getPlayersClient(getActivity()).getCompareProfileIntent(players.get(0)));
        } catch (Exception e) { call.resolve(ok(false, "profile-unavailable")); }
    }

    @PluginMethod
    public void showAchievements(PluginCall call) {
        if (!ready()) { call.resolve(ok(false, unavailableReason())); return; }
        try { showIntent(call, PlayGames.getAchievementsClient(getActivity()).getAchievementsIntent()); }
        catch (Throwable t) { call.resolve(ok(false, "error")); }
    }

    @PluginMethod
    public void showLeaderboards(PluginCall call) {
        if (!ready()) { call.resolve(ok(false, unavailableReason())); return; }
        try { showIntent(call, PlayGames.getLeaderboardsClient(getActivity()).getAllLeaderboardsIntent()); }
        catch (Throwable t) { call.resolve(ok(false, "error")); }
    }

    @PluginMethod
    public void showLeaderboard(PluginCall call) {
        if (!ready()) { call.resolve(ok(false, unavailableReason())); return; }
        String id = idFor("leaderboard_", call.getString("key"));
        if (id == null) { call.resolve(ok(false, "unknown-id")); return; }
        try { showIntent(call, PlayGames.getLeaderboardsClient(getActivity()).getLeaderboardIntent(id)); }
        catch (Throwable t) { call.resolve(ok(false, "error")); }
    }

    // ---------------------------------------------------------------- saved games

    private interface SnapshotCallback { void done(Snapshot snapshot, String error); }

    /**
     * Conflict rule (mirrors src/games/cloud.ts compareSaves): higher progressValue wins, ties go to the
     * newer last-modified time.
     */
    static boolean prefer(SnapshotMetadata a, SnapshotMetadata b) {
        if (a.getProgressValue() != b.getProgressValue()) return a.getProgressValue() > b.getProgressValue();
        return a.getLastModifiedTimestamp() >= b.getLastModifiedTimestamp();
    }

    private void openSnapshot(SnapshotsClient client, SnapshotCallback cb) {
        client.open(SNAPSHOT_NAME, true, SnapshotsClient.RESOLUTION_POLICY_MANUAL)
            .addOnCompleteListener(t -> handleOpen(client, t, 0, cb));
    }

    private void handleOpen(SnapshotsClient client, Task<SnapshotsClient.DataOrConflict<Snapshot>> t, int round, SnapshotCallback cb) {
        try {
            if (!t.isSuccessful() || t.getResult() == null) { cb.done(null, "error"); return; }
            SnapshotsClient.DataOrConflict<Snapshot> r = t.getResult();
            if (!r.isConflict()) { cb.done(r.getData(), null); return; }
            if (round >= MAX_CONFLICT_ROUNDS) { cb.done(null, "conflict"); return; }
            SnapshotsClient.SnapshotConflict c = r.getConflict();
            Snapshot a = c.getSnapshot();
            Snapshot b = c.getConflictingSnapshot();
            Snapshot pick = prefer(a.getMetadata(), b.getMetadata()) ? a : b;
            client.resolveConflict(c.getConflictId(), pick)
                .addOnCompleteListener(t2 -> handleOpen(client, t2, round + 1, cb));
        } catch (Throwable e) {
            cb.done(null, "error");
        }
    }

    @PluginMethod
    public void loadGame(PluginCall call) {
        if (!ready()) { call.resolve(ok(false, unavailableReason())); return; }
        Once once = new Once(call, ok(false, "timeout"));
        try {
            SnapshotsClient client = PlayGames.getSnapshotsClient(getActivity());
            openSnapshot(client, (snap, err) -> {
                if (snap == null) { once.resolve(ok(false, err)); return; }
                try {
                    byte[] bytes = snap.getSnapshotContents().readFully();
                    SnapshotMetadata m = snap.getMetadata();
                    JSObject o = ok(true, null);
                    lastRead = bytes == null ? new byte[0] : bytes;
                    boolean found = bytes != null && bytes.length > 0;
                    o.put("found", found);
                    if (found) {
                        o.put("data", new String(bytes, StandardCharsets.UTF_8));
                        o.put("progressValue", m.getProgressValue());
                        o.put("modified", m.getLastModifiedTimestamp());
                        o.put("device", m.getDeviceName());
                        o.put("description", m.getDescription());
                    }
                    client.discardAndClose(snap);
                    once.resolve(o);
                } catch (Throwable e) {
                    try { client.discardAndClose(snap); } catch (Throwable ignored) { }
                    once.resolve(ok(false, "read-error"));
                }
            });
        } catch (Throwable t) {
            once.resolve(ok(false, "error"));
        }
    }

    @PluginMethod
    public void saveGame(PluginCall call) {
        if (!ready()) { call.resolve(ok(false, unavailableReason())); return; }
        String data = call.getString("data");
        if (data == null || data.isEmpty()) { call.resolve(ok(false, "empty")); return; }
        String description = call.getString("description", "Idle Fantasy");
        long progress = (long) Math.floor(call.getDouble("progressValue", 0.0));
        Double played = call.getDouble("playedTimeMillis");
        Once once = new Once(call, ok(false, "timeout"));
        try {
            SnapshotsClient client = PlayGames.getSnapshotsClient(getActivity());
            openSnapshot(client, (snap, err) -> {
                if (snap == null) { once.resolve(ok(false, err)); return; }
                try {
                    byte[] current = snap.getSnapshotContents().readFully();
                    if (!Arrays.equals(lastRead, current == null ? new byte[0] : current)) {
                        client.discardAndClose(snap);
                        once.resolve(ok(false, "cloud-changed"));
                        return;
                    }
                    byte[] bytes = data.getBytes(StandardCharsets.UTF_8);
                    client.getMaxDataSize().addOnCompleteListener(size -> {
                        try {
                            if (size.isSuccessful() && size.getResult() != null && bytes.length > size.getResult()) {
                                client.discardAndClose(snap);
                                once.resolve(ok(false, "too-large"));
                                return;
                            }
                            snap.getSnapshotContents().writeBytes(bytes);
                            SnapshotMetadataChange.Builder change = new SnapshotMetadataChange.Builder()
                                .setDescription(description)
                                .setProgressValue(progress);
                            if (played != null && played > 0) change.setPlayedTimeMillis(played.longValue());
                            client.commitAndClose(snap, change.build())
                                .addOnCompleteListener(t -> {
                                    if (t.isSuccessful()) lastRead = bytes;
                                    once.resolve(ok(t.isSuccessful(), t.isSuccessful() ? null : "commit-error"));
                                });
                        } catch (Throwable e) {
                            try { client.discardAndClose(snap); } catch (Throwable ignored) { }
                            once.resolve(ok(false, "write-error"));
                        }
                    });
                } catch (Throwable e) {
                    try { client.discardAndClose(snap); } catch (Throwable ignored) { }
                    once.resolve(ok(false, "write-error"));
                }
            });
        } catch (Throwable t) {
            once.resolve(ok(false, "error"));
        }
    }
}
