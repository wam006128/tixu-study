package app.tixu.study;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import java.io.File;
import java.io.FileOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.UUID;
import java.util.Locale;

public final class ShareProvider extends ContentProvider {
    private static final long DAY = 86400000L;

    static Uri prepare(Context context, String name, byte[] bytes) throws IOException {
        File root = new File(context.getCacheDir(), "tixu-out");
        File folder = new File(root, UUID.randomUUID().toString());
        if (!folder.mkdirs()) throw new IOException();
        File[] old = root.listFiles();
        if (old != null) for (File dir : old) {
            if (System.currentTimeMillis() - dir.lastModified() < DAY) continue;
            File[] files = dir.listFiles();
            if (files != null) for (File item : files) item.delete();
            dir.delete();
        }
        try (FileOutputStream stream = new FileOutputStream(new File(folder,name))) {
            stream.write(bytes);
        }
        return new Uri.Builder().scheme("content").authority(context.getPackageName()+".tixu.share")
                .appendPath(folder.getName()).appendPath(name).build();
    }

    private File resolve(Uri uri) {
        if (uri.getPathSegments().size() != 2) throw new SecurityException();
        String token = uri.getPathSegments().get(0);
        String name = uri.getLastPathSegment();
        if (!token.matches("[0-9a-f-]{36}") || name.contains("/") || name.equals(".") || name.equals(".."))
            throw new SecurityException();
        File file = new File(new File(getContext().getCacheDir(),"tixu-out/"+token),name);
        if (!file.isFile() || System.currentTimeMillis()-file.lastModified() > DAY) throw new SecurityException();
        return file;
    }

    public boolean onCreate() { return true; }
    public String getType(Uri uri) {
        String name = uri.getLastPathSegment();
        String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(name.lastIndexOf('.')+1).toLowerCase(Locale.ROOT));
        return type == null ? "application/octet-stream" : type;
    }
    public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(resolve(uri),ParcelFileDescriptor.MODE_READ_ONLY);
    }
    public Cursor query(Uri uri,String[] projection,String selection,String[] args,String sort) {
        File file = resolve(uri);
        if (projection == null) projection = new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
        MatrixCursor cursor = new MatrixCursor(projection);
        MatrixCursor.RowBuilder row = cursor.newRow();
        for (String col : projection) {
            if (OpenableColumns.DISPLAY_NAME.equals(col)) row.add(file.getName());
            else if (OpenableColumns.SIZE.equals(col)) row.add(file.length());
            else row.add(null);
        }
        return cursor;
    }
    public int delete(Uri uri,String where,String[] args) { throw new UnsupportedOperationException(); }
    public int update(Uri uri,ContentValues data,String where,String[] args) { throw new UnsupportedOperationException(); }
    public Uri insert(Uri uri,ContentValues data) { throw new UnsupportedOperationException(); }
}
