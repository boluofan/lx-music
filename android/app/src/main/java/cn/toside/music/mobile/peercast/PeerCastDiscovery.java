package cn.toside.music.mobile.peercast;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.util.Log;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 局域网设备发现：UDP 广播心跳 + 监听。
 * 广播是单向的，收到心跳只上报事件、不回复，因此不会出现循环广播或自动互绑。
 * 心跳负载为 JSON：{"t":"hello","id":设备ID,"n":设备名,"p":HTTP端口}。
 */
class PeerCastDiscovery {
  private static final String TAG = "PeerCastDiscovery";
  private static final int DISCOVERY_PORT = 18932;
  private static final int BEACON_INTERVAL_MS = 3000;

  interface Callback {
    void onBeacon(String deviceId, String name, int port, String ip);
  }

  private final Context appContext;
  private final Callback callback;
  private final ExecutorService broadcastExecutor = Executors.newSingleThreadExecutor();
  private final ExecutorService listenExecutor = Executors.newSingleThreadExecutor();

  private volatile boolean broadcasting = false;
  private volatile boolean listening = false;
  private DatagramSocket broadcastSocket;
  private DatagramSocket listenSocket;
  private WifiManager.MulticastLock multicastLock;

  private String deviceId = "";
  private String name = "";
  private int httpPort = 0;

  PeerCastDiscovery(Context context, Callback callback) {
    this.appContext = context.getApplicationContext();
    this.callback = callback;
  }

  /** 设置本机身份，广播心跳时携带 */
  void setIdentity(String deviceId, String name, int httpPort) {
    this.deviceId = deviceId == null ? "" : deviceId;
    this.name = name == null ? "" : name;
    this.httpPort = httpPort;
  }

  /** 开始广播本机心跳（= 开启「可被发现」） */
  synchronized void startBroadcast() {
    if (broadcasting) return;
    broadcasting = true;
    broadcastExecutor.execute(() -> {
      DatagramSocket socket = null;
      try {
        socket = new DatagramSocket(0);
        socket.setBroadcast(true);
        this.broadcastSocket = socket;
        InetAddress target = InetAddress.getByName("255.255.255.255");
        while (broadcasting) {
          if (deviceId.isEmpty() || httpPort <= 0) {
            Thread.sleep(300);
            continue;
          }
          String payload = "{\"t\":\"hello\",\"id\":\"" + escape(deviceId)
            + "\",\"n\":\"" + escape(name) + "\",\"p\":" + httpPort + "}";
          byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
          socket.send(new DatagramPacket(bytes, bytes.length, target, DISCOVERY_PORT));
          Thread.sleep(BEACON_INTERVAL_MS);
        }
      } catch (Exception e) {
        if (broadcasting) Log.w(TAG, "广播心跳异常：" + e.getMessage());
      } finally {
        if (socket != null) socket.close();
        this.broadcastSocket = null;
      }
    });
  }

  synchronized void stopBroadcast() {
    broadcasting = false;
    if (broadcastSocket != null) broadcastSocket.close();
  }

  /** 开始监听附近设备心跳（= 开启「发现设备」） */
  synchronized void startListen() {
    if (listening) return;
    listening = true;
    acquireMulticastLock();
    listenExecutor.execute(() -> {
      DatagramSocket socket = null;
      try {
        socket = new DatagramSocket(null);
        socket.setReuseAddress(true);
        socket.bind(new java.net.InetSocketAddress(DISCOVERY_PORT));
        socket.setSoTimeout(1000);
        this.listenSocket = socket;
        byte[] buffer = new byte[4096];
        while (listening) {
          try {
            DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
            socket.receive(packet);
            String text = new String(packet.getData(), packet.getOffset(), packet.getLength(), StandardCharsets.UTF_8);
            parseBeacon(text, packet.getAddress().getHostAddress());
          } catch (java.net.SocketTimeoutException ignored) {
            // 超时继续等待，直到停止监听
          }
        }
      } catch (Exception e) {
        if (listening) Log.w(TAG, "监听心跳异常：" + e.getMessage());
      } finally {
        if (socket != null) socket.close();
        this.listenSocket = null;
        releaseMulticastLock();
      }
    });
  }

  synchronized void stopListen() {
    listening = false;
    if (listenSocket != null) listenSocket.close();
  }

  private void parseBeacon(String text, String ip) {
    if (text == null || !text.contains("\"t\":\"hello\"")) return;
    String id = jsonString(text, "id");
    String name = jsonString(text, "n");
    int port = jsonInt(text, "p");
    if (id == null || id.isEmpty() || port <= 0) return;
    // 忽略本机自己发出的广播
    if (id.equals(deviceId)) return;
    callback.onBeacon(id, name == null ? "" : name, port, ip);
  }

  private void acquireMulticastLock() {
    try {
      WifiManager wifi = (WifiManager) appContext.getSystemService(Context.WIFI_SERVICE);
      if (wifi != null) {
        multicastLock = wifi.createMulticastLock("lxmusic_peercast");
        multicastLock.setReferenceCounted(false);
        multicastLock.acquire();
      }
    } catch (Exception e) {
      Log.w(TAG, "获取组播锁异常：" + e.getMessage());
    }
  }

  private void releaseMulticastLock() {
    if (multicastLock != null) {
      try { multicastLock.release(); } catch (Exception ignored) { }
      multicastLock = null;
    }
  }

  private static String escape(String s) {
    return s.replace("\\", "\\\\").replace("\"", "\\\"");
  }

  private static String jsonString(String json, String key) {
    String needle = "\"" + key + "\"";
    int idx = json.indexOf(needle);
    if (idx < 0) return null;
    int colon = json.indexOf(':', idx + needle.length());
    if (colon < 0) return null;
    int i = colon + 1;
    while (i < json.length() && Character.isWhitespace(json.charAt(i))) i++;
    if (i >= json.length() || json.charAt(i) != '"') return null;
    i++;
    StringBuilder sb = new StringBuilder();
    while (i < json.length()) {
      char c = json.charAt(i++);
      if (c == '"') break;
      if (c == '\\' && i < json.length()) {
        char n = json.charAt(i++);
        switch (n) {
          case 'n': sb.append('\n'); break;
          case 'r': sb.append('\r'); break;
          case 't': sb.append('\t'); break;
          default: sb.append(n); break;
        }
      } else sb.append(c);
    }
    return sb.toString();
  }

  private static int jsonInt(String json, String key) {
    String needle = "\"" + key + "\"";
    int idx = json.indexOf(needle);
    if (idx < 0) return 0;
    int colon = json.indexOf(':', idx + needle.length());
    if (colon < 0) return 0;
    int i = colon + 1;
    while (i < json.length() && Character.isWhitespace(json.charAt(i))) i++;
    int start = i;
    while (i < json.length() && (Character.isDigit(json.charAt(i)) || json.charAt(i) == '-')) i++;
    if (i == start) return 0;
    try { return Integer.parseInt(json.substring(start, i)); } catch (Exception e) { return 0; }
  }
}
