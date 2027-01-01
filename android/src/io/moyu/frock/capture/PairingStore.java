package io.moyu.frock.capture;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class PairingStore {
    private static final String ALIAS="frock-capture-v1";
    private final AtomicFile file;

    PairingStore(Context context){
        file=new AtomicFile(new File(context.getNoBackupFilesDir(),"mac.bin"));
    }
    private SecretKey secret(boolean create) throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if(store.containsAlias(ALIAS))return (SecretKey)store.getKey(ALIAS,null);
        if(!create)throw new IllegalStateException();
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return gen.generateKey();
    }
    void save(String link) throws Exception {
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,secret(true));
        byte[] iv=cipher.getIV();
        if(iv.length!=12)throw new IllegalStateException();
        byte[] data=cipher.doFinal(link.getBytes(StandardCharsets.UTF_8));
        FileOutputStream stream=file.startWrite();
        try {
            stream.write(iv); stream.write(data);
            file.finishWrite(stream);
        } catch(Exception e) { file.failWrite(stream); throw e; }
    }
    Pairing load() throws Exception {
        if(!file.getBaseFile().exists())return null;
        byte[] data=file.readFully();
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,secret(false),new GCMParameterSpec(128, Arrays.copyOf(data,12)));
        return Pairing.parse(new String(cipher.doFinal(data,12,data.length-12), StandardCharsets.UTF_8));
    }
    void clear() throws Exception {
        file.delete();
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        store.deleteEntry(ALIAS);
    }
}
