package com.bigscreenbible.app;

import android.app.Activity;
import android.content.Intent;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import java.io.OutputStream;
import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintJob;
import android.print.PrintManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BSBPrint")
public class BSBPrintPlugin extends Plugin {
    private PrintJob currentJob;

    @PluginMethod
    public void exportAnnotations(PluginCall call) {
        String format = call.getString("format", "");
        String mime;
        switch (format) {
            case "json": mime = "application/json"; break;
            case "csv": mime = "text/csv"; break;
            case "md": mime = "text/markdown"; break;
            case "docx": mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"; break;
            default: call.reject("Invalid annotation format."); return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType(mime)
            .putExtra(Intent.EXTRA_TITLE, "Big-Screen-Bible." + format);
        startActivityForResult(call, intent, "writeAnnotations");
    }

    @ActivityCallback
    private void writeAnnotations(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve();
            return;
        }
        getBridge().execute(() -> {
            try (OutputStream stream = getContext().getContentResolver().openOutputStream(data.getData())) {
                stream.write(Base64.decode(call.getString("data"), Base64.DEFAULT));
            } catch (Exception error) {
                call.reject("Could not save the annotation file.", error);
                return;
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void print(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                if (currentJob != null && !currentJob.isCancelled()
                    && !currentJob.isCompleted() && !currentJob.isFailed()) {
                    call.reject("A print job is already open.");
                    return;
                }
                PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                if (manager == null) {
                    call.reject("Printing is unavailable on this device.");
                    return;
                }
                // Print the loaded app document so its existing @media print rules
                // retain passage selection, translations, and print preferences.
                String jobName = "Big Screen Bible";
                currentJob = manager.print(jobName,
                    getBridge().getWebView().createPrintDocumentAdapter(jobName),
                    new PrintAttributes.Builder().build());
                JSObject result = new JSObject();
                result.put("presented", true);
                call.resolve(result); // Opening the dialog does not mean paper was printed.
            } catch (Exception error) {
                call.reject("Could not open Android printing.", error);
            }
        });
    }
}
