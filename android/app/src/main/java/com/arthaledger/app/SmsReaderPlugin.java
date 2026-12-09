package com.arthaledger.app;

import android.Manifest;
import android.database.Cursor;
import android.provider.Telephony;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "SmsReader",
    permissions = {
        @Permission(
            alias = "sms",
            strings = { Manifest.permission.READ_SMS }
        )
    }
)
public class SmsReaderPlugin extends Plugin {

    @PluginMethod
    public void getSmsMessages(PluginCall call) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            requestPermissionForAlias("sms", call, "smsPermissionsCallback");
            return;
        }
        readSmsInbox(call);
    }

    @PermissionCallback
    private void smsPermissionsCallback(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            readSmsInbox(call);
        } else {
            call.reject("READ_SMS permission denied. Allow SMS permission in Android Settings -> Apps -> Semmai -> Permissions.");
        }
    }

    private void readSmsInbox(PluginCall call) {
        int limit = call.getInt("limit", 4000);
        long afterTimestamp = 0L;
        Double afterRaw = call.getDouble("afterTimestamp");
        if (afterRaw != null && afterRaw > 0) {
            afterTimestamp = afterRaw.longValue();
        }

        JSArray messages = new JSArray();
        String[] projection = new String[] {
            Telephony.Sms._ID,
            Telephony.Sms.ADDRESS,
            Telephony.Sms.BODY,
            Telephony.Sms.DATE
        };

        String selection = afterTimestamp > 0 ? Telephony.Sms.DATE + " >= ?" : null;
        String[] selectionArgs = afterTimestamp > 0 ? new String[] { String.valueOf(afterTimestamp) } : null;
        String sortOrder = Telephony.Sms.DATE + " DESC";

        Cursor cursor = null;
        try {
            cursor = getContext().getContentResolver().query(
                Telephony.Sms.Inbox.CONTENT_URI,
                projection,
                selection,
                selectionArgs,
                sortOrder
            );

            if (cursor != null) {
                int idIdx = cursor.getColumnIndex(Telephony.Sms._ID);
                int addrIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS);
                int bodyIdx = cursor.getColumnIndex(Telephony.Sms.BODY);
                int dateIdx = cursor.getColumnIndex(Telephony.Sms.DATE);

                int count = 0;
                while (cursor.moveToNext() && count < limit) {
                    String id = idIdx >= 0 ? cursor.getString(idIdx) : String.valueOf(count);
                    String address = addrIdx >= 0 ? cursor.getString(addrIdx) : "";
                    String body = bodyIdx >= 0 ? cursor.getString(bodyIdx) : "";
                    long dateMs = dateIdx >= 0 ? cursor.getLong(dateIdx) : 0L;

                    if (body == null || body.trim().isEmpty()) {
                        continue;
                    }

                    JSObject obj = new JSObject();
                    obj.put("id", id);
                    obj.put("address", address != null ? address : "");
                    obj.put("body", body);
                    obj.put("dateMs", dateMs);
                    messages.put(obj);
                    count++;
                }
            }

            JSObject ret = new JSObject();
            ret.put("messages", messages);
            call.resolve(ret);
        } catch (SecurityException secEx) {
            call.reject("SMS permission required: " + secEx.getMessage());
        } catch (Exception ex) {
            call.reject("Failed to read SMS inbox: " + ex.getMessage());
        } finally {
            if (cursor != null) {
                cursor.close();
            }
        }
    }
}
