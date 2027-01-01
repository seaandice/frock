package io.moyu.frock.capture;

import android.content.Context;
import android.view.*;
import android.widget.FrameLayout;
import android.widget.ImageView;

/** Keep hands on a fixed touch surface while the page below it zooms and pans. */
final class PagePreview extends FrameLayout {
    final ImageView image;
    private final GestureDetector taps;
    private final ScaleGestureDetector pinch;
    private float lastX,lastY;
    PagePreview(Context context) {
        super(context);
        image=new ImageView(context);
        image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        image.setContentDescription("笔记预览，可双击放大或还原");
        image.setPivotX(0);image.setPivotY(0);
        addView(image,new FrameLayout.LayoutParams(-1,-1));
        taps=new GestureDetector(context,new GestureDetector.SimpleOnGestureListener(){
            @Override public boolean onDown(MotionEvent e){return true;}
            @Override public boolean onDoubleTap(MotionEvent e){
                zoom(image.getScaleX()>1.05f?1f:2.5f,e.getX(),e.getY());
                return true;
            }
        });
        pinch=new ScaleGestureDetector(context,new ScaleGestureDetector.SimpleOnScaleGestureListener(){
            @Override public boolean onScale(ScaleGestureDetector e) {
                zoom(image.getScaleX()*e.getScaleFactor(),e.getFocusX(),e.getFocusY());
                return true;
            }
        });
    }
    private void zoom(float target,float x,float y){
        float scale=Math.max(1f,Math.min(5f,target));
        float ratio=scale/image.getScaleX();
        image.setScaleX(scale);image.setScaleY(scale);
        move((1-ratio)*(x-image.getTranslationX()),(1-ratio)*(y-image.getTranslationY()));
    }
    private void move(float dx,float dy){
        image.setTranslationX(Math.max(getWidth()*(1-image.getScaleX()),Math.min(0,image.getTranslationX()+dx)));
        image.setTranslationY(Math.max(getHeight()*(1-image.getScaleY()),Math.min(0,image.getTranslationY()+dy)));
    }
    @Override public boolean onTouchEvent(MotionEvent event){
        taps.onTouchEvent(event);
        pinch.onTouchEvent(event);
        float x=event.getX(),y=event.getY();
        if(event.getPointerCount()==1 && event.getActionMasked()==MotionEvent.ACTION_MOVE)
            move(x-lastX,y-lastY);
        if(event.getActionMasked()==MotionEvent.ACTION_POINTER_UP && event.getActionIndex()==0){
            x=event.getX(1);y=event.getY(1);
        }
        lastX=x;lastY=y;
        return true;
    }
}
