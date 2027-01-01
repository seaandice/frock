package io.moyu.frock.capture;

import android.content.*;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;
import java.util.UUID;

/** Read/write grant to one preallocated output file for the selected camera app. */
public final class CaptureProvider extends ContentProvider {
    private static final String AUTHORITY="io.moyu.frock.capture.camera";
    static final int FLAGS=Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    static Uri create(Context context) throws IOException {
        String name="snap-"+UUID.randomUUID()+".jpg";
        if(!new File(context.getCacheDir(),name).createNewFile())throw new IOException();
        return new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath(name).build();
    }
    static File path(Context context,Uri uri){
        String name=uri.getLastPathSegment();
        if(!"content".equals(uri.getScheme()) || !AUTHORITY.equals(uri.getAuthority()) ||
            uri.getPathSegments().size()!=1 || name==null || !name.matches("snap-[a-f0-9-]{36}\\.jpg"))
            throw new SecurityException();
        return new File(context.getCacheDir(),name);
    }
    @Override public boolean onCreate(){return true;}
    @Override public String getType(Uri uri){path(getContext(),uri);return "image/jpeg";}
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException{
        File f=path(getContext(),uri);
        if(!f.isFile())throw new FileNotFoundException();
        return ParcelFileDescriptor.open(f,ParcelFileDescriptor.parseMode(mode)&~ParcelFileDescriptor.MODE_CREATE);
    }
    @Override public Cursor query(Uri uri,String[] projection,String where,String[] args,String sorting){
        File f=path(getContext(),uri);
        if(projection==null)projection=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
        MatrixCursor cursor=new MatrixCursor(projection,1);
        MatrixCursor.RowBuilder row=cursor.newRow();
        for(String column:projection)
            row.add(OpenableColumns.SIZE.equals(column)? Long.valueOf(f.length()):
                OpenableColumns.DISPLAY_NAME.equals(column)? f.getName():null);
        return cursor;
    }
    @Override public Uri insert(Uri uri,ContentValues values){throw new UnsupportedOperationException();}
    @Override public int delete(Uri uri,String s,String[] args){throw new UnsupportedOperationException();}
    @Override public int update(Uri uri, ContentValues values,String s,String[] args){throw new UnsupportedOperationException();}
}
