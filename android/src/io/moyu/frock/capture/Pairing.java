package io.moyu.frock.capture;

import java.net.URI;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.net.ssl.X509TrustManager;

/** The Mac provides one exact TLS identity, private IP, port and short-lived or inbox-only token. */
final class Pairing implements X509TrustManager {
    final String host, token;
    final int port;
    private final byte[] digest;

    private Pairing(String host, int port, String token, String hex) {
        this.host = host;
        this.port = port;
        this.token = token;
        this.digest = new byte[32];
        for(int i=0;i<32;i++) digest[i] = (byte)Integer.parseInt(hex.substring(i*2, i*2+2),16);
    }

    static Pairing parse(String input) {
        if (input == null || input.length()>600) throw invalid();
        try {
            URI uri = URI.create(input.trim());
            if (!"frock".equals(uri.getScheme()) || !"receive".equals(uri.getRawAuthority())
                || !"".equals(uri.getRawPath()) || uri.getRawQuery()==null || uri.getRawFragment()!=null)
                throw invalid();
            Map<String,String> fields=new LinkedHashMap<>();
            for(String field:uri.getRawQuery().split("&",-1)) {
                String[] pair=field.split("=",-1);
                if(pair.length!=2 || fields.put(pair[0],pair[1])!=null) throw invalid();
            }
            String host=fields.get("host"), text=fields.get("port");
            String pin=fields.get("pin"), token=fields.get("token");
            if (fields.size()!=4 || host==null || text==null || pin==null || token==null ||
                !text.matches("[1-9][0-9]{0,4}") || !pin.matches("[a-f0-9]{64}") ||
                !token.matches("[A-Za-z0-9_-]{43}")) throw invalid();
            int port=Integer.parseInt(text);
            String[] ip=host.split("\\.",-1);
            if(ip.length!=4 || port>65535) throw invalid();
            for(String n:ip)
                if(!n.matches("0|[1-9][0-9]{0,2}") || Integer.parseInt(n)>255) throw invalid();
            int a=Integer.parseInt(ip[0]), b=Integer.parseInt(ip[1]);
            if (!(a==10 || (a==172 && b>=16 && b<=31) || (a==192 && b==168))) throw invalid();
            return new Pairing(host,port,token,pin);
        } catch (RuntimeException ex) {
            // Never include the original URI (which contains the token) in an exception.
            throw invalid();
        }
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("配对链接无效，请使用同一局域网内 frock 显示的二维码。");
    }

    void checkLeaf(X509Certificate leaf) throws CertificateException {
        leaf.checkValidity();
        try {
            byte[] actual=MessageDigest.getInstance("SHA-256").digest(leaf.getEncoded());
            if(!MessageDigest.isEqual(actual,digest)) throw new CertificateException("Unpaired certificate");
        } catch(java.security.NoSuchAlgorithmException e) { throw new CertificateException(e); }
    }

    @Override public void checkServerTrusted(X509Certificate[] chain,String authType) throws CertificateException {
        if(chain==null||chain.length==0||chain[0]==null) throw new CertificateException("No certificate");
        checkLeaf(chain[0]);
    }
    @Override public void checkClientTrusted(X509Certificate[] chain,String authType) throws CertificateException {
        throw new CertificateException("Client authentication unavailable");
    }
    @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
}
