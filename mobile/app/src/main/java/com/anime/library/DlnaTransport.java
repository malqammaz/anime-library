package com.anime.library;

import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

public final class DlnaTransport {
    private static String escape(String value) {
        return value.replace("&", "&amp;").replace("<", "&lt;")
            .replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&apos;");
    }

    public static void play(URI control, String service, URI media) throws IOException {
        if (!"https".equalsIgnoreCase(media.getScheme()) || media.getHost() == null
                || media.getUserInfo() != null) throw new IOException("HTTPS media required");
        String lower=media.getPath().toLowerCase(java.util.Locale.ROOT);
        String mime=lower.endsWith(".mkv")?"video/x-matroska":lower.endsWith(".webm")?"video/webm":lower.endsWith(".avi")?"video/x-msvideo":lower.endsWith(".mov")?"video/quicktime":"video/mp4";
        String metadata="<DIDL-Lite xmlns=\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:upnp=\"urn:schemas-upnp-org:metadata-1-0/upnp/\">"
            +"<item id=\"1\" parentID=\"0\" restricted=\"1\"><dc:title>Anime Library</dc:title>"
            +"<upnp:class>object.item.videoItem</upnp:class><res protocolInfo=\"http-get:*:"+mime+":*\">"
            +escape(media.toASCIIString())+"</res></item></DIDL-Lite>";
        command(control, service, "SetAVTransportURI",
            "<InstanceID>0</InstanceID><CurrentURI>" + escape(media.toASCIIString())
            + "</CurrentURI><CurrentURIMetaData>"+escape(metadata)+"</CurrentURIMetaData>");
        command(control, service, "Play", "<InstanceID>0</InstanceID><Speed>1</Speed>");
    }

    private static void command(URI control, String service, String action, String args) throws IOException {
        if (!"http".equalsIgnoreCase(control.getScheme()) || control.getUserInfo() != null
                || control.getHost() == null || !control.getHost().matches("[0-9.]+")
                || !InetAddress.getByName(control.getHost()).isSiteLocalAddress()
                || !service.matches("urn:schemas-upnp-org:service:AVTransport:[0-9]+"))
            throw new IOException("Invalid local renderer endpoint");
        String body = "<?xml version=\"1.0\" encoding=\"utf-8\"?>"
            + "<s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" "
            + "s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body>"
            + "<u:" + action + " xmlns:u=\"" + service + "\">" + args
            + "</u:" + action + "></s:Body></s:Envelope>";
        byte[] data = body.getBytes(StandardCharsets.UTF_8);
        int port = control.getPort() == -1 ? 80 : control.getPort();
        String path = control.getRawPath();
        if (path == null || path.isEmpty()) path = "/";
        if (control.getRawQuery() != null) path += "?" + control.getRawQuery();
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(control.getHost(), port), 4000);
            socket.setSoTimeout(5000);
            OutputStream out = socket.getOutputStream();
            String headers = "POST " + path + " HTTP/1.1\r\nHost: " + control.getHost() + ":" + port
                + "\r\nContent-Type: text/xml; charset=utf-8\r\nSOAPAction: \"" + service + "#" + action
                + "\"\r\nContent-Length: " + data.length + "\r\nConnection: close\r\n\r\n";
            out.write(headers.getBytes(StandardCharsets.US_ASCII));
            out.write(data);
            out.flush();
            BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII));
            String status = reader.readLine();
            if (status == null || !status.matches("HTTP/1\\.[01] 2[0-9]{2}( .*)?"))
            {
                StringBuilder fault=new StringBuilder();
                try {
                    char[] buffer=new char[1024]; int n;
                    while(fault.length()<16384 && (n=reader.read(buffer))!=-1) fault.append(buffer,0,n);
                } catch(SocketTimeoutException ignored) {}
                StringBuilder details=new StringBuilder();
                for(String tag:new String[]{"errorCode","errorDescription","faultstring"}){
                    java.util.regex.Matcher m=java.util.regex.Pattern.compile("<(?:[\\w.-]+:)?"+tag+"(?:\\s[^>]*)?>([^<]{1,300})</").matcher(fault);
                    if(m.find()) details.append(" ").append(tag).append(": ").append(m.group(1));
                }
                throw new IOException("Renderer rejected "+action+" ("+status+")"+details);
            }
        }
    }
    private DlnaTransport() {}
}
