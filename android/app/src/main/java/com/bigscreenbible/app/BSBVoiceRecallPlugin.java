package com.bigscreenbible.app;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

@CapacitorPlugin(name = "BSBVoiceRecall", permissions = {
    @Permission(alias = "mic", strings = {Manifest.permission.RECORD_AUDIO})
})
public class BSBVoiceRecallPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private PluginCall active;
    private SpeechRecognizer recognizer;
    private String text = "";

    @PluginMethod
    public void start(PluginCall call) {
        main.post(() -> {
            if (active != null) { call.reject("Already listening."); return; }
            if (Build.VERSION.SDK_INT < 31 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext())) {
                call.reject("On-device English recognition is unavailable.");
                return;
            }
            active = call;
            if (Build.VERSION.SDK_INT >= 31 && getPermissionState("mic") == PermissionState.GRANTED) listen(call);
            else requestPermissionForAlias("mic", call, "micPermission");
        });
    }

    @PermissionCallback
    private void micPermission(PluginCall call) {
        main.post(() -> {
            if (active != call) return;
            if (Build.VERSION.SDK_INT >= 31 && getPermissionState("mic") == PermissionState.GRANTED) listen(call);
            else end("Allow microphone access in Settings.");
        });
    }

    @androidx.annotation.RequiresApi(31)
    private void listen(PluginCall call) {
        try {
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
            recognizer.setRecognitionListener(new RecognitionListener() {
                private void update(Bundle results) {
                    if (active != call) return;
                    ArrayList<String> words = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (words != null && !words.isEmpty() && !words.get(0).isEmpty()) {
                        text = words.get(0);
                        notifyListeners("progress", transcript());
                    }
                }
                public void onReadyForSpeech(Bundle params) {
                    if (active == call) notifyListeners("progress", transcript());
                }
                public void onPartialResults(Bundle results) { update(results); }
                public void onResults(Bundle results) {
                    if (active != call) return;
                    update(results);
                    end("No speech recognized.");
                }
                public void onError(int error) {
                    if (active != call) return;
                    end(error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE || error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED
                        ? "Install English (US) offline speech recognition in Settings."
                        : "No speech recognized. Try again.");
                }
                public void onBeginningOfSpeech() {}
                public void onEndOfSpeech() {}
                public void onRmsChanged(float rms) {}
                public void onBufferReceived(byte[] bytes) {}
                public void onEvent(int type, Bundle data) {}
            });
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            recognizer.startListening(intent);
            main.postDelayed(() -> { if (active == call) stopListening(); }, 55000);
        } catch (RuntimeException e) { end("Could not start on-device recognition."); }
    }

    private JSObject transcript() {
        JSObject result = new JSObject();
        result.put("text", text);
        return result;
    }

    private void stopListening() {
        PluginCall call = active;
        if (call == null) return;
        if (recognizer == null) { end("Canceled."); return; }
        recognizer.stopListening();
        main.postDelayed(() -> { if (active == call) end("No speech recognized."); }, 2000);
    }

    private void end(String error) {
        PluginCall call = active;
        active = null;
        if (recognizer != null) {
            recognizer.cancel();
            recognizer.destroy();
            recognizer = null;
        }
        if (call != null) {
            if (text.isEmpty()) call.reject(error);
            else call.resolve(transcript());
        }
        text = "";
    }

    @PluginMethod public void finish(PluginCall call) {
        main.post(() -> { stopListening(); call.resolve(); });
    }
    @PluginMethod public void cancel(PluginCall call) {
        main.post(() -> { end("Canceled."); call.resolve(); });
    }
    @Override protected void handleOnStop() { main.post(() -> end("Recording interrupted.")); }
    @Override protected void handleOnDestroy() { main.post(() -> end("Canceled.")); }
}
