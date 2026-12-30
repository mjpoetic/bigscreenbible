package com.bigscreenbible.app;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Arrays;
import java.util.Date;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

@CapacitorPlugin(name = "BSBWidget")
public class BSBWidgetPlugin extends Plugin {
    @PluginMethod
    public void sync(PluginCall call) {
        try {
            store(getContext(), call.getData());
            call.resolve();
        } catch (JSONException error) { call.reject("Could not share widget data", error); }
    }

    // Pause and foreground updates replace the same snapshot. Missing fields
    // intentionally clear the previous selection, including on account changes.
    static void store(Context context, JSONObject data) throws JSONException {
        JSONObject snapshot = new JSONObject();
        snapshot.put("current", Math.max(0, Math.min(data.optInt("current", 0), 100000)));
        snapshot.put("lastVisit", data.optString("lastVisit", ""));
        JSONArray input = data.optJSONArray("days");
        JSONArray days = new JSONArray();
        if (input != null) {
            for (int i = Math.max(0, input.length() - 400); i < input.length(); i++) days.put(input.getString(i));
        }
        snapshot.put("days", days);
        JSONObject favorite = data.optJSONObject("favorite");
        if (ScriptureWidgetProvider.validFavorite(favorite)) snapshot.put("favorite", widgetVerse(favorite));
        JSONObject daily = data.optJSONObject("daily");
        if (ScriptureWidgetProvider.validFavorite(daily) && ScriptureWidgetProvider.day(new Date()).equals(daily.optString("day"))) {
            snapshot.put("daily", widgetVerse(daily));
        }
        String font = data.optString("fontFamily", "Literata");
        if (!Arrays.asList("Literata", "Lora", "Inter", "Source Sans 3").contains(font)) font = "Literata";
        snapshot.put("fontFamily", font);
        String background = data.optString("background", "");
        if (background.matches("#[0-9a-fA-F]{6}")) snapshot.put("background", background);
        SharedPreferences prefs = ScriptureWidgetProvider.prefs(context);
        String value = snapshot.toString();
        if (value.equals(prefs.getString("snapshot", ""))) return;
        prefs.edit().putString("snapshot", value).apply();
        ScriptureWidgetProvider.updateAll(context);
    }

    private static JSONObject widgetVerse(JSONObject verse) throws JSONException {
        return new JSONObject(verse, new String[] {
            "reference", "text", "source", "day", "version", "linkReference", "verses"
        });
    }
}
