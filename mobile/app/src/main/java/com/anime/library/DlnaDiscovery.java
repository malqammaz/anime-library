package com.anime.library;

import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

public final class DlnaDiscovery {
    public static List<String> discover() throws Exception {
        Set<String> locations = new LinkedHashSet<>();
        String request = "M-SEARCH * HTTP/1.1\r\n"
            + "HOST: 239.255.255.250:1900\r\n"
            + "MAN: \"ssdp:discover\"\r\n"
            + "MX: 2\r\n"
            + "ST: urn:schemas-upnp-org:device:MediaRenderer:1\r\n\r\n";
        byte[] bytes = request.getBytes(StandardCharsets.US_ASCII);
        try (DatagramSocket socket = new DatagramSocket()) {
            socket.send(new DatagramPacket(bytes, bytes.length,
                InetAddress.getByName("239.255.255.250"), 1900));
            long end = android.os.SystemClock.elapsedRealtime() + 3500;
            while (android.os.SystemClock.elapsedRealtime() < end && locations.size() < 32) {
                socket.setSoTimeout((int)Math.max(1, end - android.os.SystemClock.elapsedRealtime()));
                byte[] buffer = new byte[8192];
                DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                try { socket.receive(packet); }
                catch (SocketTimeoutException e) { break; }
                if (!packet.getAddress().isSiteLocalAddress()) continue;
                String response = new String(buffer, 0, packet.getLength(), StandardCharsets.US_ASCII);
                for (String line : response.split("\\r?\\n")) {
                    if (!line.toLowerCase(Locale.ROOT).startsWith("location:")) continue;
                    try {
                        URI uri = new URI(line.substring(9).trim());
                        if ("http".equalsIgnoreCase(uri.getScheme())
                            && uri.getUserInfo() == null
                            && packet.getAddress().getHostAddress().equals(uri.getHost())) {
                            locations.add(uri.toString());
                        }
                    } catch (URISyntaxException ignored) {}
                }
            }
        }
        return new ArrayList<>(locations);
    }
    private DlnaDiscovery() {}
}
