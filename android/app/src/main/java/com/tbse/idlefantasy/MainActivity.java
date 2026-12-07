package com.tbse.idlefantasy;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BillingPlugin.class);
        registerPlugin(PlayGamesPlugin.class);
        PlayGamesPlugin.initialize(this); // no-op until games_ids.xml has a real project id
        registerPlugin(AnalyticsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
