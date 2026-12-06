package com.tbse.idlefantasy;

import android.app.Activity;
import android.util.Log;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Minimal Google Play Billing wrapper for one-time (INAPP) products.
 * JS name: "IdleBilling". Purchase outcomes are delivered via the "purchasesUpdated" event.
 */
@CapacitorPlugin(name = "IdleBilling")
public class BillingPlugin extends Plugin implements PurchasesUpdatedListener {

    private static final String TAG = "IdleBilling";
    private static final String EVENT = "purchasesUpdated";

    private BillingClient billingClient;
    private final Map<String, ProductDetails> productCache = new ConcurrentHashMap<>();
    private final List<PluginCall> pendingConnectCalls = new ArrayList<>();
    private boolean connecting = false;

    // ---------------------------------------------------------------- connection

    private synchronized BillingClient client() {
        if (billingClient == null) {
            billingClient = BillingClient.newBuilder(getContext())
                .setListener(this)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .enableAutoServiceReconnection()
                .build();
        }
        return billingClient;
    }

    private boolean isReady() {
        return billingClient != null && billingClient.isReady();
    }

    @PluginMethod
    public void connect(PluginCall call) {
        BillingClient c = client();
        if (c.isReady()) {
            JSObject ret = new JSObject();
            ret.put("available", true);
            ret.put("responseCode", BillingClient.BillingResponseCode.OK);
            call.resolve(ret);
            emitCurrentPurchases();
            return;
        }
        synchronized (pendingConnectCalls) {
            pendingConnectCalls.add(call);
            if (connecting) return;
            connecting = true;
        }
        c.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                int code = result.getResponseCode();
                boolean ok = code == BillingClient.BillingResponseCode.OK;
                List<PluginCall> calls;
                synchronized (pendingConnectCalls) {
                    connecting = false;
                    calls = new ArrayList<>(pendingConnectCalls);
                    pendingConnectCalls.clear();
                }
                for (PluginCall pc : calls) {
                    JSObject ret = new JSObject();
                    ret.put("available", ok);
                    ret.put("responseCode", code);
                    pc.resolve(ret);
                }
                if (ok) emitCurrentPurchases();
                else Log.w(TAG, "Billing setup failed: " + code + " " + result.getDebugMessage());
            }

            @Override
            public void onBillingServiceDisconnected() {
                // enableAutoServiceReconnection() re-establishes the connection on the next API call.
                Log.i(TAG, "Billing service disconnected");
            }
        });
    }

    /** Fetch every INAPP purchase the user holds and broadcast it, so JS can restore/finish them. */
    private void emitCurrentPurchases() {
        if (billingClient == null) return;
        billingClient.queryPurchasesAsync(
            QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
            (result, purchases) -> {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    Log.w(TAG, "queryPurchases failed: " + result.getResponseCode());
                    return;
                }
                JSObject ev = new JSObject();
                ev.put("snapshot", true);
                ev.put("purchases", toJsArray(purchases));
                notifyListeners(EVENT, ev);
            }
        );
    }

    // ---------------------------------------------------------------- products

    private interface DetailsCallback {
        void done(BillingResult result, List<ProductDetails> details);
    }

    private void fetchDetails(List<String> ids, DetailsCallback cb) {
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        for (String id : ids) {
            products.add(
                QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(id)
                    .setProductType(BillingClient.ProductType.INAPP)
                    .build()
            );
        }
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder().setProductList(products).build();
        client().queryProductDetailsAsync(params, (result, detailsResult) -> {
            List<ProductDetails> list = detailsResult != null && detailsResult.getProductDetailsList() != null
                ? detailsResult.getProductDetailsList()
                : Collections.emptyList();
            for (ProductDetails d : list) productCache.put(d.getProductId(), d);
            cb.done(result, list);
        });
    }

    private static ProductDetails.OneTimePurchaseOfferDetails offerOf(ProductDetails d) {
        List<ProductDetails.OneTimePurchaseOfferDetails> offers = d.getOneTimePurchaseOfferDetailsList();
        if (offers != null && !offers.isEmpty()) return offers.get(0);
        return d.getOneTimePurchaseOfferDetails();
    }

    @PluginMethod
    public void queryProducts(PluginCall call) {
        JSArray idsArr = call.getArray("ids");
        List<String> ids = new ArrayList<>();
        try {
            if (idsArr != null) ids = idsArr.toList();
        } catch (JSONException e) {
            call.reject("ids must be an array of strings");
            return;
        }
        if (ids.isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("products", new JSArray());
            call.resolve(ret);
            return;
        }
        fetchDetails(ids, (result, details) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                call.reject("queryProductDetails failed: " + result.getDebugMessage(), String.valueOf(result.getResponseCode()));
                return;
            }
            JSArray out = new JSArray();
            for (ProductDetails d : details) {
                JSObject p = new JSObject();
                p.put("id", d.getProductId());
                p.put("title", d.getTitle());
                p.put("name", d.getName());
                p.put("description", d.getDescription());
                ProductDetails.OneTimePurchaseOfferDetails offer = offerOf(d);
                if (offer != null) {
                    p.put("price", offer.getFormattedPrice());
                    p.put("priceMicros", offer.getPriceAmountMicros());
                    p.put("currency", offer.getPriceCurrencyCode());
                } else {
                    p.put("price", "");
                    p.put("priceMicros", 0);
                    p.put("currency", "");
                }
                out.put(p);
            }
            JSObject ret = new JSObject();
            ret.put("products", out);
            call.resolve(ret);
        });
    }

    // ---------------------------------------------------------------- purchase

    @PluginMethod
    public void purchase(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.reject("id is required");
            return;
        }
        ProductDetails cached = productCache.get(id);
        if (cached != null) {
            launch(call, cached);
            return;
        }
        fetchDetails(Collections.singletonList(id), (result, details) -> {
            ProductDetails d = productCache.get(id);
            if (d == null) {
                int code = result.getResponseCode() == BillingClient.BillingResponseCode.OK
                    ? BillingClient.BillingResponseCode.ITEM_UNAVAILABLE
                    : result.getResponseCode();
                JSObject ret = new JSObject();
                ret.put("launched", false);
                ret.put("responseCode", code);
                call.resolve(ret);
                return;
            }
            launch(call, d);
        });
    }

    private void launch(PluginCall call, ProductDetails d) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("No activity");
            return;
        }
        BillingFlowParams.ProductDetailsParams.Builder pdp = BillingFlowParams.ProductDetailsParams.newBuilder()
            .setProductDetails(d);
        ProductDetails.OneTimePurchaseOfferDetails offer = offerOf(d);
        if (offer != null && offer.getOfferToken() != null && !offer.getOfferToken().isEmpty()) {
            pdp.setOfferToken(offer.getOfferToken());
        }
        BillingFlowParams flowParams = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(Collections.singletonList(pdp.build()))
            .build();
        activity.runOnUiThread(() -> {
            BillingResult result = client().launchBillingFlow(activity, flowParams);
            int code = result.getResponseCode();
            JSObject ret = new JSObject();
            ret.put("launched", code == BillingClient.BillingResponseCode.OK);
            ret.put("responseCode", code);
            call.resolve(ret);
        });
    }

    @Override
    public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        int code = result.getResponseCode();
        JSObject ev = new JSObject();
        if (code == BillingClient.BillingResponseCode.OK) {
            ev.put("purchases", toJsArray(purchases));
            notifyListeners(EVENT, ev);
        } else if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            ev.put("purchases", new JSArray());
            ev.put("canceled", true);
            notifyListeners(EVENT, ev);
        } else if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            emitCurrentPurchases();
        } else {
            ev.put("purchases", new JSArray());
            ev.put("error", code);
            notifyListeners(EVENT, ev);
        }
    }

    // ---------------------------------------------------------------- restore / finish

    @PluginMethod
    public void getPurchases(PluginCall call) {
        client().queryPurchasesAsync(
            QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
            (result, purchases) -> {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    call.reject("queryPurchases failed: " + result.getDebugMessage(), String.valueOf(result.getResponseCode()));
                    return;
                }
                JSObject ret = new JSObject();
                ret.put("purchases", toJsArray(purchases));
                call.resolve(ret);
            }
        );
    }

    @PluginMethod
    public void finish(PluginCall call) {
        String token = call.getString("token");
        boolean consume = Boolean.TRUE.equals(call.getBoolean("consume", false));
        if (token == null || token.isEmpty()) {
            call.reject("token is required");
            return;
        }
        // Look the purchase up first so PENDING purchases are never consumed/acknowledged.
        client().queryPurchasesAsync(
            QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
            (qr, purchases) -> {
                Purchase match = null;
                if (purchases != null) {
                    for (Purchase p : purchases) {
                        if (token.equals(p.getPurchaseToken())) {
                            match = p;
                            break;
                        }
                    }
                }
                if (match != null && match.getPurchaseState() != Purchase.PurchaseState.PURCHASED) {
                    resolveFinish(call, false, BillingClient.BillingResponseCode.DEVELOPER_ERROR);
                    return;
                }
                if (consume) {
                    ConsumeParams params = ConsumeParams.newBuilder().setPurchaseToken(token).build();
                    client().consumeAsync(params, (r, t) ->
                        resolveFinish(call, r.getResponseCode() == BillingClient.BillingResponseCode.OK, r.getResponseCode()));
                } else {
                    if (match != null && match.isAcknowledged()) {
                        resolveFinish(call, true, BillingClient.BillingResponseCode.OK);
                        return;
                    }
                    AcknowledgePurchaseParams params = AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build();
                    client().acknowledgePurchase(params, r ->
                        resolveFinish(call, r.getResponseCode() == BillingClient.BillingResponseCode.OK, r.getResponseCode()));
                }
            }
        );
    }

    private static void resolveFinish(PluginCall call, boolean ok, int code) {
        JSObject ret = new JSObject();
        ret.put("ok", ok);
        ret.put("responseCode", code);
        call.resolve(ret);
    }

    // ---------------------------------------------------------------- helpers

    private static JSArray toJsArray(List<Purchase> purchases) {
        JSArray arr = new JSArray();
        if (purchases == null) return arr;
        for (Purchase p : purchases) arr.put(toJs(p));
        return arr;
    }

    private static JSObject toJs(Purchase p) {
        JSObject o = new JSObject();
        o.put("token", p.getPurchaseToken());
        String orderId = p.getOrderId();
        o.put("orderId", orderId != null ? orderId : JSObject.NULL);
        JSArray ids = new JSArray();
        for (String id : p.getProducts()) ids.put(id);
        o.put("productIds", ids);
        String state;
        switch (p.getPurchaseState()) {
            case Purchase.PurchaseState.PURCHASED: state = "purchased"; break;
            case Purchase.PurchaseState.PENDING: state = "pending"; break;
            default: state = "unspecified";
        }
        o.put("state", state);
        o.put("acknowledged", p.isAcknowledged());
        o.put("quantity", p.getQuantity());
        o.put("purchaseTime", p.getPurchaseTime());
        return o;
    }

    // ---------------------------------------------------------------- lifecycle

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        // Pending purchases may have completed while the app was in the background.
        if (isReady()) emitCurrentPurchases();
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        if (billingClient != null) {
            billingClient.endConnection();
            billingClient = null;
        }
        productCache.clear();
    }
}
