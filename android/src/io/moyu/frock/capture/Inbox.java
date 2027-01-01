package io.moyu.frock.capture;

import android.app.Application;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import java.io.File;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** User-confirmed, serial delivery. Disk is authoritative if the OS kills the process. */
public final class Inbox extends Application {
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final ExecutorService sender=Executors.newSingleThreadExecutor();
    private final ArrayDeque<File> batch=new ArrayDeque<>();
    final Map<File,String> errors=new HashMap<>();
    private PairingStore store;
    private File folder;
    private MainActivity screen;
    private final ArrayDeque<Runnable> events=new ArrayDeque<>();
    Pairing mac;
    boolean busy=true;
    boolean sending(){return !batch.isEmpty();}
    boolean queued(File file){return batch.contains(file);}
    boolean active(File file){return file.equals(batch.peek());}

    @Override public void onCreate(){
        super.onCreate();
        store=new PairingStore(this);
        folder=new File(getNoBackupFilesDir(),"photos");
        folder.mkdirs();
        worker.execute(()->{
            for(File dir:new File[]{getCacheDir(),folder}){
                File[] stale=dir.listFiles((d,s)->(s.startsWith("import-") && s.endsWith(".tmp"))
                    || (s.startsWith("snap-") && s.endsWith(".jpg") &&
                        System.currentTimeMillis()-new File(d,s).lastModified()>86400000L));
                if(stale!=null)for(File f:stale)f.delete();
            }
            try {
                Pairing saved=store.load();
                ui.post(()->{mac=saved;busy=false;redraw();});
            } catch(Exception ignored){
                ui.post(()->{busy=false;redraw();message("无法读取配对信息，请重新扫码。");});
            }
        });
    }

    void attach(MainActivity activity){
        screen=activity;
        redraw();
        while(!events.isEmpty())events.remove().run();
    }
    void detach(MainActivity activity){if(screen==activity)screen=null;}
    private void redraw(){ if(screen!=null)screen.redraw(); }
    private void show(Runnable action){ if(screen!=null)action.run();else events.add(action); }
    private void message(String text){ show(()->screen.notifyUser(text)); }

    static String id(File file){return file.getName().substring(0,36);}
    static boolean sent(File file){return file.getName().endsWith(".sent.jpg");}
    List<File> list(boolean sent){
        File[] result=folder.listFiles((d,n)->n.matches("[0-9a-f-]{36}"+(sent?"\\.sent":"")+"\\.jpg"));
        if(result==null)return Collections.emptyList();
        Arrays.sort(result,(a,b)->Long.compare(b.lastModified(),a.lastModified()));
        return Arrays.asList(result);
    }

    void updatePairing(String link) {
        if(busy || sending())return;
        busy=true;
        redraw();
        worker.execute(()->{
            try {
                Pairing next=link==null?null:Pairing.parse(link);
                if(next==null)store.clear();else store.save(link);
                ui.post(()->{
                    mac=next;busy=false;errors.clear();redraw();
                    message(next==null?"已解除配对，照片保留在手机上。":"已配对 · "+next.host+"，请选择要发送的照片。");
                });
            } catch(Exception e){
                ui.post(()->{busy=false;redraw();message("配对信息没有保存成功，请重试。");});
            }
        });
    }

    void importItem(Uri uri,boolean camera,boolean qr) {
        busy=true;
        redraw();
        worker.execute(()->{
            File raw=null;
            try{
                raw=camera?CaptureProvider.path(this,uri):Photos.copySelected(this,uri);
                if(qr){
                    String link=QrScan.read(raw);
                    Pairing parsed=Pairing.parse(link);
                    ui.post(()->{busy=false;redraw();show(()->screen.confirmMac(parsed,link));});
                }else{
                    File photo=Photos.normalize(raw,folder);
                    ui.post(()->{busy=false;redraw();show(()->screen.preview(photo));});
                }
            } catch(Exception|OutOfMemoryError e){
                ui.post(()->{busy=false;redraw();message(qr?
                    "没有读到配对码。请让二维码居中、清晰，或粘贴链接。":
                    "无法导入。请检查存储空间，选择不超过 64 MB 的清晰照片。");});
            }finally{
                if(raw!=null)raw.delete();
            }
        });
    }

    void remove(List<File> files){
        boolean failed=false;
        for(File photo:files)if(!queued(photo)){
            if(!photo.delete() && photo.exists())failed=true;
            else NoteDraft.remove(photo);
            errors.remove(photo);
        }
        if(failed)message("部分照片未能删除，请稍后重试。");
        redraw();
    }

    File noteReceived(File photo){
        errors.remove(photo);
        if(sent(photo))return photo;
        File destination=new File(folder,id(photo)+".sent.jpg");
        if(!photo.renameTo(destination))return photo;
        redraw();
        return destination;
    }

    void send(List<File> files){
        if(mac==null || busy || sending())return;
        for(File file:files)if(file.isFile()&&!sent(file))batch.add(file);
        if(sending())deliverNext();
    }
    private void deliverNext(){
        final Pairing target=mac;
        final File file=batch.getFirst();
        errors.remove(file);
        redraw();
        sender.execute(()->{
            String error=PhotoSender.send(target,file,id(file));
            ui.post(()->{
                batch.removeFirst();
                if(error!=null){
                    errors.put(file,error);
                    batch.clear();
                    message(error);
                    redraw();
                    return;
                }
                File sent=new File(folder,id(file)+".sent.jpg");
                if(!file.renameTo(sent)){
                    batch.clear();
                    String note="电脑已收到，本机未能更新状态，重试不会重复投递。";
                    errors.put(file,note);message(note);redraw();
                }else if(sending())deliverNext();
                else {redraw();message("已送达电脑，请在 frock 中打开待分析队列。");}
            });
        });
    }
}
