package io.moyu.frock.capture;

import android.app.*;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.*;
import android.graphics.drawable.*;
import android.os.CancellationSignal;
import android.text.*;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.widget.*;
import io.moyu.frock.capture.MobileAIClient.Problem;
import java.util.*;

final class MobileAIEditor {
    private static final int FULL=-1,WRAP=-2;
    private static final int FETCH=1,TEST=2,SAVE=3,DELETE=4;
    private final Activity host;
    private final Dialog dialog;
    private final Runnable saved;
    private final MobileAI.Profile profile;
    private final int background,surface,ink,muted,blue,tint,outline,green,red;
    private EditText address,key,model;
    private TextView notice,hint,save,test,fetch,clear,back;
    private CancellationSignal pending;
    private int operation;

    MobileAIEditor(Activity activity,Runnable onSaved){
        host=activity;saved=onSaved;
        boolean dark=(host.getResources().getConfiguration().uiMode&Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
        background=dark?0xff10161f:0xfff5f7fb;surface=dark?0xff1d2532:Color.WHITE;
        ink=dark?0xfff3f7ff:0xff141f36;muted=dark?0xffadbdd2:0xff5c6b83;
        blue=dark?0xff9fc3ff:0xff2458cb;tint=dark?0xff223650:0xffe7efff;
        green=dark?0xff65d8ab:0xff117552;red=dark?0xffffab9a:0xffad4830;
        outline=dark?0xff334057:0xffdce4f0;
        profile=MobileAI.load(host);
        dialog=new Dialog(host,dark?android.R.style.Theme_Material_NoActionBar:android.R.style.Theme_Material_Light_NoActionBar);
    }

    private int dp(int n){return Math.round(n*host.getResources().getDisplayMetrics().density);}
    private GradientDrawable bg(int color,int radius,boolean border){
        GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));
        if(border)d.setStroke(dp(1),outline);return d;
    }
    private LinearLayout box(boolean row){
        LinearLayout v=new LinearLayout(host);v.setOrientation(row?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);
        if(row)v.setGravity(Gravity.CENTER_VERTICAL);return v;
    }
    private <V extends View> V add(LinearLayout parent,V view,int top,int left,boolean stretch){
        boolean row=parent.getOrientation()==LinearLayout.HORIZONTAL;
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(row?(stretch?0:WRAP):FULL,!row&&stretch?0:WRAP,stretch?1f:0f);
        p.setMargins(dp(left),dp(top),0,0);parent.addView(view,p);return view;
    }
    private <V extends View> V block(LinearLayout p,V view,int top){return add(p,view,top,0,false);}
    private TextView label(String text,int size,int color,boolean bold){
        TextView v=new TextView(host);v.setText(text);v.setTextSize(size);v.setTextColor(color);
        v.setLineSpacing(dp(2),1);if(bold)v.setTypeface(Typeface.DEFAULT_BOLD);return v;
    }
    private TextView button(String title,int color,int fill,Runnable tap){
        TextView b=label(title,14,color,true);
        b.setGravity(Gravity.CENTER);b.setMinHeight(dp(46));b.setPadding(dp(13),dp(8),dp(13),dp(8));
        b.setBackground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x353b74ff),bg(fill,13,false),null));
        b.setFocusable(true);b.setOnClickListener(v->tap.run());return b;
    }
    private EditText field(String name,String placeholder,int type){
        EditText v=new EditText(host);v.setSingleLine(true);v.setInputType(InputType.TYPE_CLASS_TEXT|type|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        v.setContentDescription(name);v.setHint(placeholder);v.setTextColor(ink);v.setHintTextColor(muted);v.setTextSize(15);
        v.setSaveEnabled(false);v.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        v.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING|EditorInfo.IME_ACTION_DONE);
        v.setPadding(dp(12),dp(10),dp(12),dp(10));v.setMinHeight(dp(48));v.setBackground(bg(background,11,true));
        return v;
    }
    private LinearLayout card(LinearLayout panel){
        LinearLayout v=block(panel,box(false),14);v.setPadding(dp(16),dp(14),dp(16),dp(14));
        v.setBackground(bg(surface,18,true));return v;
    }
    private interface Edit {void changed(String value);}
    private void watch(EditText field,Edit action){
        field.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence t,int s,int n,int after){}
            public void onTextChanged(CharSequence t,int s,int before,int count){}
            public void afterTextChanged(Editable t){action.changed(t.toString());}
        });
    }

    void show(){
        dialog.setTitle("手机 AI 设置");
        Window win=dialog.getWindow();
        win.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        win.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE|WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN);
        win.setStatusBarColor(background);win.setNavigationBarColor(background);
        win.getDecorView().setSystemUiVisibility(host.getWindow().getDecorView().getSystemUiVisibility());
        LinearLayout root=box(false);root.setBackgroundColor(background);
        LinearLayout header=block(root,box(true),0);header.setPadding(dp(20),dp(10),dp(9),dp(6));
        add(header,label("手机 AI 设置",21,ink,true),0,0,true);
        back=block(header,button("关闭",blue,Color.TRANSPARENT,dialog::dismiss),0);
        ScrollView scroll=add(root,new ScrollView(host),0,0,true);
        LinearLayout panel=box(false);panel.setPadding(dp(16),dp(6),dp(16),dp(20));
        int width=Math.min(host.getResources().getConfiguration().screenWidthDp,680);
        scroll.addView(panel,new FrameLayout.LayoutParams(width>0 && width==680?dp(width):FULL,WRAP,Gravity.CENTER_HORIZONTAL));
        block(panel,label("照片由手机直接发给选定的服务。手机和 Mac 各自保存设置。",13,muted,false),0);
        LinearLayout service=card(panel);
        block(service,label("服务地址",15,ink,true),0);
        address=block(service,field("服务地址","https://你的服务域名/v1",InputType.TYPE_TEXT_VARIATION_URI),8);
        address.setText(profile==null?MobileAIClient.DEFAULT_BASE:profile.base);
        block(service,label("支持兼容 OpenAI 的 Chat Completions 接口。",12,muted,false),6);
        block(service,label("API 密钥",15,ink,true),16);
        key=block(service,field("API 密钥","输入手机使用的密钥",InputType.TYPE_TEXT_VARIATION_PASSWORD),8);
        hint=block(service,label("",12,muted,false),6);
        LinearLayout choose=card(panel),row=block(choose,box(true),0);
        add(row,label("识别模型",15,ink,true),0,0,true);
        fetch=block(row,button("获取模型",blue,tint,()->run(FETCH)),0);
        model=block(choose,field("识别模型","选择模型或输入模型 ID",0),9);
        model.setText(profile==null?MobileAIClient.DEFAULT_MODEL:profile.model);
        block(choose,label("请选择支持图片输入的模型，也可以手动填写 ID。",12,muted,false),7);
        clear=block(panel,button("清除手机 AI 配置",red,Color.TRANSPARENT,this::confirmDelete),12);
        clear.setVisibility(profile==null && !new java.io.File(host.getNoBackupFilesDir(),"phone-ai-v1.bin").exists()?View.GONE:View.VISIBLE);
        LinearLayout actions=block(root,box(false),0);
        actions.setPadding(dp(16),dp(10),dp(16),dp(14));actions.setBackgroundColor(surface);
        notice=block(actions,label("",13,muted,false),0);
        LinearLayout buttons=block(actions,box(true),10);
        test=add(buttons,button("测试连接",blue,tint,()->run(TEST)),0,0,true);
        save=add(buttons,button("保存设置",Color.WHITE,0xff2458cb,()->run(SAVE)),0,10,true);
        watch(address,value->{
            boolean removed=key.length()>0;
            if(removed)key.setText("");
            setHint();reset();
            if(removed)message("地址已更改，请重新填写密钥。",red);
        });
        watch(model,value->reset());
        watch(key,value->reset());
        setHint();reset();
        dialog.setOnDismissListener(d->{
            if(pending!=null)pending.cancel();
            pending=null;key.setText("");
        });
        dialog.setContentView(root);
        dialog.show();
    }
    private void setHint(){
        boolean same=false;
        try { same=profile!=null && profile.base.equals(MobileAIClient.base(address.getText().toString())); }
        catch(Problem ignored){}
        key.setHint(same?"密钥已保存，留空沿用":"输入手机使用的密钥");
        hint.setText(same?"密钥已在本机加密保存。输入新密钥即可替换。":
            profile==null?"密钥由 Android 密钥库加密保护，仅用于此地址。":"更换地址需要重新输入密钥。保存后将替换原配置。");
    }
    private void message(String text,int color){notice.setText(text);notice.setTextColor(color);}
    private void reset(){message("测试只发送一句问候，不上传照片，可能产生少量费用。",muted);}
    private void confirmDelete(){
        new AlertDialog.Builder(host).setTitle("清除手机 AI 配置？")
            .setMessage("将删除这台手机上的服务地址、模型和密钥。原照片、识别结果和 Mac 配置会保留。")
            .setNegativeButton("取消",null).setPositiveButton("清除",(d,i)->run(DELETE)).show();
    }

    private void updateButtons(){
        boolean idle=pending==null,writing=!idle && (operation==SAVE || operation==DELETE);
        dialog.setCancelable(!writing);
        back.setEnabled(!writing);
        for(View v:new View[]{address,key,model,clear,save,test,fetch}){
            boolean enabled=idle || (v==fetch && operation==FETCH) || (v==test && operation==TEST);
            v.setEnabled(enabled);v.setAlpha(enabled?1f:.52f);
        }
        test.setText(!idle && operation==TEST?"取消测试":"测试连接");
        fetch.setText(!idle && operation==FETCH?"取消获取":"获取模型");
    }
    private void run(int action){
        if(pending!=null){pending.cancel();pending=null;updateButtons();message("请求已取消。",muted);return;}
        final String url=address.getText().toString().trim(),id=model.getText().toString().trim(),typed=key.getText().toString().trim();
        final Context context=host.getApplicationContext();
        final CancellationSignal signal=new CancellationSignal();
        pending=signal;operation=action;
        updateButtons();
        message(action==TEST?"正在测试连接…":action==FETCH?"正在获取模型列表…":action==SAVE?"正在保存…":"正在清除…",blue);
        new Thread(()->{
            try {
                String[] options=null;
                if(action==DELETE)MobileAI.clear(context);
                else {
                    String base=MobileAIClient.base(url);
                    if(action!=FETCH && !MobileAIClient.validModel(id))throw new Problem("请选择模型或填写有效的模型 ID。");
                    String token=MobileAI.key(context,profile,base,typed);
                    if(action==FETCH)options=MobileAIClient.models(base,token,signal);
                    else if(action==TEST)MobileAIClient.chat(base,token,id,null,null,signal);
                    else MobileAI.save(context,base,id,token);
                }
                finish(signal,action,options,null);
            } catch(Problem e){finish(signal,action,null,e.getMessage());}
              catch(Exception|OutOfMemoryError e){finish(signal,action,null,"暂时无法完成，请检查配置后重试。");}
        },"frock-ai-settings").start();
    }
    private void finish(CancellationSignal signal,int action,String[] options,String failure){
        host.runOnUiThread(()->{
            if(pending!=signal || !dialog.isShowing() || host.isFinishing() || host.isDestroyed())return;
            pending=null;updateButtons();
            if(failure!=null){message(failure,red);return;}
            if(action==FETCH){message("已获取 "+options.length+" 个模型。",green);picker(options);return;}
            if(action==TEST){message("模型已回复测试问候。测试不会保存设置或验证图片识别。",green);return;}
            dialog.dismiss();
            Toast.makeText(host,action==DELETE?"手机 AI 配置已清除":"手机 AI 设置已保存",Toast.LENGTH_SHORT).show();
            if(saved!=null)saved.run();
        });
    }
    private void picker(String[] ids){
        LinearLayout body=box(false);body.setPadding(dp(18),dp(10),dp(18),0);
        EditText query=block(body,field("搜索模型","搜索 "+ids.length+" 个模型",0),0);
        ListView list=block(body,new ListView(host),8);
        list.getLayoutParams().height=dp(Math.min(340,Math.max(138,host.getResources().getConfiguration().screenHeightDp/3)));
        ArrayAdapter<String> adapter=new ArrayAdapter<>(host,android.R.layout.simple_list_item_single_choice);
        list.setChoiceMode(ListView.CHOICE_MODE_SINGLE);list.setAdapter(adapter);
        TextView empty=block(body,label("无匹配模型，可返回手动填写。",13,muted,false),8);list.setEmptyView(empty);
        Edit filter=value->{
            String match=value.trim().toLowerCase(Locale.ROOT);
            adapter.setNotifyOnChange(false);adapter.clear();list.clearChoices();
            for(String id:ids)if(id.toLowerCase(Locale.ROOT).contains(match))adapter.add(id);
            adapter.notifyDataSetChanged();
            int selected=adapter.getPosition(model.getText().toString().trim());
            if(selected>=0)list.setItemChecked(selected,true);
        };
        watch(query,filter);filter.changed("");
        AlertDialog picker=new AlertDialog.Builder(host).setTitle("选择识别模型").setView(body)
            .setNegativeButton("取消",null).create();
        picker.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        list.setOnItemClickListener((p,v,i,id)->{model.setText(adapter.getItem(i));picker.dismiss();});
        picker.show();
    }
}
