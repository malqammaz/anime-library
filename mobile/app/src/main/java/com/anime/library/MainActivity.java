package com.anime.library;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.net.Uri;
import android.content.Intent;
import android.app.AlertDialog;
import android.widget.Toast;
public class MainActivity extends Activity {
 private WebView web;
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
  web.loadUrl("https://malqammaz.github.io/anime-library/");
 }
 @Override public void onBackPressed(){ if(web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
