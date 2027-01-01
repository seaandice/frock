package io.moyu.frock.capture;

import android.graphics.Bitmap;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.ReaderException;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;

import java.io.File;
import java.io.IOException;
import java.util.Collections;

final class QrScan {
    static String read(File source)throws IOException {
        Bitmap image=Photos.decode(source,2000);
        int width=image.getWidth(),height=image.getHeight();
        int[] pixels;
        try{
            pixels=new int[width*height];
            image.getPixels(pixels,0,width,0,0,width,height);
        } finally { image.recycle(); }
        return parse(pixels,width,height);
    }
    static String parse(int[] pixels,int width,int height)throws IOException {
        RGBLuminanceSource base=new RGBLuminanceSource(width,height,pixels);
        for(float scale:new float[]{1f,.72f,.45f}){
            int w=Math.max(1,(int)(width*scale)),h=Math.max(1,(int)(height*scale));
            BinaryBitmap bitmap=new BinaryBitmap(new HybridBinarizer(
                base.crop((width-w)/2,(height-h)/2,w,h)));
            try {
                return new QRCodeReader().decode(bitmap, Collections.singletonMap(
                    DecodeHintType.TRY_HARDER,Boolean.TRUE)).getText();
            } catch(ReaderException ignored){}
        }
        throw new IOException();
    }
}
