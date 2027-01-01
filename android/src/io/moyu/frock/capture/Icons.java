package io.moyu.frock.capture;

import android.content.Context;
import android.graphics.*;
import android.view.View;

final class Icons extends View {
    static final int CAMERA=1,ALBUM=2,MAC=3,BOX=4,OK=5,QR=6,SETTINGS=7,BOOK=8;
    private final int symbol;
    private final Paint line=new Paint(Paint.ANTI_ALIAS_FLAG);
    Icons(Context context,int symbol,int color) {
        super(context);this.symbol=symbol;
        line.setColor(color);line.setStyle(Paint.Style.STROKE);
        line.setStrokeWidth(1.75f);line.setStrokeCap(Paint.Cap.ROUND);line.setStrokeJoin(Paint.Join.ROUND);
    }
    @Override protected void onDraw(Canvas c){
        c.scale(getWidth()/24f,getHeight()/24f);
        switch(symbol){
            case CAMERA:
                Path frame=new Path();
                frame.moveTo(5,6);frame.lineTo(7,6);frame.lineTo(9,3);frame.lineTo(15,3);frame.lineTo(17,6);
                frame.lineTo(19,6);frame.quadTo(22,6,22,9);frame.lineTo(22,17);frame.quadTo(22,20,19,20);
                frame.lineTo(5,20);frame.quadTo(2,20,2,17);frame.lineTo(2,9);frame.quadTo(2,6,5,6);
                c.drawPath(frame,line);c.drawCircle(12,12.8f,4.2f,line);break;
            case ALBUM:
                c.drawRoundRect(3,3,21,21,4,4,line);c.drawCircle(9,9,1.5f,line);
                c.drawLines(new float[]{3,18,9,13,9,13,12,16,12,16,17,10,17,10,21,14},line);break;
            case MAC:
                c.drawRoundRect(2,4,22,17,2.4f,2.4f,line);
                c.drawLine(12,17,12,20,line);c.drawLine(8,20,16,20,line); break;
            case BOX:
                c.drawRoundRect(2,4,22,20,3,3,line);
                c.drawLines(new float[]{2,13,7,13,7,13,9,16,9,16,15,16,15,16,17,13,17,13,22,13},line);break;
            case OK:
                c.drawCircle(12,12,9.7f,line);
                c.drawLines(new float[]{7,12,10,15,10,15,17,8},line);break;
            case SETTINGS:
                c.drawCircle(12,12,3,line);
                c.drawCircle(12,12,7,line);
                for(int k=0;k<8;k++){
                    c.drawLine(12,2,12,4.5f,line);c.rotate(45,12,12);
                }
                break;
            case BOOK:
                c.drawRoundRect(3,4,18,16,2,2,line);
                c.drawLine(12,4,12,20,line);
                c.drawLines(new float[]{6,9,9,9,6,13,9,13,15,9,18,9,15,13,18,13},line);
                break;
            case QR:
                c.drawRect(3,3,9,9,line);c.drawRect(3,15,9,21,line);c.drawRect(15,3,21,9,line);
                c.drawLines(new float[]{15,15,17,15,15,15,15,17,21,19,21,21,19,21,21,21},line);break;
        }
    }
}
