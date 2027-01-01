package io.moyu.frock.capture;

import android.app.Activity;
import android.content.Context;
import android.graphics.Bitmap;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;
import io.moyu.frock.capture.MobileAIClient.Problem;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.GeneralSecurityException;
import java.util.Arrays;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

/** Phone-only credentials. The Mac pairing token and the AI settings never share storage. */
final class MobileAI {
    private static final String ALIAS="frock-mobile-ai-v1";
    private static AtomicFile store(Context context){
        return new AtomicFile(new File(context.getNoBackupFilesDir(),"phone-ai-v1.bin"));
    }

    static void settings(Activity activity,Runnable onSaved){
        new MobileAIEditor(activity,onSaved).show();
    }
    static String summary(Context context){
        Profile p=load(context);
        return p==null?null:p.summary();
    }

    static final class Profile {
        final String base,model;
        final byte[] iv,ciphertext;
        Profile(String base,String model,byte[] iv,byte[] ciphertext){
            this.base=base;this.model=model;this.iv=iv;this.ciphertext=ciphertext;
        }
        String summary(){return MobileAIClient.summary(base,model);}
        boolean same(Profile other){
            return other!=null && base.equals(other.base) && model.equals(other.model)
                && Arrays.equals(iv,other.iv) && Arrays.equals(ciphertext,other.ciphertext);
        }
    }
    // Only non-secret metadata is read for the UI. Decryption is done on worker threads.
    static synchronized Profile load(Context context){
        try(DataInputStream in=new DataInputStream(store(context).openRead())){
            String base=in.readUTF(), model=in.readUTF();
            if(!base.equals(MobileAIClient.base(base)) || !MobileAIClient.validModel(model))return null;
            byte[] iv=new byte[12];
            in.readFully(iv);
            int size=in.readInt();
            if(size<=16 || size>8192+16)return null;
            byte[] ciphertext=new byte[size];
            in.readFully(ciphertext);
            return in.read()==-1?new Profile(base,model,iv,ciphertext):null;
        }catch(Exception ignored){return null;}
    }
    private static SecretKey secret(boolean create)throws Exception {
        KeyStore vault=KeyStore.getInstance("AndroidKeyStore");
        vault.load(null);
        if(vault.containsAlias(ALIAS))return (SecretKey)vault.getKey(ALIAS,null);
        if(!create)throw new GeneralSecurityException();
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build());
        return gen.generateKey();
    }
    private static byte[] binding(String base,String model){
        return (ALIAS+"\n"+base+"\n"+model).getBytes(StandardCharsets.UTF_8);
    }

    static synchronized String key(Context context,Profile profile,String base,String typed)throws Problem {
        if(!typed.isEmpty()){
            MobileAIClient.validKey(typed);
            return typed;
        }
        if(profile==null || !profile.base.equals(base))throw new Problem("请填写此服务的 API 密钥。");
        if(!profile.same(load(context)))throw new Problem("设置已更新，请重新打开并确认。");
        try {
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,secret(false),new GCMParameterSpec(128,profile.iv));
            cipher.updateAAD(binding(profile.base,profile.model));
            String saved=new String(cipher.doFinal(profile.ciphertext),StandardCharsets.UTF_8);
            MobileAIClient.validKey(saved);
            return saved;
        }catch(Exception e){throw new Problem("无法读取手机密钥，请重新填写并保存。");}
    }

    static synchronized void save(Context context,String base,String model,String key)throws Problem {
        MobileAIClient.validKey(key);
        if(!MobileAIClient.base(base).equals(base) || !MobileAIClient.validModel(model)
                || base.contains(key) || model.contains(key))throw new Problem("请检查服务地址和模型 ID，不要将密钥填入其他字段。");
        AtomicFile file=store(context);
        try {
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE,secret(true));
            cipher.updateAAD(binding(base,model));
            byte[] encrypted=cipher.doFinal(key.getBytes(StandardCharsets.UTF_8));
            byte[] iv=cipher.getIV();
            if(iv==null || iv.length!=12)throw new IOException();
            FileOutputStream stream=file.startWrite();
            try {
                DataOutputStream out=new DataOutputStream(stream);
                out.writeUTF(base);out.writeUTF(model);
                out.write(iv);out.writeInt(encrypted.length);out.write(encrypted);out.flush();
                file.finishWrite(stream);
            }catch(Exception e){file.failWrite(stream);throw e;}
            if(!new Profile(base,model,iv,encrypted).same(load(context)))throw new IOException();
        }catch(Exception e){throw new Problem("无法加密保存，请检查手机安全设置和存储空间。");}
    }

    static synchronized void clear(Context context)throws Problem {
        try {
            KeyStore vault=KeyStore.getInstance("AndroidKeyStore");
            vault.load(null);
            if(vault.containsAlias(ALIAS))vault.deleteEntry(ALIAS);
            AtomicFile file=store(context);
            file.delete();
            if(file.getBaseFile().exists())throw new IOException();
        } catch(Exception e){throw new Problem("无法清除这台手机的配置，请稍后重试。");}
    }

    static String generate(Context context,File photo,String prompt,CancellationSignal cancel,String expectedSummary)throws Exception {
        try {
            MobileAIClient.check(cancel);
            Profile profile=load(context);
            if(profile==null || !profile.summary().equals(expectedSummary))
                throw new Problem("手机的 AI 设置已更改，请重新确认服务和模型。");
            if(prompt==null || prompt.trim().isEmpty() || prompt.length()>65536)
                throw new Problem("请检查识别要求，内容不能为空或过长。");
            String image;
            try {
                // Photos.decode handles all eight EXIF orientations, alpha and legacy Android decoders.
                Bitmap bitmap=Photos.decode(photo,2048);
                try {
                    MobileAIClient.check(cancel);
                    ByteArrayOutputStream jpeg=new ByteArrayOutputStream();
                    if(!bitmap.compress(Bitmap.CompressFormat.JPEG,88,jpeg) || jpeg.size()==0 || jpeg.size()>5*1024*1024)
                        throw new Problem("照片过大或无法压缩，请裁剪后重试。");
                    image=Base64.encodeToString(jpeg.toByteArray(),Base64.NO_WRAP);
                }finally{bitmap.recycle();}
            } catch(Problem e){throw e;}
              catch(Exception e){throw new Problem("无法打开照片，请重新选择。");}
            MobileAIClient.check(cancel);
            String key=key(context,profile,profile.base,"");
            return MobileAIClient.chat(profile.base,key,profile.model,prompt,image,cancel);
        } catch(Problem e){throw e;}
          catch(OutOfMemoryError e){throw new Problem("手机内存不足，请裁剪照片后重试。");}
          catch(Exception e){MobileAIClient.check(cancel);throw new Problem("无法完成识别，请检查接口和模型后重试。");}
    }
}
