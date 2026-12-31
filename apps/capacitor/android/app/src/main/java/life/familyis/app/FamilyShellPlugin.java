package life.familyis.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

/** The only native calls the website can make, besides push notifications. */
@CapacitorPlugin(name = "FamilyShell")
public class FamilyShellPlugin extends Plugin {

    private static final String CALLBACK_PATH = "/mobile/auth/callback";

    private boolean sameOrigin(Uri uri) {
        Uri server = Uri.parse(bridge.getServerUrl());
        return uri != null && server.getScheme().equals(uri.getScheme()) && server.getAuthority().equals(uri.getEncodedAuthority());
    }

    private boolean isCallback(Uri uri) {
        if (uri == null) {
            return false;
        }
        boolean custom = "life.familyis.app".equals(uri.getScheme()) && "auth".equals(uri.getHost()) && "/callback".equals(uri.getPath());
        return custom || (sameOrigin(uri) && CALLBACK_PATH.equals(uri.getPath()));
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        Uri uri = intent.getData();
        if (Intent.ACTION_VIEW.equals(intent.getAction()) && isCallback(uri)) {
            JSObject data = new JSObject();
            data.put("url", uri.toString());
            notifyListeners("authCallback", data, true);
            intent.setData(null);
        }
    }

    @PluginMethod
    public void info(PluginCall call) {
        JSObject result = new JSObject();
        result.put("verifiedLinks", getConfig().getBoolean("verifiedLinks", false));
        call.resolve(result);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        Uri uri = Uri.parse(call.getString("url", ""));
        if (!sameOrigin(uri) || !"/oauth/mobile".equals(uri.getPath())) {
            call.reject("Invalid sign-in address");
            return;
        }
        open(call, uri);
    }

    @PluginMethod
    public void openExternal(PluginCall call) {
        String path = call.getString("path", "");
        if (!path.startsWith("/") || path.startsWith("//")) {
            call.reject("Invalid path");
            return;
        }
        Uri server = Uri.parse(bridge.getServerUrl());
        open(call, Uri.parse(server.getScheme() + "://" + server.getEncodedAuthority() + path));
    }

    private void open(PluginCall call, Uri uri) {
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        // Asks Chromium browsers to show a Custom Tab. Others open normally.
        android.os.Bundle extras = new android.os.Bundle();
        extras.putBinder("android.support.customtabs.extra.SESSION", null);
        intent.putExtras(extras);
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No browser is available");
        }
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String name = new File(call.getString("filename", "download")).getName().replaceAll("[^\\p{L}\\p{N}._ -]", "_");
        if (name.isEmpty() || name.startsWith(".")) {
            name = "download" + name;
        }
        try {
            File dir = new File(getContext().getCacheDir(), "shared");
            dir.mkdirs();
            File[] old = dir.listFiles();
            if (old != null) {
                for (File file : old) {
                    file.delete();
                }
            }
            File file = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND)
                .setType(call.getString("mimeType", "application/octet-stream"))
                .putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(send, name));
            call.resolve();
        } catch (IOException | IllegalArgumentException e) {
            call.reject("The file could not be shared");
        }
    }
}
