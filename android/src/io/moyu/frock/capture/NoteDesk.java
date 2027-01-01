package io.moyu.frock.capture;

import android.app.*;
import android.graphics.*;
import android.os.*;
import android.text.*;
import android.view.*;
import android.widget.*;
import java.io.File;
import static io.moyu.frock.capture.MainActivity.*;

/** One editor per photo. Photos and drafts stay on this device unless the user confirms a destination. */
final class NoteDesk {
    final MainActivity a;
    File photo;
    final NoteDraft draft;
    Dialog sheet,progress;
    EditText title,folder,body;
    TextView html,md,board,status,hint,ai,undo,model,receipt;
    String undoText,undoTitle;
    boolean loading,dirty;
    final Handler main=new Handler(Looper.getMainLooper());
    final Runnable saveSoon=()->flush();
    CancellationSignal cancel;

    NoteDesk(MainActivity activity,File file)throws Exception{
        a=activity;photo=file;draft=new NoteDraft(photo);
    }

    EditText field(String placeholder,boolean multiline){
        EditText input=new EditText(a);
        input.setTextSize(multiline?15:17);
        input.setInputType(InputType.TYPE_CLASS_TEXT | (multiline?InputType.TYPE_TEXT_FLAG_MULTI_LINE:0));
        if(!multiline)input.setSingleLine(true);
        input.setTextColor(a.ink);input.setHintTextColor(a.muted);
        input.setBackground(a.card());input.setPadding(a.dp(14),a.dp(13),a.dp(14),a.dp(13));
        input.setHint(placeholder);input.setGravity(Gravity.START|Gravity.TOP);
        input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(multiline?98304:64)});
        input.setSaveEnabled(false);
        input.setLineSpacing(a.dp(3),1.13f);
        if(multiline){input.setMinLines(7);input.setMaxLines(15);input.setVerticalScrollBarEnabled(true);
            input.setOnTouchListener((v,event)->{
                if(event.getActionMasked()==MotionEvent.ACTION_DOWN && (v.canScrollVertically(1)||v.canScrollVertically(-1)))
                    v.getParent().requestDisallowInterceptTouchEvent(true);
                return false;
            });
        }
        return input;
    }

    void open(){
        LinearLayout root=a.box(false);root.setFocusableInTouchMode(true);
        LinearLayout head=a.block(root,a.box(true),5);
        ImageView thumb=new ImageView(a);thumb.setScaleType(ImageView.ScaleType.CENTER_CROP);
        thumb.setBackground(a.fill(a.tint,9));thumb.setClipToOutline(true);thumb.setContentDescription("放大查看手写原稿");
        a.place(head,thumb,60,66,0,0,0);a.load(thumb,photo,true);
        a.act(thumb,9,true,this::original);
        LinearLayout meta=a.place(head,a.box(false),0,WRAP,0,12,1);
        a.block(meta,a.text("查看原稿  ›",15,a.ink,true),1);
        status=a.block(meta,a.text(NoteDraft.exists(photo)?"本机草稿":"编辑后自动保存到手机",12,a.muted,false),4);
        a.act(meta,6,true,this::original);
        a.place(head,a.button("预览",a.blue,a.tint,true,this::preview),WRAP,WRAP,0,4,0);
        a.block(root,a.text("笔记名称",13,a.muted,true),14);
        title=a.block(root,field("笔记名称",false),5);
        a.block(root,a.text("导出文件夹名称 · 最多 52 个字符，留空跟随笔记名",13,a.muted,true),12);
        folder=a.block(root,field(NoteComposer.folderName(draft.title,""),false),5);
        folder.setFilters(new InputFilter[]{new InputFilter.LengthFilter(104)});
        LinearLayout modes=a.block(root,a.box(true),12);
        modes.setBackground(a.fill(a.outline,14));modes.setPadding(a.dp(4),a.dp(4),a.dp(4),a.dp(4));
        html=tab(modes,"原稿 HTML",NoteComposer.HTML,1.25f);
        md=tab(modes,"Markdown",NoteComposer.MD,1.3f);
        board=tab(modes,"逻辑图",NoteComposer.BOARD,1);
        hint=a.block(root,a.text("",12,a.muted,false),9);
        body=a.block(root,field("",true),9);
        LinearLayout tools=a.block(root,a.box(true),10);
        ai=a.place(tools,a.button("AI 整理",a.blue,a.tint,true,this::ask),0,WRAP,0,0,1);
        undo=a.place(tools,a.button("撤销整理",a.blue,a.tint,true,this::restore),WRAP,WRAP,0,6,0);
        undo.setVisibility(View.GONE);
        a.place(tools,a.button("存到 Mac",WHITE,0xff2458cb,true,this::choose),0,WRAP,0,8,1.2f);
        receipt=a.block(root,a.text("",13,a.green,false),10);
        model=a.block(root,a.text("",13,a.blue,true),12);
        model.setMinHeight(a.dp(42));model.setGravity(Gravity.CENTER_VERTICAL);
        a.act(model,8,true,()->MobileAI.settings(a,this::refresh));
        a.block(root,a.text("预览仅在本机进行。存到 Mac 后，手机上仍会保留原图和草稿。",12,a.muted,false),4);
        title.setText(draft.title);folder.setText(draft.folder);
        TextWatcher watcher=new TextWatcher(){
            public void onTextChanged(CharSequence s,int start,int before,int count){}
            public void beforeTextChanged(CharSequence s,int start,int count,int after){}
            public void afterTextChanged(Editable e){
                if(loading)return;
                if(e==title.getText())folder.setHint(NoteComposer.folderName(e.toString(),""));
                changed();
            }
        };
        title.addTextChangedListener(watcher);folder.addTextChangedListener(watcher);body.addTextChangedListener(watcher);
        paint();refresh();
        root.requestFocus();
        sheet=a.sheet("整理成笔记","完成",root);
        sheet.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE|WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN);
        sheet.setOnDismissListener(d->{destroy();a.editor=null;a.redraw();});
    }

    TextView tab(LinearLayout modes,String label,String format,float weight){
        TextView item=a.place(modes,a.button(label,a.ink,a.surface,true,()->switchMode(format)),0,WRAP,0,0,weight);
        item.setPadding(a.dp(3),a.dp(8),a.dp(3),a.dp(8));
        item.setTextSize(13);
        item.setTag(format);
        return item;
    }

    void refresh(){
        String name=MobileAI.summary(a);
        model.setText(name==null?"设置 AI 模型与密钥  ›":"模型   "+name+"  ›");
        receipt.setText(draft.receipt.isEmpty()?"":"上次存入  "+draft.receipt);
        receipt.setVisibility(draft.receipt.isEmpty()?View.GONE:View.VISIBLE);
    }
    void original(){photoPreview(null);}
    void photoPreview(String caption){
        Dialog popup=new Dialog(a,android.R.style.Theme_Material_NoActionBar);
        LinearLayout container=a.box(false);
        container.setBackgroundColor(0xff10151e);
        container.setPadding(a.dp(12),a.dp(8),a.dp(12),a.dp(12));
        LinearLayout bar=a.block(container,a.box(true),0);
        TextView heading=a.place(bar,a.text(caption==null?"手写原稿":draft.title,17,WHITE,true),0,WRAP,0,4,1);
        heading.setSingleLine(true);heading.setEllipsize(TextUtils.TruncateAt.END);
        a.place(bar,a.button("返回编辑",WHITE,0xff263348,true,popup::dismiss),WRAP,WRAP,0,6,0);
        PagePreview image=new PagePreview(a);
        a.place(container,image,FULL,0,8,0,1);
        if(caption!=null&&!caption.isEmpty()){
            TextView note=a.block(container,a.text(caption,15,WHITE,false),10);
            note.setMaxHeight(a.dp(110));
            note.setMovementMethod(new android.text.method.ScrollingMovementMethod());
            note.setVerticalScrollBarEnabled(true);
        }
        a.load(image.image,photo,false);popup.setContentView(container);popup.show();
    }
    void paint(){
        boolean graph=draft.graph(),photoMode=draft.html();
        for(TextView tab:new TextView[]{html,md,board}){
            boolean selected=draft.format.equals(tab.getTag());
            tab.setSelected(selected);tab.setTextColor(selected?a.blue:a.muted);
            tab.setBackground(a.fill(selected?a.surface:Color.TRANSPARENT,11));
        }
        hint.setText(photoMode?"保留照片上的字迹、箭头和插入符号。存到 Mac 后可在原图上加标注、导出 PNG。":
            graph?"每行一张卡片，缩进两个空格建立子节点。竖线后可写说明。":"支持标题、列表、表格和代码块。各格式分别保留编辑内容。");
        body.setHint(photoMode?"补充说明（选填）":graph?"- 研究问题 | 想要验证的猜想\n  - 实验设计\n  - 对照组\n- 结果与讨论":"输入 Markdown，或点「AI 整理」识别手写内容…");
        body.setMinLines(photoMode?3:7);
        ai.setVisibility(photoMode?View.GONE:View.VISIBLE);
        model.setVisibility(photoMode?View.GONE:View.VISIBLE);
        loading=true;body.setText(draft.text());loading=false;
    }
    void capture(){
        draft.title=title.getText().toString();draft.folder=folder.getText().toString();
        draft.text(body.getText().toString());
    }
    void changed(){
        dirty=true;
        main.removeCallbacks(saveSoon);main.postDelayed(saveSoon,550);
        status.setText("正在编辑…");
    }
    boolean flush(){
        main.removeCallbacks(saveSoon);
        if(!dirty||body==null)return true;
        capture();
        if(!draft.write()){
            status.setText("保存失败，请检查空间");a.notifyUser("未能保存本机草稿，请保留正在编辑的文字。");return false;
        }
        dirty=false;status.setText("已保存到手机");
        return true;
    }
    void destroy(){
        flush();
        if(cancel!=null)cancel.cancel();
        if(progress!=null)progress.dismiss();
    }
    void switchMode(String format){
        if(draft.format.equals(format))return;
        capture();
        draft.select(format);
        undo.setVisibility(View.GONE);
        paint();changed();
    }
    String content(){
        capture();
        try{return NoteComposer.render(draft.title,draft.text(),draft.format);}
        catch(IllegalArgumentException e){a.notifyUser(e.getMessage());}
        catch(Exception e){a.notifyUser("请检查笔记格式。");}
        return null;
    }
    void preview(){
        String result=content();
        if(result==null)return;
        if(draft.html())photoPreview(result);
        else NotePreview.show(a,draft.title,draft.format,result);
    }
    void restore(){
        Runnable apply=()->{
            title.setText(undoTitle);body.setText(undoText);undo.setVisibility(View.GONE);flush();
        };
        new AlertDialog.Builder(a).setTitle("恢复 AI 整理前的草稿？").setMessage("会替换当前标题与正文，包括你刚才的修改。")
            .setNegativeButton("取消",null).setPositiveButton("恢复",(d,i)->apply.run()).show();
    }
    void ask(){
        String name=MobileAI.summary(a);
        if(name==null){MobileAI.settings(a,this::refresh);return;}
        LinearLayout area=a.box(false);area.setPadding(a.dp(20),0,a.dp(20),0);
        EditText prompt=field("例如，保留公式和推导顺序",true);prompt.setMinLines(2);prompt.setMaxLines(4);
        prompt.setFilters(new InputFilter[]{new InputFilter.LengthFilter(1200)});
        a.block(area,prompt,12);
        new AlertDialog.Builder(a).setTitle(draft.graph()?"生成逻辑图":"识别为 Markdown")
            .setMessage("将这张照片和下方要求发送至 "+name+"，可能产生费用。不会附带现有笔记。")
            .setView(area).setNegativeButton("取消",null)
            .setPositiveButton("发送并整理",(d,i)->generate(name,prompt.getText().toString())).show();
    }
    void generate(String name,String instruction){
        if(!flush())return;
        capture();
        CancellationSignal signal=new CancellationSignal();cancel=signal;
        String prompt=NoteComposer.prompt(draft.graph(),instruction);
        progress=new AlertDialog.Builder(a).setTitle("正在整理手稿…").setMessage("完成后先检查结果，再决定是否存到 Mac。")
            .setNegativeButton("停止",(d,i)->signal.cancel()).setOnCancelListener(d->signal.cancel()).show();
        a.notes.execute(()->{
            try{
                String result=NoteComposer.clean(MobileAI.generate(a,photo,prompt,signal,name));
                a.runOnUiThread(()->{
                    if(!active()||signal.isCanceled()||cancel!=signal)return;
                    progress.dismiss();cancel=null;
                    new AlertDialog.Builder(a).setTitle("整理完成").setMessage(draft.text().trim().isEmpty()?"将结果放入当前草稿，检查后可以继续编辑。":"替换当前格式的草稿？原照片不变，可以撤销本次整理。")
                        .setNegativeButton("放弃",null)
                        .setPositiveButton("采用结果",(d,i)->{
                            undoText=draft.text();undoTitle=draft.title;
                            String heading=NoteComposer.heading(result);
                            if(!heading.isEmpty()&&draft.title.startsWith("手写笔记 "))title.setText(heading);
                            body.setText(result);undo.setVisibility(View.VISIBLE);flush();preview();
                        }).setNeutralButton("先预览",null).show().getButton(AlertDialog.BUTTON_NEUTRAL)
                        .setOnClickListener(v->{
                            try{NotePreview.show(a,draft.title,draft.format,NoteComposer.render(draft.title,result,draft.format));}
                            catch(Exception ex){a.notifyUser("暂时无法预览，可以采用后继续精简编辑。");}
                        });
                });
            }catch(Exception e){
                a.runOnUiThread(()->{
                    if(!active()||signal.isCanceled()||cancel!=signal)return;
                    progress.dismiss();cancel=null;
                    a.notifyUser(e instanceof MobileAIClient.Problem||e instanceof IllegalArgumentException?e.getMessage():"暂时无法整理，请检查模型和网络。");
                });
            }
        });
    }
    boolean active(){return !a.isFinishing()&&!a.isDestroyed()&&sheet.isShowing();}
    void choose(){
        if(!flush())return;
        String result=content();
        if(result==null)return;
        String requested;
        try{requested=NoteComposer.folderName(draft.title,draft.folder);}
        catch(IllegalArgumentException e){folder.setError(e.getMessage());folder.requestFocus();return;}
        if(a.inbox.mac==null){
            new AlertDialog.Builder(a).setTitle("先选择 Mac 项目").setMessage("在 Mac 的 frock 中打开「手写笔记 → 手机收件箱」，选择「选择文件夹并新建笔记」或「浏览和新建笔记」，开启接收后扫码。配对完成再点存到 Mac。")
                .setPositiveButton("去配对",(d,i)->a.pair()).setNegativeButton("暂不",null).show();return;
        }
        MacFolders.open(a,(mac,project,session,path,namedNotes)->{
            if(!namedNotes&&draft.html()){
                a.notifyUser("这台 Mac 还不支持原稿 HTML，请更新电脑端 frock 后重新开启接收。");return;
            }
            String destination=project+(".".equals(path)?"":" / "+path);
            String newFolder=namedNotes?requested:null;
            String name=NoteComposer.fileStem(draft.title)+(draft.html()?".frock.html":"."+draft.format);
            String detail=namedNotes?"新文件夹重名时自动编号。":"旧版 Mac 不支持新建文件夹，将直接存入所选目录。同名文件自动编号。";
            new AlertDialog.Builder(a).setTitle(draft.html()?"保存原稿 HTML？":draft.graph()?"新建逻辑图？":"新建 Markdown 笔记？")
                .setMessage(destination+(namedNotes?" / "+newFolder:"")+"\n"+name+"\n\n"+
                    (draft.html()?"原图嵌入 HTML。":"同时发送手稿原图。")+detail)
                .setNegativeButton("取消",null)
                .setPositiveButton("确认存入",(d,i)->send(mac,project,session,path,newFolder,destination,result)).show();
        });
    }
    void send(Pairing mac,String project,String session,String path,String newFolder,String destination,String result){
        if(a.inbox.mac!=mac||!photo.isFile()){a.notifyUser("配对或原稿已变化，请重新选择。");return;}
        String id;
        try{id=draft.prepare(project,path,newFolder,result);}catch(Exception e){a.notifyUser("无法保存草稿，请检查手机空间。");return;}
        progress=new AlertDialog.Builder(a).setMessage("正在存入 "+destination+"…").setCancelable(false).show();
        a.notes.execute(()->{
            try{
                String file=MobileProject.save(mac,session,path,newFolder,draft.title.trim(),draft.format,result,id,photo);
                a.runOnUiThread(()->{
                    if(!active())return;
                    progress.dismiss();
                    draft.receipt=destination+" / "+file;
                    photo=a.inbox.noteReceived(photo);
                    dirty=true;flush();refresh();
                    a.notifyUser("已存入 "+draft.receipt);
                });
            }catch(Exception e){
                a.runOnUiThread(()->{
                    if(!active())return;
                    progress.dismiss();
                    a.notifyUser(e instanceof MobileProject.Failure?e.getMessage():"暂时未成功，草稿已保留，请稍后重试。");
                });
            }
        });
    }
}
