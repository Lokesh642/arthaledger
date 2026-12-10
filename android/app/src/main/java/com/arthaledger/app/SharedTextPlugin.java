package com.arthaledger.app;

import android.content.Context;
import android.content.Intent;
import android.view.inputmethod.InputMethodManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SharedText")
public class SharedTextPlugin extends Plugin {

    private String pendingSharedText = "";

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        captureIntentText(intent, true);
    }

    @Override
    public void load() {
        super.load();
        if (getActivity() != null) {
            captureIntentText(getActivity().getIntent(), false);
        }
    }

    private void captureIntentText(Intent intent, boolean notify) {
        if (intent == null) return;
        if (Intent.ACTION_SEND.equals(intent.getAction()) && "text/plain".equals(intent.getType())) {
            String text = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (text != null && !text.trim().isEmpty()) {
                pendingSharedText = text;
                intent.removeExtra(Intent.EXTRA_TEXT);
                if (notify) {
                    JSObject data = new JSObject();
                    data.put("text", pendingSharedText);
                    notifyListeners("sharedTextReceived", data);
                }
            }
        }
    }

    @PluginMethod
    public void consumePendingText(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("text", pendingSharedText != null ? pendingSharedText : "");
        pendingSharedText = "";
        call.resolve(ret);
    }

    @PluginMethod
    public void focusKeyboard(PluginCall call) {
        if (getActivity() == null || getBridge() == null || getBridge().getWebView() == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                getBridge().getWebView().requestFocus();
                InputMethodManager imm = (InputMethodManager) getActivity().getSystemService(Context.INPUT_METHOD_SERVICE);
                if (imm != null) {
                    imm.showSoftInput(getBridge().getWebView(), InputMethodManager.SHOW_IMPLICIT);
                }
            } catch (Exception ignored) {
            }
            call.resolve();
        });
    }
}
