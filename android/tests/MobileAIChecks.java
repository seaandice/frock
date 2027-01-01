package io.moyu.frock.capture;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.cert.Certificate;
import java.util.Arrays;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

/** JVM checks. The runtime classpath must put org.json before android.jar.
 * URL transport is replaced in this process. No device, key store, account or network is used. */
public final class MobileAIChecks {
    static final String BASE="https://fixture.invalid/v1", TOKEN="unit-secret", MODEL="vision/demo";
    static int calls,checks,status=200;
    static String answer;
    static Stub last;
    static void check(boolean ok){
        checks++;
        if(!ok)throw new AssertionError("Check failed at "+checks);
    }
    interface Test {void run() throws Exception;}
    static void rejected(Test test)throws Exception {
        try {test.run();throw new AssertionError("unexpected success");}
        catch(MobileAIClient.Problem error){
            String msg=error.getMessage();
            check(msg!=null && msg.matches(".*[\\u4e00-\\u9fff].*") && !msg.contains(TOKEN) && !msg.contains("PRIVATE"));
        }
    }
    static final class Stub extends HttpsURLConnection {
        boolean closed;
        final ByteArrayOutputStream sent=new ByteArrayOutputStream();
        Stub(URL url){
            super(url);calls++;last=this;
            check(url.getHost().equals("fixture.invalid") && url.getQuery()==null && !url.toString().contains(TOKEN));
        }
        public void connect(){}
        public void disconnect(){closed=true;}
        public boolean usingProxy(){return false;}
        public Certificate[] getServerCertificates(){throw new AssertionError();}
        public Certificate[] getLocalCertificates(){throw new AssertionError();}
        public String getCipherSuite(){throw new AssertionError();}
        public OutputStream getOutputStream(){return sent;}
        public int getResponseCode() throws IOException {
            check(!getInstanceFollowRedirects() && !getUseCaches() && getConnectTimeout()>0 && getReadTimeout()>0);
            check(("Bearer "+TOKEN).equals(getRequestProperty("Authorization")));
            check(!sent.toString("UTF-8").contains(TOKEN));
            if(status<0)throw new SocketTimeoutException("PRIVATE "+TOKEN);
            return status;
        }
        public InputStream getErrorStream(){throw new AssertionError("error body read");}
        public InputStream getInputStream(){
            check(status==200);
            return new ByteArrayInputStream(answer.getBytes(StandardCharsets.UTF_8));
        }
        JSONObject payload()throws Exception {return new JSONObject(sent.toString("UTF-8"));}
    }
    static String chat(String jpeg)throws Exception {
        return MobileAIClient.chat(BASE,TOKEN,MODEL,"PRIVATE",jpeg,null);
    }
    static String[] list()throws Exception {return MobileAIClient.models(BASE,TOKEN,null);}
    public static void main(String[] args)throws Exception {
        URL.setURLStreamHandlerFactory(protocol->"https".equals(protocol)?new URLStreamHandler(){
            protected URLConnection openConnection(URL url){return new Stub(url);}
        }:null);
        for(String raw:new String[]{"https://fixture.invalid","https://FIXTURE.invalid:443/v1/",
                " https://fixture.invalid/v1/chat/completions/ ",BASE+"/models"})check(BASE.equals(MobileAIClient.base(raw)));
        for(String raw:new String[]{"http://fixture.invalid","http://localhost","file:///etc/hosts",
                BASE+"?private=PRIVATE",BASE+"#fragment","https://user@fixture.invalid",
                "https://fixture.invalid:65536/v1","https://fixture.invalid:0/v1",BASE+"/../other",
                BASE+"/%2e%2e/test",BASE+"/bad\\host",BASE+"//models",BASE+"/a b",""})
            rejected(()->MobileAIClient.base(raw));
        check(MobileAIClient.summary(BASE,MODEL).equals("fixture.invalid · vision/demo"));
        check(!MobileAIClient.summary(BASE,MODEL).equals(MobileAIClient.summary(BASE+"/team",MODEL)));
        for(String id:new String[]{"","sk-PRIVATE","model name","bad\n","x\u202emodel"})check(!MobileAIClient.validModel(id));
        MobileAI.Profile saved=new MobileAI.Profile(BASE,MODEL,new byte[12],new byte[40]);
        rejected(()->MobileAI.key(null,saved,BASE+"/other",""));
        rejected(()->MobileAI.key(null,saved,"https://another.invalid/v1",""));
        rejected(()->MobileAIClient.validKey(TOKEN+"\r\nInjected: bad"));
        rejected(()->MobileAIClient.exchange("http://fixture.invalid",TOKEN,null,false,null));
        rejected(()->MobileAIClient.exchange(BASE,"",null,false,null));
        rejected(()->MobileAI.generate(null,null,"PRIVATE",null,"other.invalid · stale"));
        Thread.currentThread().interrupt();
        try {rejected(MobileAIChecks::list);}finally{Thread.interrupted();}
        check(calls==0);

        answer="{\"data\":[{\"id\":\"vision/demo\"},{\"id\":\"a\"},{\"id\":\"a\"},null,{\"id\":2},{\"id\":\"sk-PRIVATE\"}]}";
        check(Arrays.equals(list(),new String[]{"a",MODEL}));
        check(last.closed && last.getURL().toString().equals(BASE+"/models") && last.getRequestMethod().equals("GET") && last.sent.size()==0);
        answer="{\"choices\":[{\"message\":{\"content\":\"  正文  \"}}]}";
        check(chat(null).equals("正文"));
        check(!last.payload().toString().contains("PRIVATE") && !last.payload().toString().contains("image_url"));
        check(chat("ZmFrZQ==").equals("正文"));
        check(last.closed && last.getURL().toString().equals(BASE+"/chat/completions") && last.getRequestMethod().equals("POST"));
        JSONObject body=last.payload();
        check(body.getString("model").equals(MODEL) && !body.getBoolean("stream"));
        JSONArray parts=body.getJSONArray("messages").getJSONObject(0).getJSONArray("content");
        check(parts.length()==2 && parts.getJSONObject(0).getString("text").equals("PRIVATE"));
        check(parts.getJSONObject(1).getJSONObject("image_url").getString("url").equals("data:image/jpeg;base64,ZmFrZQ=="));
        answer="{\"choices\":[{\"message\":{\"content\":[{\"text\":\"分\"},{\"text\":\"段\"}]}}]}";
        check(chat("ZmFrZQ==").equals("分段"));
        for(int code:new int[]{-1,301,302,307,308,400,401,403,404,413,429,500}){
            status=code;answer="PRIVATE "+TOKEN;rejected(MobileAIChecks::list);check(last.closed);
        }
        status=200;
        for(String reply:new String[]{"PRIVATE","{\"error\":{\"message\":\"PRIVATE\"}}","{}",
                "{\"choices\":[{\"message\":{\"content\":null}}]}",
                "{\"choices\":[{\"message\":{\"content\":\"  \"}}]}",
                "{\"choices\":[{\"finish_reason\":\"length\",\"message\":{\"content\":\"PRIVATE\"}}]}",
                "{\"choices\":[{\"message\":{\"content\":\"unit-secret\"}}]}",
                "{\"choices\":[{\"message\":{\"content\":\"\\u0075nit-secret\"}}]}"}) {
            answer=reply;rejected(()->chat(null));
        }
        answer="{\"data\":[{\"id\":\"\\u0075nit-secret\"}]}";rejected(MobileAIChecks::list);
        answer=new String(new char[2*1024*1024+1]);rejected(MobileAIChecks::list);
        System.out.println("Mobile AI: "+checks+" offline assertions passed");
    }
}
