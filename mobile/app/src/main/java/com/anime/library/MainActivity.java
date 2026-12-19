package com.anime.library;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.net.Uri;
import android.content.Intent;
import android.app.AlertDialog;
import android.widget.Toast;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.net.URI;
import java.util.*;
import java.util.concurrent.*;
public class MainActivity extends Activity {
 private WebView web;
 private final ExecutorService worker = Executors.newSingleThreadExecutor();
 private boolean busy;
 private void notifyUser(String message) {
  Toast.makeText(this,message,Toast.LENGTH_LONG).show();
 }
 private void error(String message) {
  if(!isFinishing() && !isDestroyed()) new AlertDialog.Builder(this).setTitle("خطأ في البث").setMessage(message).setPositiveButton("حسنًا",null).show();
 }
 private String detail(Exception e) { return e.getClass().getSimpleName()+": "+String.valueOf(e.getMessage()).replaceAll("https?://\\S+", "[URL]"); }
 private void cast(String value) {
  if(busy){notifyUser("البحث جارٍ بالفعل");return;}
  new AlertDialog.Builder(this).setTitle("طريقة البث").setItems(new String[]{"فتح الرابط في متصفح LG (تجريبي)","DLNA"},(d,i)->cast(value,i==0)).setNegativeButton("إلغاء",null).show();
 }
 private void cast(String value, boolean lgBrowser) {
  if(busy){notifyUser("البحث جارٍ بالفعل");return;}
  if(value==null || value.length()>8192){error("رابط الفيديو غير صالح");return;}
  final URI media;
  try {
   media=new URI(value);
   if(!"https".equals(media.getScheme()) || media.getHost()==null || media.getUserInfo()!=null) throw new Exception();
  } catch(Exception e) { error("رابط الفيديو غير مدعوم"); return; }
  busy=true;
  AlertDialog searching=new AlertDialog.Builder(this).setTitle("البث إلى التلفاز")
    .setMessage("جارٍ البحث عن شاشات DLNA على الشبكة المحلية…").setCancelable(false).create();
  searching.show();
  worker.execute(()->{
   List<DlnaRenderer> devices=new ArrayList<>();
   List<String> errors=new ArrayList<>();
   android.net.wifi.WifiManager.MulticastLock lock=null;
   try {
    android.net.wifi.WifiManager wifi=(android.net.wifi.WifiManager)getApplicationContext().getSystemService(WIFI_SERVICE);
    if(wifi!=null){lock=wifi.createMulticastLock("anime-cast");lock.acquire();}
    for(String location:DlnaDiscovery.discover()){
     if(devices.size()>=12) break;
     try { devices.add(DlnaRenderer.resolve(location)); } catch(Exception e){errors.add(detail(e));}
    }
   } catch(Exception e){errors.add(detail(e));} finally {if(lock!=null && lock.isHeld())lock.release();}
   runOnUiThread(()->{
    if(isFinishing() || isDestroyed()) return;
    busy=false;
    searching.dismiss();
    if(devices.isEmpty() && !errors.isEmpty()){error("فشل اكتشاف الشاشة:\n"+String.join("\n",errors));return;}
    if(devices.isEmpty()){new AlertDialog.Builder(this).setTitle("لم يتم العثور على شاشة").setMessage("تأكد من اتصال الهاتف والتلفاز بالشبكة نفسها وتفعيل DLNA على التلفاز.").setPositiveButton("حسنًا",null).show();return;}
    String[] names=new String[devices.size()];
    for(int i=0;i<names.length;i++) names[i]=devices.get(i).name;
    new AlertDialog.Builder(this).setTitle("اختر التلفاز").setItems(names,(dialog,index)->{
     if(busy)return;
     busy=true;
     worker.execute(()->{
      boolean ok=false;
      String failure="";
      try {
       for(java.net.InetAddress address:java.net.InetAddress.getAllByName(media.getHost())){
        if(address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress() || address.isSiteLocalAddress() || address.isMulticastAddress()) throw new Exception();
       }
       DlnaRenderer d=devices.get(index);
       if(lgBrowser) LgBrowser.open(d.control.getHost(),media);
       else DlnaTransport.play(d.control,d.service,media);
       ok=true;
      } catch(Exception e){failure=detail(e);}
      final String reason=failure;
      final boolean success=ok;
      runOnUiThread(()->{
       busy=false;
       if(isFinishing() || isDestroyed())return;
       if(success) notifyUser("تم إرسال الفيديو إلى التلفاز");
       else error("تعذر تشغيل الفيديو على التلفاز:\n"+reason);
       if(success && web.getUrl()!=null && trusted(Uri.parse(web.getUrl())))
        web.evaluateJavascript("document.querySelector('video')?.pause(); document.querySelectorAll('iframe').forEach(f=>{try{f.contentDocument?.querySelector('video')?.pause()}catch(e){}})",null);
      });
     });
    }).setNegativeButton("إلغاء",null).show();
   });
  });
 }
 @Override protected void onDestroy(){worker.shutdownNow();super.onDestroy();}
 private boolean trusted(Uri u) { return "https".equals(u.getScheme()) && "malqammaz.github.io".equals(u.getHost()) && u.getPath()!=null && u.getPath().startsWith("/anime-library/"); }
 @Override public void onCreate(Bundle b) {
  super.onCreate(b);
  web = new WebView(this);
  android.widget.FrameLayout root = new android.widget.FrameLayout(this);
  root.setBackgroundColor(android.graphics.Color.rgb(12,12,12));
  root.addView(web,new android.widget.FrameLayout.LayoutParams(-1,-1));
  setContentView(root);
  root.setOnApplyWindowInsetsListener((view,insets)->{
   if(android.os.Build.VERSION.SDK_INT>=30){
    android.graphics.Insets safe=insets.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
    view.setPadding(safe.left,safe.top,safe.right,safe.bottom);
   } else {
    view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
   }
   return insets;
  });
  root.requestApplyInsets();
  WebSettings s = web.getSettings();
  s.setJavaScriptEnabled(true);
  s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);
  s.setAllowContentAccess(false);
  s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  web.setWebChromeClient(new WebChromeClient(){
   @Override public boolean onJsAlert(WebView view,String url,String message,JsResult result){
    if(!trusted(Uri.parse(url)) || isFinishing() || isDestroyed()){result.cancel();return true;}
    new AlertDialog.Builder(MainActivity.this).setTitle("Anime Library").setMessage(message).setPositiveButton("حسنًا",(d,w)->result.confirm()).setOnCancelListener(d->result.cancel()).show();return true;
   }
  });
  web.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
    if (!r.isForMainFrame()) return false;
    Uri u=r.getUrl();
    if(trusted(u)) return false;
    if("https".equals(u.getScheme())) { try { startActivity(new Intent(Intent.ACTION_VIEW,u)); } catch(Exception ignored) {} }
    return true;
   }
  });
  if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
   WebViewCompat.addWebMessageListener(web,"AnimeCast",Collections.singleton("https://malqammaz.github.io"),
    (view,message,origin,isMainFrame,reply)->{
     if("https".equals(origin.getScheme()) && "malqammaz.github.io".equals(origin.getHost())
       && view.getUrl()!=null && trusted(Uri.parse(view.getUrl()))) {
       try { reply.postMessage("received"); } catch(Exception e) { android.util.Log.w("AnimeCast","Reply failed",e); }
       try { cast(message.getData()); } catch(Exception e) { error("فشل بدء البث:\n"+detail(e)); }
     }
    });
  }
  web.loadUrl("https://malqammaz.github.io/anime-library/");
 }
 @Override public void onBackPressed(){ if(web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
