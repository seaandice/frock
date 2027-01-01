package io.moyu.frock.capture;

import android.app.*;
import android.content.*;
import android.content.res.Configuration;
import android.graphics.*;
import android.graphics.drawable.*;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.text.InputType;
import android.util.LruCache;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.*;

public final class MainActivity extends Activity {
    private static final int SNAP=10, PICK=11, SCAN=12, CHOOSE_QR=13;
    static final int FULL=-1,WRAP=-2;
    private final ExecutorService images=Executors.newSingleThreadExecutor();
    private final LruCache<String,Bitmap> thumbnails=new LruCache<>(36);
    private final SimpleDateFormat date=new SimpleDateFormat("M月d日  HH:mm", Locale.CHINA);
    Inbox inbox;
    final ExecutorService notes=Executors.newSingleThreadExecutor();
    NoteDesk editor;
    private Uri cameraFile;
    private ScrollView scroll;
    private LinearLayout panel;
    private boolean delivered,dark;
    private Dialog settingsDialog;
    private LinearLayout settingsBody;
    private int pageSize=18;
    int background,surface,ink,muted,tint,blue,outline,green,red;
    static final int WHITE=Color.WHITE;

    @Override protected void onCreate(Bundle state){
        dark=(getResources().getConfiguration().uiMode&Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
        if(dark)setTheme(android.R.style.Theme_Material_NoActionBar);
        super.onCreate(state);
        inbox=(Inbox)getApplication();
        if(state!=null){
            delivered=state.getBoolean("delivered");
            cameraFile=state.getParcelable("cameraFile");
        }
        background=dark?0xff10161f:0xfff5f7fb;surface=dark?0xff1d2532:WHITE;
        ink=dark?0xfff3f7ff:0xff141f36;muted=dark?0xffadbdd2:0xff5c6b83;
        tint=dark?0xff223650:0xffe7efff;blue=dark?0xff9fc3ff:0xff2458cb;
        outline=dark?0xff2e3949:0xffe1e7f0;
        green=dark?0xff65d8ab:0xff117552;red=dark?0xffffab9a:0xffad4830;
        getWindow().setStatusBarColor(background);getWindow().setNavigationBarColor(background);
        getWindow().getDecorView().setSystemUiVisibility(dark?0:
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        scroll=new ScrollView(this);scroll.setBackgroundColor(background);
        scroll.setFillViewport(true);scroll.setVerticalScrollBarEnabled(false);
        panel=box(false);panel.setPadding(dp(18),dp(17),dp(18),dp(40));
        scroll.addView(panel,new FrameLayout.LayoutParams(FULL,WRAP,Gravity.CENTER_HORIZONTAL));
        adjustWidth();
        setContentView(scroll);
    }
    @Override public void onConfigurationChanged(Configuration c){super.onConfigurationChanged(c);adjustWidth();}
    private void adjustWidth(){
        scroll.getChildAt(0).getLayoutParams().width=getResources().getConfiguration().screenWidthDp>680?dp(680):FULL;
        scroll.requestLayout();
    }
    @Override protected void onSaveInstanceState(Bundle out){
        super.onSaveInstanceState(out);out.putParcelable("cameraFile",cameraFile);out.putBoolean("delivered",delivered);
    }
    @Override protected void onStart(){super.onStart();inbox.attach(this);}
    @Override protected void onStop(){if(editor!=null)editor.flush();inbox.detach(this);super.onStop();}
    @Override protected void onDestroy(){if(editor!=null)editor.destroy();notes.shutdownNow();images.shutdownNow();thumbnails.evictAll();super.onDestroy();}
    void notifyUser(String text){Toast.makeText(this,text,Toast.LENGTH_LONG).show();}

    int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
    GradientDrawable fill(int color,int radius){
        GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));return d;
    }
    GradientDrawable card(){
        GradientDrawable d=fill(surface,18);d.setStroke(dp(1),outline);return d;
    }
    LinearLayout box(boolean horizontal){
        LinearLayout b=new LinearLayout(this);
        b.setOrientation(horizontal?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);
        b.setGravity(horizontal?Gravity.CENTER_VERTICAL:Gravity.START);return b;
    }
    <T extends View> T place(LinearLayout root,T item,int width,int height,int top,int left,float weight){
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(width>0?dp(width):width,height>0?dp(height):height,weight);
        p.topMargin=dp(top);p.leftMargin=dp(left);root.addView(item,p);return item;
    }
    <T extends View> T block(LinearLayout root,T item,int top){
        return place(root,item,FULL,WRAP,top,0,0);
    }
    TextView text(String label,int size,int color,boolean bold){
        TextView v=new TextView(this);v.setText(label);v.setTextSize(size);v.setTextColor(color);
        v.setLineSpacing(dp(2),1);v.setTypeface(Typeface.create("sans-serif",bold?Typeface.BOLD:Typeface.NORMAL));
        return v;
    }
    void act(View target,int radius,boolean enabled,Runnable fn){
        target.setEnabled(enabled);
        if(!enabled){target.setAlpha(.55f);return;}
        target.setForeground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x253b74ff),null,fill(WHITE,radius)));
        target.setFocusable(true);target.setOnClickListener(v->fn.run());
    }
    TextView button(String label,int color,int bg,boolean enabled,Runnable fn){
        TextView v=text(label,14,color,true);v.setBackground(fill(bg,12));
        v.setPadding(dp(12),dp(9),dp(12),dp(9));v.setGravity(Gravity.CENTER);v.setMinHeight(dp(44));
        act(v,12,enabled,fn);return v;
    }
    private LinearLayout captureButton(boolean camera){
        LinearLayout b=box(false);
        b.setPadding(dp(16),dp(17),dp(12),dp(17));
        if(camera){
            GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{0xff326ef5,0xff204dc6});d.setCornerRadius(dp(19));b.setBackground(d);
        }else b.setBackground(card());
        place(b,new Icons(this,camera?Icons.CAMERA:Icons.ALBUM,camera?WHITE:blue),29,29,0,0,0);
        block(b,text(camera?"拍摄笔记":"相册导入",17,camera?WHITE:ink,true),12);
        block(b,text(camera?"拍后选笔记格式":"选择一张照片",12,camera?0xffdeebff:muted,false),3);
        act(b,19,!inbox.busy,()->launch(camera?SNAP:PICK));return b;
    }
    void redraw(){
        if(isFinishing()||isDestroyed())return;
        panel.removeAllViews();
        boolean paired=inbox.mac!=null;
        boolean free=!inbox.busy && !inbox.sending();
        LinearLayout title=block(panel,box(true),0);
        ImageView logo=new ImageView(this);logo.setImageDrawable(getApplicationInfo().loadIcon(getPackageManager()));
        place(title,logo,32,32,0,0,0);
        place(title,text("frock 拍照",21,ink,true),0,WRAP,0,10,1);
        LinearLayout prefs=place(title,box(true),WRAP,WRAP,0,0,0);
        prefs.setMinimumHeight(dp(48));prefs.setPadding(dp(10),0,dp(8),0);
        place(prefs,new Icons(this,Icons.SETTINGS,muted),18,18,0,0,0);
        place(prefs,text("设置",14,muted,true),WRAP,WRAP,0,6,0);
        act(prefs,12,true,this::settings);
        LinearLayout mac=block(panel,box(true),18);
        mac.setBackground(card());mac.setPadding(dp(16),dp(13),dp(10),dp(13));
        place(mac,new Icons(this,Icons.MAC,paired?green:blue),24,24,0,0,0);
        LinearLayout detail=place(mac,box(false),0,WRAP,0,12,1);
        block(detail,text(paired?"已配对的 Mac":"连接电脑",15,ink,true),0);
        block(detail,text(paired?inbox.mac.host:"同一 Wi-Fi 下扫码配对",12,muted,false),3);
        place(mac,button(paired?"管理":"去配对",blue,tint,free,this::pair),WRAP,WRAP,0,6,0);
        act(mac,18,free,this::pair);
        LinearLayout actions=block(panel,box(true),14);
        place(actions,captureButton(true),0,WRAP,0,0,1.10f);
        place(actions,captureButton(false),0,WRAP,0,12,1);
        LinearLayout library=block(panel,box(true),12);
        library.setBackground(card());library.setPadding(dp(16),dp(14),dp(14),dp(14));
        place(library,new Icons(this,Icons.BOOK,blue),24,24,0,0,0);
        LinearLayout book=place(library,box(false),0,WRAP,0,12,1);
        block(book,text("浏览 Mac 笔记",15,ink,true),0);
        block(book,text("阅读 Markdown 和逻辑图",12,muted,false),2);
        place(library,text("›",23,muted,false),WRAP,WRAP,0,6,0);
        act(library,18,free,()->MacFolders.open(this,null));
        TextView note=block(panel,text(inbox.busy?"正在准备…":"照片先存手机。点「整理」可保留原稿，命名后存到 Mac。",12,muted,false),11);
        note.setGravity(Gravity.CENTER);
        List<File> waiting=inbox.list(false),done=inbox.list(true);
        refreshSettings(done);
        LinearLayout queue=block(panel,box(true),22);
        place(queue,text("照片队列",19,ink,true),0,WRAP,0,0,1);
        if(delivered&&!done.isEmpty())
            place(queue,button("清空已送达",muted,Color.TRANSPARENT,free,()->forget(done)),WRAP,WRAP,0,0,0);
        if(!delivered&&!waiting.isEmpty())
            place(queue,button(inbox.sending()?"发送中…":"只发全部原图",blue,tint,free,()->confirmSend(waiting)),WRAP,WRAP,0,0,0);
        LinearLayout tabs=block(panel,box(true),10);
        tabs.setBackground(fill(outline,15));tabs.setPadding(dp(4),dp(4),dp(4),dp(4));
        tab(tabs,false,waiting.size());tab(tabs,true,done.size());
        List<File> visible=delivered?done:waiting;
        if(visible.isEmpty()){
            LinearLayout empty=block(panel,box(false),14);empty.setGravity(Gravity.CENTER_HORIZONTAL);
            empty.setPadding(dp(16),dp(28),dp(16),dp(28));empty.setBackground(card());
            place(empty,new Icons(this,delivered?Icons.OK:Icons.BOX,blue),34,34,0,0,0);
            TextView label=block(empty,text(delivered?"还没有送达记录":"没有待发送的照片",16,ink,true),12);
            label.setGravity(Gravity.CENTER);
            TextView hint=block(empty,text(delivered?"电脑确认收到后，照片会出现在这里。":
                "拍一页手稿，或从相册导入。\n即使电脑不在身边，也能先存起来。",13,muted,false),6);
            hint.setGravity(Gravity.CENTER);
        }else{
            for(int i=0;i<Math.min(pageSize,visible.size());i++)row(visible.get(i));
            if(pageSize<visible.size())block(panel,button("显示更多",blue,tint,true,()->{pageSize+=18;redraw();}),12);
            TextView tip=block(panel,text(delivered?"点「笔记」可继续编辑，手机草稿与 Mac 上的文件彼此独立。":
                "点照片查看原图、只发照片或移除。点「整理」可选择保存格式。",12,muted,false),14);
            tip.setGravity(Gravity.CENTER);
        }
    }
    private void tab(LinearLayout tabs,boolean sent,int count){
        boolean selected=sent==delivered;
        TextView v=button((sent?"已送达":"待发送")+"  "+count,selected?ink:muted,
            selected?surface:Color.TRANSPARENT,true,()->{delivered=sent;pageSize=18;redraw();});
        v.setSelected(selected);place(tabs,v,0,WRAP,0,0,1);
    }
    private void row(File file){
        boolean queued=inbox.queued(file), sent=Inbox.sent(file);
        String reason=inbox.errors.get(file);
        LinearLayout row=block(panel,box(true),11);
        row.setPadding(dp(11),dp(11),dp(10),dp(11));row.setBackground(card());
        ImageView thumb=new ImageView(this);thumb.setBackground(fill(outline,9));thumb.setClipToOutline(true);
        thumb.setScaleType(ImageView.ScaleType.CENTER_CROP);place(row,thumb,56,72,0,0,0);load(thumb,file,true);
        LinearLayout meta=place(row,box(false),0,WRAP,0,12,1);
        block(meta,text(date.format(new Date(file.lastModified())),14,ink,true),0);
        block(meta,text(android.text.format.Formatter.formatShortFileSize(this,file.length())+" · "+
            (sent?"已送达":inbox.active(file)?"发送中…":queued?"排队中":reason!=null?"发送失败":"待发送"),
            12,sent?green:reason!=null?red:muted,false),4);
        if(reason!=null)block(meta,text(reason,12,red,false),5);
        if(!queued)place(row,button(NoteDraft.exists(file)?"笔记":"整理",blue,tint,!inbox.sending()&&!inbox.busy,
            ()->editNote(file)),WRAP,WRAP,0,6,0);
        if(!queued)act(row,18,true,()->preview(file));
    }
    void load(ImageView where,File file,boolean small){
        Bitmap cached=small?thumbnails.get(file.getName()):null;
        if(cached!=null){where.setImageBitmap(cached);return;}
        images.execute(()->{
            try{
                Bitmap image=Photos.decode(file,small?168:1550);
                runOnUiThread(()->{
                    if(isDestroyed()||!file.exists()){image.recycle();return;}
                    if(small)thumbnails.put(file.getName(),image);
                    where.setImageBitmap(image);
                });
            }catch(IOException|RuntimeException|OutOfMemoryError ignored){}
        });
    }

    void editNote(File file){
        if(!file.isFile()||inbox.sending()||inbox.busy||editor!=null)return;
        try{editor=new NoteDesk(this,file);editor.open();}
        catch(Exception e){editor=null;notifyUser("未能打开草稿，已保留原稿，请检查手机存储。");}
    }
    void preview(File file){
        if(!file.exists())return;
        boolean sent=Inbox.sent(file);
        if(delivered!=sent){delivered=sent;redraw();}
        Dialog popup=new Dialog(this,android.R.style.Theme_Material_NoActionBar);
        LinearLayout root=box(false);root.setBackgroundColor(0xff10151e);
        root.setPadding(dp(16),dp(12),dp(16),dp(14));
        LinearLayout head=block(root,box(true),0);
        place(head,text(sent?"已送达电脑":"检查笔记照片",19,WHITE,true),0,WRAP,0,6,1);
        place(head,button("关闭",WHITE,0xff263348,true,popup::dismiss),WRAP,WRAP,0,0,0);
        PagePreview image=new PagePreview(this);
        place(root,image,FULL,0,10,0,1);load(image.image,file,false);
        TextView info=block(root,text(sent?"移除本机副本不会影响电脑上的照片。":
            "选「原稿 HTML」保留笔迹与箭头，预览后存到 Mac。",13,0xffc8d7ef,false),13);
        info.setGravity(Gravity.CENTER);
        block(root,button(NoteDraft.exists(file)?"继续编辑笔记":"整理成笔记",WHITE,0xff2866ed,
            !inbox.busy&&!inbox.sending(),()->{popup.dismiss();editNote(file);}),10);
        LinearLayout buttons=block(root,box(true),10);
        place(buttons,button("移除",0xffffbdb1,0xff263348,!inbox.queued(file),
            ()->{popup.dismiss();forget(Collections.singletonList(file));}),WRAP,WRAP,0,0,0);
        place(buttons,button(sent?"完成":"留在队列",WHITE,0xff263348,true,popup::dismiss),0,WRAP,0,9,1);
        if(!sent)place(buttons,button(inbox.mac==null?"去配对":"只发照片",WHITE,0xff263348,
            !inbox.busy&&!inbox.sending(),()->{popup.dismiss();confirmSend(Collections.singletonList(file));}),
            0,WRAP,0,9,1.3f);
        popup.setContentView(root);popup.show();
    }

    private void confirmSend(List<File> files){
        if(inbox.mac==null){pair();return;}
        final Pairing target=inbox.mac;
        List<File> order=new ArrayList<>(files); Collections.reverse(order);
        new AlertDialog.Builder(this).setTitle("发送 "+files.size()+" 张照片？")
            .setMessage("目标电脑  "+target.host+"\n只发送原图至待分析队列，不包含手机草稿。要选文件夹，请改用「整理成笔记 → 存到 Mac」。")
            .setNegativeButton("取消",null)
            .setPositiveButton("发送",(d,i)->{if(target==inbox.mac)inbox.send(order);}).show();
    }

    private void forget(List<File> files){
        boolean sent=Inbox.sent(files.get(0));
        new AlertDialog.Builder(this).setTitle("从手机移除 "+files.size()+" 张照片？")
            .setMessage("照片和关联的本机笔记草稿将一起移除，无法撤销。"+(sent?"电脑文件和相册原图不会改变。":"未送达的手稿可能只有这一份。"))
            .setNegativeButton("取消",null)
            .setPositiveButton("移除",(d,i)->{for(File file:files)thumbnails.remove(file.getName());inbox.remove(files);}).show();
    }

    Dialog sheet(String title,String back,LinearLayout content) {
        int style=dark?android.R.style.Theme_Material_NoActionBar:android.R.style.Theme_Material_Light_NoActionBar;
        Dialog dialog=new Dialog(this,style);
        dialog.setTitle(title);
        LinearLayout root=box(false);
        root.setBackgroundColor(background);
        LinearLayout top=block(root,box(true),0);
        top.setPadding(dp(20),dp(10),dp(10),dp(8));
        place(top,text(title,21,ink,true),0,WRAP,0,0,1);
        place(top,button(back,blue,Color.TRANSPARENT,true,dialog::dismiss),WRAP,WRAP,0,0,0);
        ScrollView body=place(root,new ScrollView(this),FULL,0,0,0,1);
        body.setFillViewport(true);
        content.setPadding(dp(16),dp(8),dp(16),dp(32));
        body.addView(content,new FrameLayout.LayoutParams(FULL,WRAP));
        dialog.setContentView(root);
        Window win=dialog.getWindow();
        win.setStatusBarColor(background);win.setNavigationBarColor(background);
        win.getDecorView().setSystemUiVisibility(getWindow().getDecorView().getSystemUiVisibility());
        dialog.show();
        return dialog;
    }

    private void settings(){
        if(settingsDialog!=null)return;
        settingsBody=box(false);
        settingsDialog=sheet("设置","完成",settingsBody);
        settingsDialog.setOnDismissListener(d->{settingsDialog=null;settingsBody=null;});
        refreshSettings(inbox.list(true));
    }
    private void setting(int glyph,String title,String hint,boolean enabled,Runnable open) {
        LinearLayout row=block(settingsBody,box(true),10);
        row.setBackground(card());
        row.setPadding(dp(16),dp(16),dp(16),dp(16));
        place(row,new Icons(this,glyph,blue),23,23,0,0,0);
        LinearLayout detail=place(row,box(false),0,WRAP,0,13,1);
        block(detail,text(title,16,ink,true),0);
        block(detail,text(hint,13,muted,false),3);
        if(enabled)place(row,text("›",22,muted,false),WRAP,WRAP,0,8,0);
        act(row,18,enabled,open);
    }
    private void refreshSettings(List<File> done) {
        if(settingsBody==null)return;
        settingsBody.removeAllViews();
        boolean free=!inbox.busy&&!inbox.sending();
        setting(Icons.BOOK,"使用指南","拍照、AI 整理、选择目录与手机预览",true,this::guide);
        String ai=MobileAI.summary(this);
        setting(Icons.SETTINGS,"AI 模型",ai==null?"仅存手机 · 设置接口、密钥和模型":ai,free,()->MobileAI.settings(this,this::redraw));
        setting(Icons.QR,inbox.mac!=null?"管理配对":"配对 Mac",
            inbox.mac!=null?inbox.mac.host+" · 重新扫码或解除配对":"拍摄二维码、选择截图或粘贴链接",
            free,()->{settingsDialog.dismiss();pair();});
        setting(Icons.BOX,"清空已送达",done.isEmpty()?"暂无已送达的照片":
            "清除 "+done.size()+" 张本机照片及关联的草稿",free&&!done.isEmpty(),()->forget(done));
        TextView note=block(settingsBody,text("配对码只给自己的设备使用。卸载前，请先确认待发送的照片已经送达。",13,muted,false),18);
        note.setPadding(dp(5),0,dp(5),0);
    }
    private void step(LinearLayout content,int n,String title,String note){
        LinearLayout row=block(content,box(true),10);
        row.setPadding(dp(12),dp(15),dp(14),dp(15));row.setBackground(card());
        GuideScene art=place(row,new GuideScene(this,n),72,72,0,0,0);
        art.setBackground(fill(tint,15));
        LinearLayout detail=place(row,box(false),0,WRAP,0,13,1);
        block(detail,text(n+"  "+title,16,ink,true),0);
        TextView body=block(detail,text(note,14,muted,false),5);
        body.setLineSpacing(dp(3),1);
    }
    private void guide(){
        LinearLayout content=box(false);
        step(content,1,"拍一页笔记","点「拍摄笔记」或「相册导入」。双击放大检查字迹。电脑不在身边时，点「留在队列」。");
        step(content,2,"扫码配对","两端连接同一 Wi-Fi。在 Mac 的「手写笔记 → 手机收件箱」点「开启接收」。在手机上点「去配对」，拍下电脑上的二维码。");
        step(content,3,"发送照片","点「只发照片」或「只发全部原图」，核对电脑地址。看到「已送达」后就能在电脑上取回。");
        step(content,4,"在 Mac 上整理","打开「手机收件箱 → 待分析」，按页码顺序选图，点「加入原稿」。可在本机识别，也可手动交给 AI。");
        step(content,5,"整理成笔记","「原稿 HTML」保留照片中的排版与符号。可写说明，点「预览」放大校对。电脑上打开后可标注并导出 PNG。");
        step(content,6,"用手机 AI","如需整理为 Markdown 或逻辑图，先在「设置 → AI 模型」填写手机自己的密钥、选择读图模型。切换格式后点「AI 整理」。");
        step(content,7,"存到 Mac","Mac 端选「选择文件夹并新建笔记」后开启接收，手机重新扫码。填写导出文件夹名称，留空则沿用笔记名。点「存到 Mac」，选择上级目录并确认。");
        step(content,8,"浏览已有笔记","Mac 端先选「浏览和新建笔记」再开启接收，扫本次二维码。首页点「浏览 Mac 笔记」，可看已保存的 .md 与 .canvas。");
        TextView tip=block(content,text("发送失败时，先检查电脑是否仍在接收。每次开启有效 30 分钟，重新开启后可点「重试」。",13,muted,false),16);
        tip.setPadding(dp(4),0,dp(4),0);
        sheet("使用指南","返回设置",content);
    }
    void pair(){
        if(inbox.busy||inbox.sending())return;
        boolean paired=inbox.mac!=null;
        String[] labels=paired?new String[]{"拍摄配对二维码","从相册选择二维码","粘贴配对链接","解除配对"}:
            new String[]{"拍摄配对二维码","从相册选择二维码","粘贴配对链接"};
        new AlertDialog.Builder(this).setTitle(paired?"管理 Mac · "+inbox.mac.host:"在 Mac 打开手机接收")
            .setItems(labels,(dialog,choice)->{
                if(choice==0)launch(SCAN);
                else if(choice==1)launch(CHOOSE_QR);
                else if(choice==2)paste();
                else new AlertDialog.Builder(this).setTitle("解除这台 Mac 的配对？")
                    .setMessage("将移除手机上的连接凭据，保留本机照片。")
                    .setNegativeButton("取消",null).setPositiveButton("解除配对",(d,i)->inbox.updatePairing(null)).show();
            }).setNegativeButton("关闭",null).show();
    }
    private void paste(){
        EditText field=new EditText(this);
        field.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        field.setHint("frock://receive?…");field.setSingleLine(true);field.setSaveEnabled(false);
        field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        field.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("粘贴配对链接")
            .setMessage("请使用自己电脑上的链接，不要将它分享给其他人。")
            .setView(field).setNegativeButton("取消",null).setPositiveButton("下一步",(d,i)->{
                String link=field.getText().toString().trim();field.setText("");
                try{confirmMac(Pairing.parse(link),link);}catch(IllegalArgumentException e){notifyUser(e.getMessage());}
            }).create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();
    }
    void confirmMac(Pairing target,String link){
        new AlertDialog.Builder(this).setTitle("配对这台 Mac？")
            .setMessage("局域网地址  "+target.host+":"+target.port+"\n请与电脑上的地址核对。配对后仍需手动确认发送。")
            .setNegativeButton("取消",null).setPositiveButton("配对",(d,i)->inbox.updatePairing(link)).show();
    }

    private void launch(int code){
        if(inbox.busy)return;
        try{
            Intent intent;
            if(code==SNAP || code==SCAN){
                cameraFile=CaptureProvider.create(this);
                intent=new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT,cameraFile)
                    .addFlags(CaptureProvider.FLAGS);
                intent.setClipData(ClipData.newRawUri("photo",cameraFile));
            }else{
                intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("image/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }
            startActivityForResult(intent,code);
        } catch(IOException|RuntimeException e){
            if(cameraFile!=null){CaptureProvider.path(this,cameraFile).delete();cameraFile=null;}
            notifyUser("无法打开相机或选图工具，请尝试其他导入方式。");
        }
    }

    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code<SNAP||code>CHOOSE_QR)return;
        boolean camera=code==SNAP || code==SCAN;
        Uri selected=camera?cameraFile:data==null?null:data.getData();
        if(camera&&selected!=null){
            revokeUriPermission(selected,CaptureProvider.FLAGS);
            cameraFile=null;
            if(result!=RESULT_OK)CaptureProvider.path(this,selected).delete();
        }
        if(result!=RESULT_OK)return;
        if(selected==null){notifyUser("没有收到照片，请重新选择。");return;}
        inbox.importItem(selected,camera,code==SCAN||code==CHOOSE_QR);
    }
}
