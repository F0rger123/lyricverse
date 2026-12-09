package com.f0rger.lyricverse.remote;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Downloads a newer APK of this app in the background and hands it to the Android installer.
 * Sideloaded apps cannot install silently: Android always shows its own "Update" screen.
 */
@CapacitorPlugin(name = "ApkInstaller")
public class ApkInstallerPlugin extends Plugin {

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private volatile boolean busy = false;

    private File dir() {
        File d = new File(getContext().getCacheDir(), "updates");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    /** Package info of an APK file, or null if it is not a valid APK of this app. */
    private PackageInfo inspect(File f) {
        try {
            PackageManager pm = getContext().getPackageManager();
            PackageInfo pi = pm.getPackageArchiveInfo(f.getAbsolutePath(), 0);
            if (pi == null || !getContext().getPackageName().equals(pi.packageName)) return null;
            return pi;
        } catch (Exception e) {
            return null;
        }
    }

    private static String safe(String v) {
        return v == null ? "latest" : v.replaceAll("[^0-9A-Za-z._-]", "_");
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        String version = safe(call.getString("version"));
        if (url == null || !url.startsWith("https://")) {
            call.reject("bad url");
            return;
        }
        if (busy) {
            call.reject("busy");
            return;
        }
        final File target = new File(dir(), "lyricverse-" + version + ".apk");
        PackageInfo existing = target.exists() ? inspect(target) : null;
        if (existing != null) {
            JSObject r = new JSObject();
            r.put("path", target.getAbsolutePath());
            r.put("versionName", existing.versionName);
            call.resolve(r);
            return;
        }
        busy = true;
        io.execute(() -> {
            File part = new File(dir(), "download.part");
            HttpURLConnection c = null;
            try {
                // Drop older downloads.
                File[] old = dir().listFiles();
                if (old != null) for (File o : old) o.delete();

                URL u = new URL(url);
                int hops = 0;
                while (true) {
                    c = (HttpURLConnection) u.openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(30000);
                    c.setRequestProperty("User-Agent", "Lyricverse-Remote");
                    int code = c.getResponseCode();
                    if (code >= 300 && code < 400 && hops < 6) {
                        String loc = c.getHeaderField("Location");
                        c.disconnect();
                        if (loc == null) throw new Exception("redirect without location");
                        u = new URL(u, loc);
                        if (!"https".equals(u.getProtocol())) throw new Exception("insecure redirect");
                        hops++;
                        continue;
                    }
                    if (code != 200) throw new Exception("HTTP " + code);
                    break;
                }
                long total = c.getContentLengthLong();
                long done = 0;
                int lastPct = -1;
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(part)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        done += n;
                        if (total > 0) {
                            int pct = (int) (done * 100 / total);
                            if (pct != lastPct) {
                                lastPct = pct;
                                JSObject ev = new JSObject();
                                ev.put("percent", pct);
                                notifyListeners("progress", ev);
                            }
                        }
                    }
                }
                PackageInfo pi = inspect(part);
                if (pi == null) {
                    part.delete();
                    throw new Exception("downloaded file is not a Lyricverse APK");
                }
                if (!part.renameTo(target)) throw new Exception("could not save the update");
                JSObject r = new JSObject();
                r.put("path", target.getAbsolutePath());
                r.put("versionName", pi.versionName);
                call.resolve(r);
            } catch (Exception e) {
                part.delete();
                call.reject(e.getMessage() == null ? "download failed" : e.getMessage());
            } finally {
                if (c != null) c.disconnect();
                busy = false;
            }
        });
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject r = new JSObject();
        boolean ok = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls();
        r.put("allowed", ok);
        call.resolve(r);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void install(PluginCall call) {
        String path = call.getString("path");
        if (path == null) {
            call.reject("no path");
            return;
        }
        File f = new File(path);
        if (!f.exists() || !f.getAbsolutePath().startsWith(dir().getAbsolutePath()) || inspect(f) == null) {
            call.reject("update file missing");
            return;
        }
        try {
            Context ctx = getContext();
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "could not open the installer" : e.getMessage());
        }
    }
}
