package io.moyu.frock.capture;

import org.json.JSONObject;
import java.io.*;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.cert.X509Certificate;
import javax.net.ssl.*;

final class PhotoSender {
    private static String error(int code) {
        switch(code) {
            case 401:case 403:return "配对已失效，请重新扫码。";
            case 409:return "此照片编号冲突，请从相册重新导入。";
            case 413:return "图片过大，请裁切后重新导入。";
            case 422:return "图片无法识别，请重新拍摄。";
            case 507:return "电脑收件箱已满，请先在电脑上整理。";
            case 429:return "请求过于频繁，请稍后重试。";
            default:return "电脑没有接收照片（"+code+"），请检查接收状态。";
        }
    }

    static HttpsURLConnection open(Pairing mac,String path)throws Exception {
        URL url=new URL("https",mac.host,mac.port,path);
        HttpsURLConnection request=(HttpsURLConnection)url.openConnection(Proxy.NO_PROXY);
        SSLContext context=SSLContext.getInstance("TLS");
        context.init(null,new TrustManager[]{mac},null);
        request.setSSLSocketFactory(context.getSocketFactory());
        // A pinned self-signed certificate is bound to the exact LAN IP in the QR.
        request.setHostnameVerifier((host,session)->{
            if(!mac.host.equals(host))return false;
            try {
                mac.checkLeaf((X509Certificate)session.getPeerCertificates()[0]);
                return true;
            } catch(Exception e) { return false; }
        });
        request.setInstanceFollowRedirects(false);
        request.setUseCaches(false);
        request.setConnectTimeout(8000);
        request.setReadTimeout(20000);
        request.setRequestMethod("POST");
        request.setRequestProperty("Connection","close");
        request.setRequestProperty("Authorization","Bearer "+mac.token);
        return request;
    }

    /** Returns null only after the server positively acknowledges the stable photo ID. */
    static String send(Pairing mac, File file, String id) {
        HttpsURLConnection request=null;
        try {
            long size=file.length();
            if(size<=0)return "找不到原图，请重新拍摄。";
            if(size>Photos.MAX_UPLOAD)return error(413);
            request=open(mac,"/v1/photos");
            request.setRequestProperty("X-Photo-Id",id);
            request.setRequestProperty("Content-Type","image/jpeg");
            request.setDoOutput(true);
            request.setFixedLengthStreamingMode((int)size);
            try(InputStream in=new FileInputStream(file); OutputStream out=request.getOutputStream()){
                byte[] buffer=new byte[32768];
                int n;
                while((n=in.read(buffer))!=-1) out.write(buffer,0,n);
            }
            int code=request.getResponseCode();
            if(code!=200 && code!=201) return error(code);
            ByteArrayOutputStream body=new ByteArrayOutputStream();
            try(InputStream in=request.getInputStream()){
                byte[] buffer=new byte[1024];
                int n;
                while((n=in.read(buffer))!=-1) {
                    if(body.size()+n>16384)throw new IOException();
                    body.write(buffer,0,n);
                }
            }
            JSONObject value=new JSONObject(new String(body.toByteArray(), StandardCharsets.UTF_8));
            if(Boolean.TRUE.equals(value.opt("ok")) && id.equals(value.optString("id")))return null;
            return "电脑未确认收件，照片已保留，可稍后重试。";
        } catch(SSLException e) {
            return "电脑证书不匹配或已过期，请重新扫码配对。";
        } catch(Exception e) {
            return "未收到回执，请确认同一 Wi-Fi 和电脑接收开关后重试。";
        } finally {
            if(request!=null)request.disconnect();
        }
    }
}
