package my.arnia.media;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import androidx.core.content.FileProvider;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "ArniaMedia", permissions = { @Permission(alias = "storage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE }) })
public class ArniaMediaPlugin extends Plugin {

    private static final long DAY = 24L * 60 * 60 * 1000;

    @Override
    public void load() {
        // Buang salinan sementara perkongsian yang lama
        File[] old = new File(getContext().getCacheDir(), "kongsi").listFiles();
        if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > DAY) f.delete();
    }

    private File source(PluginCall call) {
        String uri = call.getString("uri");
        String path = uri == null ? null : Uri.parse(uri).getPath();
        File f = path == null ? null : new File(path);
        if (f == null || !f.exists()) {
            call.reject("Fail tiada", "FAIL_HILANG");
            return null;
        }
        return f;
    }

    @PluginMethod
    public void saveToGallery(PluginCall call) {
        // Android 10+ tidak perlukan apa-apa izin untuk menambah fail sendiri ke galeri
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "storageResult");
            return;
        }
        save(call);
    }

    @PermissionCallback
    private void storageResult(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) save(call);
        else call.reject("Izin ditolak", "TIADA_IZIN");
    }

    private void save(PluginCall call) {
        File f = source(call);
        if (f == null) return;
        String mime = call.getString("mime", "image/jpeg");
        String name = call.getString("name", f.getName());
        boolean video = mime.startsWith("video");
        new Thread(() -> {
            ContentResolver cr = getContext().getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            String dir = video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, dir + "/ARNIA HD Status");
                v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            } else {
                File d = new File(Environment.getExternalStoragePublicDirectory(dir), "ARNIA HD Status");
                d.mkdirs();
                v.put(MediaStore.MediaColumns.DATA, new File(d, name).getAbsolutePath());
            }
            Uri uri = null;
            try {
                uri = cr.insert(video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (uri == null) throw new IOException("MediaStore");
                try (InputStream in = new FileInputStream(f); OutputStream out = cr.openOutputStream(uri)) {
                    if (out == null) throw new IOException("MediaStore");
                    byte[] b = new byte[1 << 16];
                    int n;
                    while ((n = in.read(b)) > 0) out.write(b, 0, n);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    cr.update(uri, done, null, null);
                }
                call.resolve();
            } catch (Exception e) {
                if (uri != null) cr.delete(uri, null, null);
                call.reject("Gagal menyimpan: " + e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void share(PluginCall call) {
        File f = source(call);
        if (f == null) return;
        String target = call.getString("target", "other");
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
        Intent i = new Intent(Intent.ACTION_SEND);
        i.setType(call.getString("mime", "image/jpeg"));
        i.putExtra(Intent.EXTRA_STREAM, uri);
        i.setClipData(ClipData.newRawUri("", uri));
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        String[] apps = "whatsapp".equals(target)
            ? new String[] { "com.whatsapp", "com.whatsapp.w4b" }
            : "instagram".equals(target) ? new String[] { "com.instagram.android" } : new String[0];
        for (String p : apps) {
            try {
                getActivity().startActivity(new Intent(i).setPackage(p));
                call.resolve();
                return;
            } catch (ActivityNotFoundException ignored) {}
        }
        if (apps.length > 0) {
            call.reject("Aplikasi tiada", "TIADA_APP");
            return;
        }
        getActivity().startActivity(Intent.createChooser(i, null));
        call.resolve();
    }
}
