package com.bigscreenbible.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.AtomicFile;
import android.util.Log;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.appcompat.app.AlertDialog;
import androidx.webkit.ScriptHandler;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.JSExport;
import com.getcapacitor.PluginHandle;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

final class BSBOfflineReader {
    private static final String TAG = "BSBOfflineReader";
    private static final String LIVE = "https://bigscreenbible.com";
    private static final String LOCAL = "https://localhost";
    private static final Set<String> ORIGINS = new HashSet<>(Arrays.asList(LIVE, LOCAL));
    private static final int MAX_SNAPSHOT_BYTES = 10 * 1024 * 1024;

    private final MainActivity activity;
    private final WebView webView;
    private final AtomicFile stateFile;
    private final ConnectivityManager connectivity;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable startupTimeout = this::loadFailed;
    private final Runnable connectionCheck = this::checkConnection;
    private String template;
    private String manifest;
    private String snapshot;
    private ScriptHandler stateScript;
    private ScriptHandler capacitorScript;
    private AlertDialog alert;
    private boolean resumed;
    private boolean destroyed;
    private boolean offline;
    private boolean automaticallyOffline;
    private boolean lostConnection;
    private boolean offeredReturn;
    private int offlineSession;
    private boolean ready;
    private boolean loadFailed;
    private boolean probing;
    private boolean listened;
    private boolean startingOfflineDocument;
    private boolean clearReaderHistory;
    private boolean storageHealthy = true;

    private final ConnectivityManager.NetworkCallback networkCallback = new ConnectivityManager.NetworkCallback() {
        @Override public void onAvailable(Network network) { networkChanged(); }
        @Override public void onLost(Network network) { networkChanged(); }
        @Override public void onCapabilitiesChanged(Network network, NetworkCapabilities capabilities) { networkChanged(); }
    };

    BSBOfflineReader(MainActivity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        this.connectivity = (ConnectivityManager) activity.getSystemService(Context.CONNECTIVITY_SERVICE);
        stateFile = new AtomicFile(new File(activity.getNoBackupFilesDir(), "offline-reader.json"));
    }

    boolean install() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
                || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false;
        try {
            template = asset("public/assets/native-offline-bridge.js");
            manifest = asset("public/offline-bibles.json");
            if (stateFile.getBaseFile().exists()) {
                try {
                    byte[] bytes = stateFile.readFully();
                    if (bytes.length > MAX_SNAPSHOT_BYTES) throw new IOException("Oversize snapshot");
                    JSONObject saved = new JSONObject(new String(bytes, StandardCharsets.UTF_8));
                    if (!validSnapshot(saved)) throw new IOException("Invalid snapshot");
                    snapshot = saved.toString();
                } catch (IOException | JSONException error) {
                    Log.w(TAG, "Unable to read offline state", error);
                }
            }
            WebViewCompat.addWebMessageListener(webView, "bsbAndroidOffline", ORIGINS,
                (view, message, origin, mainFrame, reply) -> {
                    if (mainFrame && trustedOrigin(origin)) receive(origin, message.getData());
                });
            installStateScript();
            return true;
        } catch (IOException error) {
            Log.w(TAG, "Offline reader assets unavailable", error);
            return false;
        }
    }

    void attach(Bridge bridge) {
        WebViewAssetLoader.AssetsPathHandler assets = new WebViewAssetLoader.AssetsPathHandler(activity);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder().setDomain("localhost")
            .addPathHandler("/", path -> assets.handle("public/" + path)).build();
        bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
            // Capacitor normally forwards off-site frame loads to an external app.
            // Keep only the embedded video player inside the current document.
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!request.isForMainFrame() && "https".equals(url.getScheme())
                        && "www.youtube-nocookie.com".equals(url.getHost())
                        && url.getPath() != null && url.getPath().matches("/embed/[A-Za-z0-9_-]{11}")) {
                    return false;
                }
                return super.shouldOverrideUrlLoading(view, request);
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (localOrigin(url)) return loader.shouldInterceptRequest(url);
                return super.shouldInterceptRequest(view, request);
            }

            @Override public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                if (!offline && liveOrigin(Uri.parse(url))) armStartupTimeout();
            }

            @Override public void onPageCommitVisible(WebView view, String url) {
                super.onPageCommitVisible(view, url);
                Uri origin = Uri.parse(url);
                if (clearReaderHistory && (offline ? localOrigin(origin) : liveOrigin(origin))) {
                    clearReaderHistory = false;
                    view.clearHistory();
                    activity.readerOriginChanged();
                }
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (!offline && request.isForMainFrame() && liveOrigin(request.getUrl())) loadFailed();
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                super.onReceivedHttpError(view, request, response);
                if (!offline && request.isForMainFrame() && liveOrigin(request.getUrl())) loadFailed();
            }
        });
        try {
            // Capacitor injects its live script only into server.url. Export the
            // same native functions used by the reader into the bundled origin.
            ArrayList<PluginHandle> plugins = new ArrayList<>();
            for (String name : new String[]{"BSBChrome", "BSBHaptics", "BSBPrint", "BSBSpeech", "BSBVoiceRecall", "BSBWidget", "Haptics", "App"}) {
                PluginHandle plugin = bridge.getPlugin(name);
                if (plugin != null) plugins.add(plugin);
            }
            String javascript = JSExport.getGlobalJS(activity, bridge.getConfig().isLoggingEnabled(), bridge.isDevMode())
                + "\n" + JSExport.getBridgeJS(activity) + "\n" + JSExport.getPluginJS(plugins)
                + "\nwindow.WEBVIEW_SERVER_URL = " + JSONObject.quote(LOCAL) + ";";
            capacitorScript = WebViewCompat.addDocumentStartJavaScript(webView, javascript, Collections.singleton(LOCAL));
        } catch (Exception error) {
            Log.w(TAG, "Unable to export offline native controls", error);
        }
        if (!ready && !loadFailed) armStartupTimeout();
        if (connectivity != null) {
            connectivity.registerDefaultNetworkCallback(networkCallback);
            listened = true;
        }
    }

    void resume() {
        resumed = true;
        networkChanged();
    }

    void pause() {
        resumed = false;
        dismissAlert();
    }

    void destroy() {
        destroyed = true;
        main.removeCallbacksAndMessages(null);
        if (listened) connectivity.unregisterNetworkCallback(networkCallback);
        if (capacitorScript != null) capacitorScript.remove();
        if (stateScript != null) stateScript.remove();
        WebViewCompat.removeWebMessageListener(webView, "bsbAndroidOffline");
        dismissAlert();
    }

    private String asset(String path) throws IOException {
        try (InputStream input = activity.getAssets().open(path)) {
            return readText(input, 64 * 1024);
        }
    }

    private static String readText(InputStream input, int limit) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        for (int count; (count = input.read(buffer)) != -1; ) {
            if (output.size() + count > limit) throw new IOException("Response is too large");
            output.write(buffer, 0, count);
        }
        return new String(output.toByteArray(), StandardCharsets.UTF_8);
    }

    private void installStateScript() {
        if (stateScript != null) stateScript.remove();
        String script = template.replace("__BSB_OFFLINE_MANIFEST__", manifest)
            .replace("__BSB_OFFLINE_SEED__", snapshot == null ? "null" : snapshot);
        stateScript = WebViewCompat.addDocumentStartJavaScript(webView, script, ORIGINS);
    }

    private static boolean isOrigin(Uri uri, String host) {
        return "https".equals(uri.getScheme()) && host.equals(uri.getHost())
            && uri.getUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private static boolean localOrigin(Uri uri) { return isOrigin(uri, "localhost"); }
    private static boolean liveOrigin(Uri uri) { return isOrigin(uri, "bigscreenbible.com"); }
    private static boolean trustedOrigin(Uri uri) { return localOrigin(uri) || liveOrigin(uri); }

    private static boolean validSnapshot(JSONObject values) {
        var keys = values.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (!key.startsWith("lw_") || key.startsWith("lw_account_session:") || !(values.opt(key) instanceof String)) return false;
        }
        return true;
    }

    private void save(JSONObject values) {
        storageHealthy = false;
        if (values == null || !validSnapshot(values)) return;
        String encoded = values.toString();
        byte[] bytes = encoded.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_SNAPSHOT_BYTES) return;
        if (!encoded.equals(snapshot)) {
            FileOutputStream output = null;
            try {
                output = stateFile.startWrite();
                output.write(bytes);
                stateFile.finishWrite(output);
                snapshot = encoded;
                installStateScript();
            } catch (IOException error) {
                if (output != null) stateFile.failWrite(output);
                Log.w(TAG, "Unable to save offline state", error);
                return;
            }
        }
        storageHealthy = true;
    }

    private void receive(Uri origin, String raw) {
        if (destroyed || offline != localOrigin(origin) || raw == null) return;
        if (raw.length() > MAX_SNAPSHOT_BYTES + 128) {
            storageHealthy = false;
            return;
        }
        try {
            JSONObject message = new JSONObject(raw);
            switch (message.optString("action")) {
                case "snapshot":
                    save(message.optJSONObject("values"));
                    break;
                case "ready":
                    if (!offline) {
                        ready = true;
                        loadFailed = false;
                        main.removeCallbacks(startupTimeout);
                        dismissAlert();
                    } else if (startingOfflineDocument) {
                        startingOfflineDocument = false;
                        recover();
                    }
                    break;
                case "offline":
                    if (offline) return;
                    String reason = message.optString("reason");
                    if ("manual".equals(reason)) openOffline(false);
                    else if ("disconnect".equals(reason)) {
                        if (resumed && !hasNetwork()) openOffline(true);
                    } else loadFailed();
                    break;
                case "reconnect":
                    if (offline) reconnect();
                    break;
            }
        } catch (JSONException error) {
            Log.w(TAG, "Invalid offline reader message", error);
        }
    }

    private void armStartupTimeout() {
        ready = false;
        loadFailed = false;
        main.removeCallbacks(startupTimeout);
        main.postDelayed(startupTimeout, 12000);
    }

    private void loadFailed() {
        if (offline || destroyed) return;
        ready = false;
        loadFailed = true;
        networkChanged();
    }

    private boolean hasNetwork() {
        if (connectivity == null) return true;
        NetworkCapabilities caps = connectivity.getNetworkCapabilities(connectivity.getActiveNetwork());
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private void networkChanged() {
        main.post(() -> {
            if (destroyed) return;
            // Remember an outage even if the offline document is still loading
            // or the reader is backgrounded when connectivity changes.
            if (offline && !hasNetwork()) lostConnection = true;
            main.removeCallbacks(connectionCheck);
            main.postDelayed(connectionCheck, offline || !ready ? 2000 : 5000);
        });
    }

    private void checkConnection() {
        if (!resumed || destroyed) return;
        if (offline) {
            recover();
        } else if (!hasNetwork()) {
            if (ready) webView.evaluateJavascript("window.bsbOffline?.open('disconnect')", null);
            else openOffline(true);
        } else if (loadFailed) showLoadFailure();
    }

    private void openOffline(boolean automatic) {
        if (offline || !canNavigate()) return;
        dismissAlert();
        main.removeCallbacks(startupTimeout);
        offline = true;
        automaticallyOffline = automatic;
        offlineSession++;
        probing = false;
        lostConnection = !hasNetwork() || loadFailed;
        offeredReturn = false;
        startingOfflineDocument = true;
        clearReaderHistory = true;
        webView.stopLoading();
        webView.loadUrl(LOCAL + "/offline.html");
    }

    private void reconnect() {
        if (!canNavigate()) return;
        if (offline && !hasNetwork()) {
            Toast.makeText(activity, "Connect to the internet to return online.", Toast.LENGTH_SHORT).show();
            return;
        }
        dismissAlert();
        offline = false;
        clearReaderHistory = true;
        automaticallyOffline = false;
        armStartupTimeout();
        webView.stopLoading();
        webView.loadUrl(LIVE + "/");
    }

    private void recover() {
        if (!resumed || !offline || offeredReturn || startingOfflineDocument || probing) return;
        if (!hasNetwork()) {
            lostConnection = true;
            return;
        }
        int session = offlineSession;
        probing = true;
        new Thread(() -> {
            boolean reachable = checkLiveSite();
            main.post(() -> {
                if (destroyed || !offline || session != offlineSession) return;
                probing = false;
                if (!resumed) return;
                if (!reachable || !hasNetwork()) {
                    lostConnection = true;
                    main.removeCallbacks(connectionCheck);
                    main.postDelayed(connectionCheck, 30000);
                } else if (automaticallyOffline) {
                    webView.evaluateJavascript("window.bsbOffline?.reconnect()", null);
                } else if (lostConnection) {
                    offeredReturn = true;
                    webView.evaluateJavascript("window.dispatchEvent(new Event('bsb-online-available'))", null);
                }
            });
        }, "BSB-online-probe").start();
    }

    private static boolean checkLiveSite() {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(LIVE + "/app-version.json").openConnection();
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(5000);
            connection.setUseCaches(false);
            connection.setInstanceFollowRedirects(false);
            if (connection.getResponseCode() != 200) return false;
            try (InputStream input = connection.getInputStream()) {
                return !new JSONObject(readText(input, 4096)).optString("version").isEmpty();
            }
        } catch (IOException | JSONException error) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private boolean canNavigate() {
        if (storageHealthy) return true;
        Toast.makeText(activity, "Could not save reading data. Free some device storage and try again.", Toast.LENGTH_LONG).show();
        return false;
    }

    private void showLoadFailure() {
        if (alert != null) return;
        alert = new AlertDialog.Builder(activity)
            .setTitle("Couldn’t load Big Screen Bible")
            .setMessage("Try loading the reader again or open the Bibles saved on this device.")
            .setPositiveButton("Retry", (dialog, which) -> reconnect())
            .setNegativeButton("Read Offline", (dialog, which) -> openOffline(false))
            .create();
        alert.setOnDismissListener(dialog -> alert = null);
        alert.show();
    }

    private void dismissAlert() {
        if (alert != null) alert.dismiss();
    }
}
