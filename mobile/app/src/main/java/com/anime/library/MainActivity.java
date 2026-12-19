package com.anime.library;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.net.Uri;
import android.content.Intent;
public class MainActivity extends Activity {
 private WebView web;
 private boolean trusted(Uri u) { return "https".equals(u.getScheme()) && "malqammaz.github.io".equals(u.getHost()) && u.getPath()!=null && u.getPath().startsWith("/anime-library/"); }
 @Override public void onCreate(Bundle b) {
  super.onCreate(b);
  web = new WebView(this);
  setContentView(web);
  WebSettings s = web.getSettings();
  s.setJavaScriptEnabled(true);
  s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);
  s.setAllowContentAccess(false);
  s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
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
