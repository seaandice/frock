package io.moyu.frock.capture;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.cert.Certificate;
import java.util.Arrays;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

/** JVM-only capture of the request body. No real network or user photo. */
public final class MobileProjectChecks {
    static final String ID="103c1a7c-e6d5-4af9-b42d-b5b56ec07b96";
    static final byte[] JPEG={(byte)0xff,(byte)0xd8,(byte)0xff,0,1,(byte)0xff,(byte)0xd9};
    static Upload last;
    static void check(boolean ok){if(!ok)throw new AssertionError();}

    static final class Upload extends HttpsURLConnection {
        final ByteArrayOutputStream sent=new ByteArrayOutputStream();
        Upload(URL url){super(url);last=this;}
        public void connect(){}
        public void disconnect(){}
        public boolean usingProxy(){return false;}
        public Certificate[] getServerCertificates(){throw new AssertionError();}
        public Certificate[] getLocalCertificates(){throw new AssertionError();}
        public String getCipherSuite(){throw new AssertionError();}
        public OutputStream getOutputStream(){return sent;}
        public int getResponseCode(){
            check(getURL().getPath().equals("/v1/note")&&getRequestMethod().equals("POST"));
            check(getRequestProperty("X-Note-Id").equals(ID)&&fixedContentLength==sent.size());
            return 201;
        }
        public InputStream getInputStream(){
            String receipt="{\"ok\":true,\"id\":\""+ID+"\",\"name\":\"课堂 (2)/笔记.frock.html\"}";
            return new ByteArrayInputStream(receipt.getBytes(StandardCharsets.UTF_8));
        }
        JSONObject note()throws Exception{
            int end=Integer.parseInt(getRequestProperty("X-Note-Size"));
            byte[] body=sent.toByteArray();
            check(Arrays.equals(JPEG,Arrays.copyOfRange(body,end,body.length)));
            return new JSONObject(new String(body,0,end,StandardCharsets.UTF_8));
        }
    }

    public static void main(String[] args)throws Exception{
        URL.setURLStreamHandlerFactory(protocol->"https".equals(protocol)?new URLStreamHandler(){
            protected URLConnection openConnection(URL url){throw new AssertionError();}
            protected URLConnection openConnection(URL url,Proxy proxy){return new Upload(url);}
        }:null);
        Pairing mac=Pairing.parse("frock://receive?host=192.168.0.1&port=48672&pin="+
                "0".repeat(64)+"&token="+"Y".repeat(43));
        String caption="↗ 插入 ∧\n<script>仅作文字</script>";
        File sample=File.createTempFile("note-check-", ".jpg");
        try{
            Files.write(sample.toPath(),JPEG);
            String receipt=MobileProject.save(mac,"test","阅读","课堂","笔记","html",caption,ID,sample);
            check(receipt.equals("课堂 (2)/笔记.frock.html"));
            JSONObject note=last.note();
            check(note.getString("folder").equals("课堂")&&note.getString("path").equals("阅读"));
            check(note.getString("format").equals("html")&&note.getString("content").equals(caption));
            MobileProject.save(mac,"test","阅读",null,"笔记","md","# 标题",ID,sample);
            check(!last.note().has("folder")&&last.note().getString("format").equals("md"));
        }finally{Files.deleteIfExists(sample.toPath());}
        System.out.println("PASS Android folder metadata, original JPEG upload, caption, receipt, legacy request");
    }
}
