package io.moyu.frock.capture;

import android.util.AtomicFile;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.*;

final class NoteDraft {
    String title,markdown="",outline="",receipt="",signature="",delivery="";
    String format=NoteComposer.HTML,folder="",caption="";
    final AtomicFile store;

    static File location(File photo){return new File(photo.getParentFile(),Inbox.id(photo)+".draft");}
    static boolean exists(File photo){File file=location(photo);return file.isFile()||new File(file+".bak").isFile();}
    static void remove(File photo){new AtomicFile(location(photo)).delete();}
    NoteDraft(File photo) throws Exception {
        store=new AtomicFile(location(photo));
        title="手写笔记 "+new SimpleDateFormat("yyyy-MM-dd HHmm",Locale.CHINA).format(new Date(photo.lastModified()));
        if(!exists(photo))return;
        JSONObject saved=new JSONObject(new String(store.readFully(),StandardCharsets.UTF_8));
        title=saved.getString("title");
        // Existing drafts keep their previously selected format and both bodies.
        format=saved.optString("format",saved.optBoolean("graph")?NoteComposer.BOARD:NoteComposer.MD);
        folder=saved.optString("folder","");caption=saved.optString("caption","");
        markdown=saved.getString("markdown");outline=saved.getString("outline");
        receipt=saved.optString("receipt","");signature=saved.optString("signature","");delivery=saved.optString("delivery","");
    }
    boolean html(){return NoteComposer.HTML.equals(format);}
    boolean graph(){return NoteComposer.BOARD.equals(format);}
    String text(){return html()?caption:graph()?outline:markdown;}
    void text(String value){if(html())caption=value;else if(graph())outline=value;else markdown=value;}
    void select(String next){
        // Only the two outline-based modes share initial text. Captions are independent.
        String previous=html()?"":text();
        format=next;
        if(!html()&&text().isEmpty())text(previous);
    }
    boolean write(){
        FileOutputStream out=null;
        try{
            byte[] bytes=new JSONObject().put("title",title).put("graph",graph()).put("markdown",markdown)
                .put("format",format).put("folder",folder).put("caption",caption)
                .put("outline",outline).put("receipt",receipt).put("signature",signature).put("delivery",delivery)
                .toString().getBytes(StandardCharsets.UTF_8);
            out=store.startWrite();
            out.write(bytes);
            store.finishWrite(out);
            return true;
        }catch(Exception e){
            if(out!=null)store.failWrite(out);
            return false;
        }
    }

    String prepare(String project,String path,String newFolder,String content)throws Exception{
        String input=project+'\0'+path+'\0'+title.trim()+'\0'+format+'\0'+content;
        if(newFolder!=null)input+='\0'+newFolder;
        String stamp=Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256")
            .digest(input.getBytes(StandardCharsets.UTF_8)));
        if(!stamp.equals(signature) || delivery.isEmpty()){
            signature=stamp;delivery=UUID.randomUUID().toString();
        }
        if(!write())throw new IOException();
        return delivery;
    }
}
