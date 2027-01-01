package io.moyu.frock.capture;

import android.os.CancellationSignal;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLException;
import org.json.JSONArray;
import org.json.JSONObject;

/** All requests use one exact OpenAI-compatible HTTPS base and the platform TLS verifier. */
final class MobileAIClient {
    static final String DEFAULT_BASE="";
    static final String DEFAULT_MODEL="";
    static final class Problem extends IOException {
        Problem(String message){super(message);}
    }
    static String base(String address)throws Problem {
        try {
            if(address==null || address.length()>1800)throw new IllegalArgumentException();
            URI u=URI.create(address.trim());
            String host=u.getHost();
            int port=u.getPort();
            if(!"https".equalsIgnoreCase(u.getScheme()) || host==null || host.contains("%")
                    || u.getRawQuery()!=null || u.getRawFragment()!=null || u.getRawUserInfo()!=null
                    || port==0 || port>65535 || !u.getRawAuthority().equalsIgnoreCase(host+(port<0?"":":"+port)))
                throw new IllegalArgumentException();
            String path=u.getRawPath();
            if(path.contains("//"))throw new IllegalArgumentException();
            while(path.endsWith("/"))path=path.substring(0,path.length()-1);
            for(String suffix:new String[]{"/chat/completions","/models"}){
                if(path.endsWith(suffix)){path=path.substring(0,path.length()-suffix.length());break;}
            }
            if(path.isEmpty())path="/v1";
            if(!path.matches("/[A-Za-z0-9._~/-]+"))throw new IllegalArgumentException();
            for(String part:path.split("/"))if(part.equals(".") || part.equals(".."))throw new IllegalArgumentException();
            return "https://"+host.toLowerCase(Locale.ROOT)+(port<0 || port==443?"":":"+port)+path;
        } catch(IllegalArgumentException e) {
            throw new Problem("请填写 HTTPS 服务地址，不要包含账号、密钥、查询参数或片段。");
        }
    }
    static String summary(String base,String model){
        String display=base.substring("https://".length());
        if(URI.create(base).getRawPath().equals("/v1"))display=display.substring(0,display.length()-3);
        return display+" · "+model;
    }
    static boolean validModel(String id) {
        if(id==null || id.isEmpty() || id.length()>256 || id.startsWith("sk-"))return false;
        for(int i=0;i<id.length();i++){
            char c=id.charAt(i);
            if(Character.isWhitespace(c) || Character.isSpaceChar(c) || Character.isISOControl(c) ||
                    Character.getType(c)==Character.FORMAT)return false;
        }
        return true;
    }
    static void validKey(String key)throws Problem {
        if(key==null || key.isEmpty())throw new Problem("请填写此服务的 API 密钥。");
        if(key.length()>8192)throw new Problem("密钥过长，请检查输入。");
        for(int i=0;i<key.length();i++)if(key.charAt(i)<33 || key.charAt(i)>126)
            throw new Problem("请检查密钥中的空格、换行或特殊字符。");
    }
    static void check(CancellationSignal signal)throws Problem {
        if((signal!=null && signal.isCanceled()) || Thread.currentThread().isInterrupted())
            throw new Problem("已取消本次请求。");
    }
    private static Problem responseError(int code,boolean list){
        if(code>=300 && code<400)return new Problem("已阻止服务跳转，请填写最终的 HTTPS 地址。");
        switch(code){
            case 401:case 403:return new Problem("请检查 API 密钥和模型访问权限。");
            case 404:case 405:return new Problem(list?"服务暂不支持获取列表，可直接手填模型 ID。":"请检查接口地址及模型 ID。");
            case 413:return new Problem("图片过大，请裁剪后重试。");
            case 400:case 422:return new Problem("请求未被接受，请检查模型 ID 和模型的图片识别能力。");
            case 429:return new Problem("调用次数或额度受限，请稍后再试。");
            default:return new Problem("服务暂时不可用，请稍后再试。");
        }
    }

    // A null body means GET /models. Never expose error bodies, HTTP headers or underlying exceptions.
    static String exchange(String base,String key,byte[] body,boolean photo,CancellationSignal signal)throws Problem {
        check(signal);
        if(!base(base).equals(base))throw new Problem("服务地址已变更，请重新确认。");
        validKey(key);
        boolean list=body==null;
        HttpsURLConnection connection=null;
        try {
            URL target=new URL(base+(list?"/models":"/chat/completions"));
            connection=(HttpsURLConnection)target.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(photo?120000:30000);
            connection.setRequestMethod(list?"GET":"POST");
            connection.setRequestProperty("Accept","application/json");
            connection.setRequestProperty("Authorization","Bearer "+key);
            final HttpsURLConnection active=connection;
            if(signal!=null)signal.setOnCancelListener(()->new Thread(active::disconnect,"frock-ai-cancel").start());
            check(signal);
            if(!list){
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(body.length);
                connection.setRequestProperty("Content-Type","application/json; charset=utf-8");
                try(OutputStream out=connection.getOutputStream()){
                    for(int offset=0;offset<body.length;offset+=16384){
                        check(signal);
                        out.write(body,offset,Math.min(16384,body.length-offset));
                    }
                }
            }
            check(signal);
            int code=connection.getResponseCode();
            if(code<200 || code>=300)throw responseError(code,list);
            try(InputStream in=connection.getInputStream(); ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
                byte[] chunk=new byte[8192];
                int n;
                while((n=in.read(chunk))!=-1){
                    check(signal);
                    if(bytes.size()+n>2*1024*1024)throw new Problem("服务回复过长，请减少内容后重试。");
                    bytes.write(chunk,0,n);
                }
                check(signal);
                String text=bytes.toString("UTF-8");
                if(text.contains(key))throw new Problem("回复包含受保护的内容，已拦截。");
                return text;
            }
        } catch(Problem e){throw e;}
          catch(Exception e){
            check(signal);
            if(e instanceof SocketTimeoutException)throw new Problem("连接超时，请稍后再试。");
            if(e instanceof SSLException)throw new Problem("无法验证服务证书，请检查地址和手机时间。");
            throw new Problem("连接失败，请检查网络和服务地址。");
        } finally {
            if(signal!=null)signal.setOnCancelListener(null);
            if(connection!=null)connection.disconnect();
        }
    }

    private static JSONObject response(String raw)throws Problem {
        try {
            JSONObject result=new JSONObject(raw);
            if(!result.isNull("error"))throw new Problem("服务返回错误，请检查模型和密钥权限。");
            return result;
        }catch(org.json.JSONException e){throw new Problem("无法识别服务回复，请检查接口是否兼容 OpenAI。");}
    }
    static String[] models(String endpoint,String key,CancellationSignal cancel)throws Exception {
        JSONObject result=response(exchange(endpoint,key,null,false,cancel));
        JSONArray rows=result.optJSONArray("data");
        SortedSet<String> ids=new TreeSet<>();
        for(int i=0;rows!=null && i<rows.length() && ids.size()<3000;i++){
            JSONObject row=rows.optJSONObject(i);
            Object id=row==null?null:row.opt("id");
            if(id instanceof String && validModel((String)id) && !((String)id).contains(key))ids.add((String)id);
        }
        if(ids.isEmpty())throw new Problem("未获取到可用模型，请检查权限或手动填写模型 ID。");
        return ids.toArray(new String[0]);
    }

    static String chat(String endpoint,String key,String model,String prompt,String jpeg,CancellationSignal cancel)throws Exception {
        if(!validModel(model))throw new Problem("请填写有效的模型 ID。");
        Object content="请只回复 OK。";
        if(jpeg!=null){
            content=new JSONArray()
                .put(new JSONObject().put("type","text").put("text",prompt))
                .put(new JSONObject().put("type","image_url")
                    .put("image_url",new JSONObject().put("url","data:image/jpeg;base64,"+jpeg)));
        }
        JSONObject msg=new JSONObject().put("role","user").put("content",content);
        JSONObject request=new JSONObject().put("model",model).put("stream",false)
                .put("messages",new JSONArray().put(msg));
        byte[] body=request.toString().getBytes(StandardCharsets.UTF_8);
        JSONObject result=response(exchange(endpoint,key,body,jpeg!=null,cancel));
        JSONArray choices=result.optJSONArray("choices");
        JSONObject first=choices==null?null:choices.optJSONObject(0);
        if(first!=null && "length".equals(first.optString("finish_reason")))
            throw new Problem("回复被截断，请减少内容或换用支持更长输出的模型。");
        JSONObject message=first==null?null:first.optJSONObject("message");
        Object value=message==null?null:message.opt("content");
        StringBuilder text=new StringBuilder();
        if(value instanceof String)text.append(value);
        if(value instanceof JSONArray){
            JSONArray parts=(JSONArray)value;
            for(int i=0;i<parts.length();i++){
                JSONObject part=parts.optJSONObject(i);
                if(part!=null && part.opt("text") instanceof String)text.append(part.optString("text"));
            }
        }
        String answer=text.toString().trim();
        if(answer.isEmpty())throw new Problem("模型没有返回正文，请检查模型能力和接口配置。");
        if(answer.contains(key))throw new Problem("回复包含受保护的内容，已拦截。");
        check(cancel);
        return answer;
    }
}
