package com.anime.library;
import java.net.*;
import java.io.IOException;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import okhttp3.*;
import org.json.*;

final class LgBrowser {
 static void open(String host, URI target) throws Exception {
  if(host==null || !host.matches("[0-9.]+")) throw new IOException("Invalid TV address");
  InetAddress ip=InetAddress.getByName(host);
  if(!ip.isSiteLocalAddress() || ip.isLoopbackAddress()) throw new IOException("TV must be on the local network");
  if(!"https".equals(target.getScheme()) || target.getHost()==null || target.getUserInfo()!=null) throw new IOException("Invalid video URL");
  OkHttpClient client=new OkHttpClient.Builder().proxy(Proxy.NO_PROXY).connectTimeout(8,TimeUnit.SECONDS).readTimeout(0,TimeUnit.SECONDS).build();
  CountDownLatch done=new CountDownLatch(1);
  AtomicReference<Exception> failure=new AtomicReference<>();
  JSONObject manifest=new JSONObject().put("manifestVersion",1).put("appVersion","1.0").put("permissions",new JSONArray().put("LAUNCH").put("LAUNCH_WEBAPP"));
  JSONObject register=new JSONObject().put("id","register").put("type","register").put("payload",new JSONObject().put("pairingType","PROMPT").put("manifest",manifest));
  JSONObject launch=new JSONObject().put("id","open").put("type","request").put("uri","ssap://system.launcher/open").put("payload",new JSONObject().put("target",target.toString()));
  WebSocket socket=client.newWebSocket(new Request.Builder().url("ws://"+host+":3000").build(),new WebSocketListener(){
   @Override public void onOpen(WebSocket ws,Response response){ws.send(register.toString());}
   @Override public void onMessage(WebSocket ws,String message){
    try {
     JSONObject obj=new JSONObject(message);
     String type=obj.optString("type");
     if("registered".equals(type)){ws.send(launch.toString());}
     else if("error".equals(type)){failure.set(new IOException(obj.optString("error","TV rejected request")));done.countDown();}
     else if("open".equals(obj.optString("id")) && "response".equals(type)){
      if(!obj.optJSONObject("payload").optBoolean("returnValue",false)) failure.set(new IOException("TV rejected browser launch"));
      done.countDown();
     }
    } catch(Exception e){failure.set(e);done.countDown();}
   }
   @Override public void onFailure(WebSocket ws,Throwable t,Response response){failure.set(new IOException("LG connection failed",t));done.countDown();}
   @Override public void onClosed(WebSocket ws,int code,String reason){if(done.getCount()>0){failure.set(new IOException("TV closed connection"));done.countDown();}}
  });
  try {
   if(!done.await(45,TimeUnit.SECONDS)) throw new IOException("LG pairing or launch timed out");
   if(failure.get()!=null) throw failure.get();
  } finally {socket.cancel();client.dispatcher().executorService().shutdown();client.connectionPool().evictAll();}
 }
}
