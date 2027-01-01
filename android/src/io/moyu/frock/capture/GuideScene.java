package io.moyu.frock.capture;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.View;

/** Small offline diagrams for the capture and note workflows. No photos, camera or pairing secrets. */
final class GuideScene extends View {
    private static final int PAPER=0xffffffff, BLUE=0xff3266dc, NAVY=0xff19345f, SKY=0xffd9e9ff, MINT=0xff079971;
    private final int step;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);

    GuideScene(Context context,int step) {
        super(context);
        this.step=step;
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }
    private void box(Canvas c,float x,float y,float w,float h,float r,int color){
        paint.setColor(color);paint.setStyle(Paint.Style.FILL);
        c.drawRoundRect(x,y,x+w,y+h,r,r,paint);
    }
    private void stroke(Canvas c,float x,float y,float endX,float endY,float width,int color){
        paint.setColor(color);paint.setStrokeWidth(width);
        c.drawLine(x,y,endX,endY,paint);
    }
    private void page(Canvas c,int x,int y,int w,int h) {
        box(c,x,y,w,h,3,PAPER);
        box(c,x+4,y+5,w*.45f,3,1,BLUE);
        for(int a=12;a<h-3;a+=5)box(c,x+4,y+a,w-8,2,1,0xffa9c4f5);
    }
    private void tick(Canvas c,int x,int y) {
        box(c,x,y,23,23,12,MINT);
        stroke(c,x+6,y+12,x+10,y+16,2.8f,PAPER);
        stroke(c,x+10,y+16,x+17,y+8,2.8f,PAPER);
    }
    @Override protected void onDraw(Canvas c) {
        c.scale(getWidth()/80f,getHeight()/80f);
        if(step==1){
            c.save();c.rotate(-8,35,38);
            box(c,15,12,41,53,4,0xffa2c3fb);page(c,15,10,41,52);
            c.restore();
            box(c,34,42,37,27,6,BLUE);box(c,44,38,16,8,3,BLUE);
            box(c,44,47,17,17,9,PAPER);box(c,47,50,11,11,6,NAVY);
            box(c,62,46,4,3,2,PAPER);
        }else if(step==2){
            box(c,7,12,58,43,5,NAVY);box(c,11,16,50,35,3,PAPER);
            box(c,31,54,10,7,1,NAVY);box(c,24,60,25,3,2,NAVY);
            // Stylized corners represent a code, never an active pairing link.
            for(int i=0;i<3;i++){
                int x=i==1?38:23,y=i==2?36:21;
                box(c,x,y,10,10,1,NAVY);box(c,x+3,y+3,4,4,1,PAPER);
            }
            box(c,38,36,4,4,0,NAVY);box(c,44,42,4,4,0,NAVY);
            box(c,49,29,23,41,5,BLUE);box(c,52,33,17,30,2,SKY);
            box(c,56,42,9,9,2,NAVY);box(c,58,44,5,5,1,PAPER);
            stroke(c,53,49,66,49,2,MINT);
        }else if(step==3){
            box(c,10,10,34,58,6,NAVY);box(c,13,15,28,46,3,SKY);
            page(c,17,19,20,25);
            box(c,17,48,20,8,4,BLUE);
            stroke(c,43,29,66,29,3.5f,BLUE);
            stroke(c,59,22,66,29,3.5f,BLUE);
            stroke(c,59,36,66,29,3.5f,BLUE);
            tick(c,48,43);
        }else if(step==5){
            stroke(c,30,40,48,23,3,BLUE);stroke(c,30,40,48,57,3,BLUE);
            box(c,8,31,24,18,5,NAVY);
            box(c,13,38,14,4,2,PAPER);
            for(int y:new int[]{14,48}){
                box(c,45,y,27,19,5,PAPER);box(c,45,y,27,4,2,y==14?BLUE:MINT);
                box(c,50,y+9,17,3,1,NAVY);
            }
        }else if(step==6){
            page(c,12,13,42,53);box(c,18,25,27,3,2,BLUE);
            box(c,39,32,30,31,9,NAVY);
            stroke(c,54,39,54,55,3,PAPER);stroke(c,46,47,62,47,3,PAPER);
            box(c,61,16,7,7,4,MINT);
        }else if(step==7){
            box(c,8,18,26,14,5,NAVY);box(c,8,25,63,41,6,NAVY);
            page(c,16,18,38,42);box(c,8,34,63,32,6,BLUE);tick(c,46,46);
        }else if(step==8){
            box(c,6,16,48,38,5,NAVY);box(c,10,20,40,29,2,PAPER);
            for(int i=0;i<3;i++)box(c,16,26+i*7,i==0?14:22,3,2,i==0?BLUE:SKY);
            box(c,20,56,18,4,2,NAVY);box(c,43,13,29,56,6,BLUE);page(c,46,18,23,45);
            box(c,51,45,14,8,3,MINT);
        }else{
            box(c,7,14,66,45,5,NAVY);box(c,11,18,58,37,2,SKY);
            box(c,34,59,12,5,1,NAVY);box(c,25,64,30,3,2,NAVY);
            page(c,15,23,22,27);
            for(int k=0;k<3;k++)box(c,41,24+k*7,22-k*3,3,2,k==0?BLUE:0xff92afdf);
            tick(c,51,44);
        }
    }
}
