package io.moyu.frock.capture;

import android.content.Context;
import android.graphics.*;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;
import java.io.*;
import java.util.UUID;

final class Photos {
    static final int MAX_UPLOAD=10*1024*1024;
    private static final int MAX_INPUT=64*1024*1024;

    static File copySelected(Context context, Uri selected) throws IOException {
        if(!"content".equals(selected.getScheme()))throw new IOException();
        File f=File.createTempFile("import-",".tmp",context.getCacheDir());
        try(InputStream input=context.getContentResolver().openInputStream(selected);
            FileOutputStream output=new FileOutputStream(f)){
            if(input==null)throw new IOException();
            byte[] buffer=new byte[65536];
            int total=0,n;
            while((n=input.read(buffer))!=-1) {
                if((total+=n)>MAX_INPUT)throw new IOException();
                output.write(buffer,0,n);
            }
            return f;
        } catch(IOException|RuntimeException ex) { f.delete(); throw ex; }
    }

    static File normalize(File original, File queue) throws IOException {
        if(original.length()<=0 || original.length()>MAX_INPUT)throw new IOException();
        File dest=new File(queue,UUID.randomUUID()+".jpg");
        File writing=File.createTempFile("import-",".tmp",queue);
        Bitmap image=null;
        try {
            image=decode(original,3000);
            for(int quality:new int[]{93,84,72}){
                try(FileOutputStream stream=new FileOutputStream(writing)){
                    if(!image.compress(Bitmap.CompressFormat.JPEG,quality,stream))throw new IOException();
                    stream.getFD().sync();
                }
                if(writing.length()<=MAX_UPLOAD && writing.length()>0) {
                    if(!writing.renameTo(dest))throw new IOException();
                    return dest;
                }
            }
            throw new IOException();
        } finally { if(image!=null)image.recycle();writing.delete(); }
    }

    static Bitmap decode(File file,int limit) throws IOException {
        Bitmap image;
        if(Build.VERSION.SDK_INT>=28)image=Modern.decode(file,limit);
        else image=legacy(file,limit);
        if(!image.hasAlpha())return image;
        Bitmap flat=Bitmap.createBitmap(image.getWidth(),image.getHeight(), Bitmap.Config.ARGB_8888);
        Canvas canvas=new Canvas(flat);
        canvas.drawColor(Color.WHITE);
        canvas.drawBitmap(image,0,0,null);
        image.recycle();
        return flat;
    }

    // ImageDecoder applies EXIF automatically. Re-encoding omits location and original metadata.
    private static class Modern {
        static Bitmap decode(File file,int limit)throws IOException{
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(file),(decoder,info,src)->{
                int width=info.getSize().getWidth(),height=info.getSize().getHeight();
                int longer=Math.max(width,height);
                if(longer>limit)decoder.setTargetSize(Math.max(1,Math.round(width*(float)limit/longer)),
                    Math.max(1,Math.round(height*(float)limit/longer)));
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB));
            });
        }
    }
    private static Bitmap legacy(File file,int limit)throws IOException{
        BitmapFactory.Options opts=new BitmapFactory.Options();
        opts.inJustDecodeBounds=true;
        BitmapFactory.decodeFile(file.getPath(),opts);
        if(opts.outHeight<1 || opts.outWidth<1)throw new IOException();
        opts.inJustDecodeBounds=false;
        opts.inSampleSize=1;
        while(Math.max(opts.outWidth,opts.outHeight)/opts.inSampleSize>limit*1.5 ||
                (double)opts.outWidth*opts.outHeight/opts.inSampleSize/opts.inSampleSize>10000000)
            opts.inSampleSize*=2;
        Bitmap bitmap=BitmapFactory.decodeFile(file.getPath(),opts);
        if(bitmap==null)throw new IOException();
        Matrix orient=new Matrix();
        int orientation=1;
        try { orientation=new ExifInterface(file.getPath()).getAttributeInt(ExifInterface.TAG_ORIENTATION,1); }
        catch(IOException ignored){}
        switch(orientation){
            case 2:orient.setScale(-1,1);break;
            case 3:orient.setRotate(180);break;
            case 4:orient.setScale(1,-1);break;
            case 5:orient.setRotate(90);orient.postScale(-1,1);break;
            case 6:orient.setRotate(90);break;
            case 7:orient.setRotate(90);orient.postScale(1,-1);break;
            case 8:orient.setRotate(-90);break;
        }
        float ratio=Math.min(1f,(float)limit/Math.max(bitmap.getWidth(),bitmap.getHeight()));
        orient.postScale(ratio,ratio);
        Bitmap out=Bitmap.createBitmap(bitmap,0,0,bitmap.getWidth(),bitmap.getHeight(),orient,true);
        if(bitmap!=out)bitmap.recycle();
        return out;
    }
}
