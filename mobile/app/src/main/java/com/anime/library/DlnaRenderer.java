package com.anime.library;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.xmlpull.v1.XmlPullParser;
import android.util.Xml;

final class DlnaRenderer {
    final String name, service;
    final URI control;
    DlnaRenderer(String name, String service, URI control) {
        this.name=name; this.service=service; this.control=control;
    }
    static DlnaRenderer resolve(String location) throws Exception {
        URI uri = new URI(location);
        String host=uri.getHost();
        if (!"http".equals(uri.getScheme()) || host==null || !host.matches("[0-9.]+")
            || !InetAddress.getByName(host).isSiteLocalAddress()) throw new IOException("Invalid renderer");
        int port=uri.getPort()==-1?80:uri.getPort();
        String path=uri.getRawPath();
        if(path==null || path.isEmpty()) path="/";
        if(uri.getRawQuery()!=null) path+="?"+uri.getRawQuery();
        byte[] xml;
        try(Socket socket=new Socket()){
            socket.connect(new InetSocketAddress(host,port),2000);
            socket.setSoTimeout(3000);
            socket.getOutputStream().write(("GET "+path+" HTTP/1.0\r\nHost: "+host+":"+port+"\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] buf=new byte[4096]; int n;
            while((n=socket.getInputStream().read(buf))!=-1){
                if(out.size()+n>262144) throw new IOException("Description too large");
                out.write(buf,0,n);
            }
            byte[] raw=out.toByteArray();
            String response=new String(raw,StandardCharsets.ISO_8859_1);
            int split=response.indexOf("\r\n\r\n");
            if(split<0 || !response.startsWith("HTTP/1.") || !response.substring(0,response.indexOf("\r\n")).contains(" 200 ")) throw new IOException("Description unavailable");
            xml=java.util.Arrays.copyOfRange(raw,split+4,raw.length);
        }
        XmlPullParser parser=Xml.newPullParser();
        parser.setFeature(XmlPullParser.FEATURE_PROCESS_DOCDECL,false);
        parser.setInput(new ByteArrayInputStream(xml),null);
        String name=host, type=null, url=null;
        int serviceDepth=-1;
        boolean foundName=false;
        java.util.List<String[]> candidates=new java.util.ArrayList<>();
        for(int event=parser.getEventType();event!=XmlPullParser.END_DOCUMENT;event=parser.nextToken()){
            if(event==XmlPullParser.DOCDECL) throw new IOException("DOCTYPE is not allowed");
            if(event==XmlPullParser.START_TAG){
                String tag=parser.getName();
                if("friendlyName".equals(tag) && !foundName){
                    name=parser.nextText().trim(); foundName=true;
                } else if("service".equals(tag)){
                    serviceDepth=parser.getDepth(); type=null; url=null;
                } else if(serviceDepth>=0 && parser.getDepth()==serviceDepth+1){
                    if("serviceType".equals(tag)) type=parser.nextText().trim();
                    else if("controlURL".equals(tag)) url=parser.nextText().trim();
                }
            } else if(event==XmlPullParser.END_TAG && serviceDepth==parser.getDepth() && "service".equals(parser.getName())){
                if(type!=null && url!=null && type.matches("urn:schemas-upnp-org:service:AVTransport:[0-9]+"))
                    candidates.add(new String[]{type,url});
                serviceDepth=-1;
            }
        }
        for(String[] candidate:candidates){
            URI control=uri.resolve(candidate[1]);
            if(!"http".equals(control.getScheme()) || !host.equals(control.getHost()) || control.getUserInfo()!=null) continue;
            return new DlnaRenderer(name,candidate[0],control);
        }
        throw new IOException("AVTransport unavailable");
    }
}
