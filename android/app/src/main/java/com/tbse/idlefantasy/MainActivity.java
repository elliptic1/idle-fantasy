package com.tbse.idlefantasy;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BillingPlugin.class);
        registerPlugin(AnalyticsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
