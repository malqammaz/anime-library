package com.anime.library;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.w3c.dom.*;
import javax.xml.parsers.*;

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
        DocumentBuilderFactory factory=DocumentBuilderFactory.newInstance();
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl",true);
        factory.setFeature("http://xml.org/sax/features/external-general-entities",false);
        factory.setFeature("http://xml.org/sax/features/external-parameter-entities",false);
        Document doc=factory.newDocumentBuilder().parse(new ByteArrayInputStream(xml));
        NodeList names=doc.getElementsByTagName("friendlyName");
        String name=names.getLength()>0?names.item(0).getTextContent():host;
        NodeList services=doc.getElementsByTagName("service");
        for(int i=0;i<services.getLength();i++){
            Element e=(Element)services.item(i);
            NodeList types=e.getElementsByTagName("serviceType"), urls=e.getElementsByTagName("controlURL");
            if(types.getLength()==0 || urls.getLength()==0) continue;
            String type=types.item(0).getTextContent().trim();
            if(!type.matches("urn:schemas-upnp-org:service:AVTransport:[0-9]+")) continue;
            URI control=uri.resolve(urls.item(0).getTextContent().trim());
            if(!"http".equals(control.getScheme()) || !host.equals(control.getHost()) || control.getUserInfo()!=null) continue;
            return new DlnaRenderer(name,type,control);
        }
        throw new IOException("AVTransport unavailable");
    }
}
