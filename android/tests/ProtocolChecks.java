package io.moyu.frock.capture;

import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Base64;
import javax.imageio.ImageIO;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;

/** JVM-only test. Uses an existing public CA certificate as an opaque fixture.
 * No camera, connection, real pairing token or uploaded image is used. */
public class ProtocolChecks {
    static void check(boolean ok) { if(!ok)throw new AssertionError(); }
    static void invalid(String link) {
        try { Pairing.parse(link);throw new AssertionError("accepted invalid pair"); }
        catch(IllegalArgumentException e) { check(!e.getMessage().contains("token=")); }
    }
    public static void main(String[] args)throws Exception {
        TrustManagerFactory trust=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        trust.init((java.security.KeyStore)null);
        X509Certificate certificate=null;
        for(X509Certificate current:((X509TrustManager)trust.getTrustManagers()[0]).getAcceptedIssuers()){
            try{current.checkValidity();certificate=current;break;}catch(CertificateException ignored){}
        }
        check(certificate!=null);
        StringBuilder hex=new StringBuilder();
        for(byte value:MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded()))
            hex.append(String.format("%02x",value&255));
        String token=Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[32]);
        String link="frock://receive?host=192.168.4.2&port=48672&pin="+hex+"&token="+token;
        Pairing pair=Pairing.parse(link);
        check(pair.port==48672&&pair.host.equals("192.168.4.2"));
        pair.checkServerTrusted(new X509Certificate[]{certificate},"RSA");
        String changed=(hex.charAt(0)=='a'?'b':'a')+hex.substring(1);
        try{
            Pairing.parse(link.replace(hex,changed)).checkLeaf(certificate);
            throw new AssertionError("certificate mismatch accepted");
        }catch(CertificateException expected){}
        for(String bad:new String[]{"127.0.0.1","169.254.3.2","172.32.3.2","192.168.00.1","8.8.8.8",
                "10.0.0.256","10.0.0.1:80","10.1.2","192.168.12.4/","10.0.0.1@localhost","example.org","::1"})
            invalid(link.replace(pair.host,bad));
        for(String ok:new String[]{"10.0.0.1","172.16.1.1","172.31.1.7","192.168.100.3"})
            check(Pairing.parse(link.replace(pair.host,ok)).host.equals(ok));
        invalid(link+"&host=10.0.0.1");invalid(link+"#fragment");invalid(link.replace("48672","65536"));
        invalid(link.replace("48672","0"));invalid(link.replace("frock","https"));invalid(link.replace(token,""));
        invalid(link.replace(token,"a\nb"));invalid(link.replace(hex,"0123456789"));
        Process qr=new ProcessBuilder(args[0],"pairQR").start();
        try(OutputStream input=qr.getOutputStream()){input.write(link.getBytes(StandardCharsets.US_ASCII));}
        String output=new String(qr.getInputStream().readAllBytes(),StandardCharsets.UTF_8);
        check(qr.waitFor()==0);
        String encoded=output.split("base64,",2)[1].split("\"",2)[0].replace("\\/","/");
        BufferedImage image=ImageIO.read(new ByteArrayInputStream(Base64.getDecoder().decode(encoded)));
        int w=image.getWidth(),h=image.getHeight();
        int[] pixels=image.getRGB(0,0,w,h,null,0,w);
        check(QrScan.parse(pixels,w,h).equals(link));
        System.out.println("PASS private address, credentials, exact certificate, Mac InkTool -> Android QR decoder");
    }
}
