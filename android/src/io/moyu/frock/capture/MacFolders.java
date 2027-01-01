package io.moyu.frock.capture;

import android.app.*;
import android.view.*;
import android.widget.*;
import org.json.*;
import static io.moyu.frock.capture.MainActivity.*;

/** Directory navigation never accepts a typed path. The server independently checks every component. */
final class MacFolders {
    interface Chosen {void select(Pairing mac,String project,String session,String path,boolean namedNotes);}
    final MainActivity a;
    final Chosen selection;
    final Pairing mac;
    final LinearLayout body;
    Dialog dialog;
    String session="",project="",path=".";
    int page;
    MacFolders(MainActivity activity,Chosen chosen){
        a=activity;selection=chosen;mac=a.inbox.mac;body=a.box(false);
    }
    static void open(MainActivity a,Chosen selection){
        if(a.inbox.mac==null){a.pair();return;}
        MacFolders picker=new MacFolders(a,selection);
        picker.dialog=a.sheet(selection==null?"浏览 Mac 笔记":"选择文件夹","取消",picker.body);
        picker.display(".",0);
    }
    boolean showing(){return !a.isDestroyed()&&!a.isFinishing()&&dialog.isShowing()&&mac==a.inbox.mac;}
    static String child(String dir,String name){return ".".equals(dir)?name:dir+"/"+name;}
    static String parent(String dir){int i=dir.lastIndexOf('/');return i<0?".":dir.substring(0,i);}
    void label(String text){
        TextView hint=a.block(body,a.text(text,14,a.muted,false),15);
        hint.setLineSpacing(a.dp(5),1);
    }
    void problem(Exception e){
        body.removeAllViews();
        label(e instanceof MobileProject.Failure?e.getMessage():"未能载入。请确认项目仍在接收，然后重试。");
        a.block(body,a.button("重新加载",a.blue,a.tint,true,()->display(path,page)),18);
        a.block(body,a.button("重新扫码配对",a.blue,a.surface,true,()->{dialog.dismiss();a.pair();}),10);
    }
    void display(String dir,int number){
        body.removeAllViews();label("正在读取 Mac 目录…");
        a.notes.execute(()->{
            try{
                JSONObject data=MobileProject.list(mac,session,dir,number);
                a.runOnUiThread(()->{
                    if(!showing())return;
                    try{
                        session=data.getString("session");project=data.getString("project");
                        path=dir;page=number;render(data);
                    }catch(Exception e){problem(e);}
                });
            }catch(Exception e){a.runOnUiThread(()->{if(showing())problem(e);});}
        });
    }
    void render(JSONObject data)throws Exception{
        body.removeAllViews();
        if(selection==null&&!data.optBoolean("browse")){
            problem(new MobileProject.Failure("当前只允许新建。请在 Mac 收件箱停止接收，选「浏览和新建笔记」，重新开启并扫码。"));
            return;
        }
        a.block(body,a.text(project+(".".equals(path)?"":" / "+path.replace("/"," / ")),18,a.ink,true),8);
        if(selection!=null)a.block(body,a.button("存入这个文件夹",WHITE,0xff2458cb,true,()->{
            dialog.dismiss();selection.select(mac,project,session,path,data.optBoolean("namedNotes"));
        }),14);
        else label("只读预览 · 已保存的 .md 和 .canvas，单份不超过 512 KB");
        LinearLayout nav=a.block(body,a.box(true),14);
        if(!".".equals(path))a.place(nav,a.button("‹ 上一级",a.blue,a.tint,true,()->display(parent(path),0)),0,WRAP,0,0,1);
        a.place(nav,a.button("刷新",a.blue,a.tint,true,()->display(path,page)),0,WRAP,0,6,1);
        JSONArray files=data.getJSONArray("entries");
        int visible=0;
        for(int i=0;i<files.length();i++){
            JSONObject entry=files.getJSONObject(i);
            String kind=entry.getString("kind"),name=entry.getString("name");
            boolean folder=kind.equals("folder");
            if(!folder&&selection!=null)continue;
            visible++;
            boolean big=!folder&&entry.optLong("size")>MobileProject.MAX_FILE;
            LinearLayout row=a.block(body,a.box(true),9);
            row.setBackground(a.card());row.setPadding(a.dp(12),a.dp(16),a.dp(12),a.dp(16));
            TextView badge=a.text(folder?"目录":kind.equals("md")?"MD":"逻辑图",11,folder?a.blue:a.green,true);
            badge.setGravity(Gravity.CENTER);badge.setBackground(a.fill(a.tint,8));
            a.place(row,badge,49,30,0,0,0);
            a.place(row,a.text(name,15,a.ink,true),0,WRAP,0,10,1);
            a.place(row,a.text(big?"过大":"›",big?12:20,a.muted,false),WRAP,WRAP,0,6,0);
            a.act(row,18,!big,()->{
                if(folder)display(child(path,name),0);
                else openNote(name,kind);
            });
        }
        if(visible==0)label(selection==null?"本页没有可预览的笔记。":"本页没有子目录，可直接存入当前文件夹。");
        if(page>0)a.block(body,a.button("上一页",a.blue,a.tint,true,()->display(path,page-1)),12);
        if(data.optBoolean("more"))a.block(body,a.button("下一页",a.blue,a.tint,true,()->display(path,page+1)),12);
        body.post(()->{if(body.getParent() instanceof ScrollView)((ScrollView)body.getParent()).scrollTo(0,0);});
    }
    void openNote(String name,String format){
        body.removeAllViews();label("正在载入 "+name);
        a.notes.execute(()->{
            try{
                String content=MobileProject.read(mac,session,path,name);
                a.runOnUiThread(()->{
                    if(!showing())return;
                    display(path,page);
                    NotePreview.show(a,name,format,content);
                });
            }catch(Exception e){a.runOnUiThread(()->{if(showing()){
                a.notifyUser(e instanceof MobileProject.Failure?e.getMessage():"无法读取笔记。");
                display(path,page);
            }});}
        });
    }
}
