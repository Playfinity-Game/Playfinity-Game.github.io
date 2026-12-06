package de.playfinity.game;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onBackPressed() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            super.onBackPressed();
            return;
        }

        getBridge().getWebView().evaluateJavascript(
            "(function(){return !!(window.PlayfinityRouter && window.PlayfinityRouter.handleNativeBack && window.PlayfinityRouter.handleNativeBack());})()",
            handled -> {
                if (!"true".equals(handled)) {
                    MainActivity.super.onBackPressed();
                }
            }
        );
    }
}
