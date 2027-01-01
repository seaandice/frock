package io.moyu.frock.capture;

import java.io.*;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.*;
import org.json.JSONObject;

/** Uses only the paired certificate and a project-specific, short-lived token. */
final class MobileProject {
    static final int MAX_FILE=512*1024;
    static final class Failure extends IOException {
        Failure(String message){super(message);}
    }
    static JSONObject list(Pairing mac,String session,String path,int page)throws Exception {
        return request(mac,new JSONObject().put("op","list").put("session",session).put("path",path).put("page",page),null,null);
    }
    static String read(Pairing mac,String session,String path,String name)throws Exception{
        JSONObject data=request(mac,new JSONObject().put("op","read").put("session",session).put("path",path).put("name",name),null,null);
        if(!name.equals(data.getString("name")))throw new Failure("笔记已变化，请刷新目录。");
        return data.getString("content");
    }
    static String save(Pairing mac,String session,String path,String folder,String title,String format,String content,
                       String id,File file)throws Exception {
        JSONObject data=request(mac,new JSONObject().put("session",session).put("path",path)
            .put("folder",folder).put("title",title).put("format",format).put("content",content),id,file);
        if(!id.equals(data.getString("id")))throw new Failure("回执不匹配，照片还在，可重新确认。");
        return data.getString("name");
    }

    private static JSONObject request(Pairing mac,JSONObject payload,String id,File file)throws Exception {
        boolean upload=file!=null;
        byte[] params=payload.toString().getBytes(StandardCharsets.UTF_8);
        if(upload&&(file.length()<=0||file.length()>Photos.MAX_UPLOAD))throw new Failure("照片丢失或过大。");
        if(params.length>(upload?384*1024:16384))throw new Failure("内容过长，请精简后重试。");
        HttpsURLConnection req=null;
        try{
            req=PhotoSender.open(mac,upload?"/v1/note":"/v1/project");
            req.setRequestProperty("Content-Type",upload?"application/octet-stream":"application/json");
            if(upload){
                req.setRequestProperty("X-Note-Size",Integer.toString(params.length));
                req.setRequestProperty("X-Note-Id",id);
            }
            req.setDoOutput(true);
            req.setFixedLengthStreamingMode(params.length+(upload?(int)file.length():0));
            byte[] buffer=new byte[32768];
            try(OutputStream out=req.getOutputStream()){
                out.write(params);
                if(upload)try(InputStream src=new FileInputStream(file)){
                    int size;
                    while((size=src.read(buffer))!=-1)out.write(buffer,0,size);
                }
            }
            switch(req.getResponseCode()){
                case 200:case 201:break;
                case 401:case 403:throw new Failure("Mac 未授权项目访问或配对已过期。请在「手机收件箱」选择文件夹权限、开启接收并重新扫码。");
                case 404:throw new Failure("请更新 Mac 版 frock 后重新开启项目接收。");
                case 409:throw new Failure("项目或笔记已更改，请重新选择文件夹。");
                case 413:throw new Failure("内容过大，请精简后重试。");
                case 422:throw new Failure("笔记格式不支持，或目录已变动。请核对后重新选择。");
                case 507:throw new Failure("不能访问该目录，请检查 Mac 文件权限和剩余空间。");
                default:throw new Failure("电脑未确认操作，请稍后重试。");
            }
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            try(InputStream body=req.getInputStream()){
                int size;
                while((size=body.read(buffer))!=-1){
                    if(bytes.size()+size>4*1024*1024)throw new Failure("笔记超过预览限制。");
                    bytes.write(buffer,0,size);
                }
            }
            JSONObject result=new JSONObject(bytes.toString("UTF-8"));
            if(!result.optBoolean("ok"))throw new Failure("Mac 未确认。请稍后重试。");
            return result;
        }catch(SSLException e){throw new Failure("电脑身份无法核对，请重新扫码。");}
        catch(Failure e){throw e;}
        catch(Exception e){throw new Failure("未收到回执，请确认同一 Wi-Fi、Mac 正在接收并已扫码。");}
        finally{if(req!=null)req.disconnect();}
    }
}
