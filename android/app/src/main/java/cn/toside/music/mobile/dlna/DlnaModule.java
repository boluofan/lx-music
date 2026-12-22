package cn.toside.music.mobile.dlna;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.util.Log;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableArray;
import com.facebook.react.bridge.WritableMap;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** DLNA 设备发现模块：按服务类型发送 SSDP M-SEARCH，收集媒体渲染器响应 */
public class DlnaModule extends ReactContextBaseJavaModule {
  private static final String TAG = "DlnaModule";
  private static final String MULTICAST_ADDRESS = "239.255.255.250";
  private static final int SSDP_PORT = 1900;
  private static final String[] SEARCH_TARGETS = new String[] {
    "upnp:rootdevice",
    "ssdp:all",
    "urn:schemas-upnp-org:device:MediaRenderer:1",
    "urn:schemas-upnp-org:service:AVTransport:1",
    "urn:schemas-upnp-org:service:RenderingControl:1"
  };

  private final ReactApplicationContext reactContext;
  private final ExecutorService executor = Executors.newSingleThreadExecutor();

  DlnaModule(ReactApplicationContext reactContext) {
    super(reactContext);
    this.reactContext = reactContext;
  }

  @Override
  public String getName() {
    return "DlnaModule";
  }

  /** 搜索设备，返回按 USN 去重的响应头列表，由 JS 侧拉取描述并筛选渲染器 */
  @ReactMethod
  public void discover(int timeoutMs, Promise promise) {
    executor.execute(() -> {
      DatagramSocket socket = null;
      WifiManager.MulticastLock lock = null;
      try {
        socket = new DatagramSocket(0);
        socket.setBroadcast(true);
        socket.setSoTimeout(400);

        WifiManager wifi = (WifiManager) reactContext.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wifi != null) {
          lock = wifi.createMulticastLock("lxmusic_dlna");
          lock.setReferenceCounted(false);
          lock.acquire();
        }

        InetAddress group = InetAddress.getByName(MULTICAST_ADDRESS);
        for (String target : SEARCH_TARGETS) {
          sendMSearch(socket, group, target);
        }

        long deadline = System.currentTimeMillis() + timeoutMs;
        Map<String, WritableMap> found = new LinkedHashMap<>();
        byte[] buffer = new byte[8192];
        while (System.currentTimeMillis() < deadline) {
          try {
            DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
            socket.receive(packet);
            String response = new String(packet.getData(), packet.getOffset(), packet.getLength(), StandardCharsets.UTF_8);
            WritableMap item = parseResponse(response);
            if (item == null) continue;
            String usn = valueOrEmpty(readHeaders(response), "usn");
            String key = usn.isEmpty() ? item.getString("location") : usn;
            found.putIfAbsent(key, item);
          } catch (SocketTimeoutException ignored) {
            // 超时继续等待，直到整体截止时间
          }
        }

        WritableArray result = Arguments.createArray();
        for (WritableMap item : found.values()) result.pushMap(item);
        promise.resolve(result);
      } catch (Exception e) {
        Log.w(TAG, "设备搜索失败：" + e.getMessage());
        promise.reject("DISCOVER_FAILED", String.valueOf(e.getMessage()));
      } finally {
        if (socket != null) socket.close();
        if (lock != null) {
          try {
            lock.release();
          } catch (Exception ignored) {
            // 释放失败不影响本次搜索结果
          }
        }
      }
    });
  }

  private void sendMSearch(DatagramSocket socket, InetAddress group, String searchTarget) throws Exception {
    String request = String.format(Locale.US,
      "M-SEARCH * HTTP/1.1\r\nHOST: %s:%d\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: %s\r\n\r\n",
      MULTICAST_ADDRESS, SSDP_PORT, searchTarget);
    byte[] bytes = request.getBytes(StandardCharsets.UTF_8);
    socket.send(new DatagramPacket(bytes, bytes.length, group, SSDP_PORT));
  }

  private WritableMap parseResponse(String response) {
    String[] lines = response.split("\\r?\\n");
    if (lines.length == 0) return null;
    String status = lines[0].trim().toUpperCase(Locale.US);
    if (!status.startsWith("HTTP/1.1 200") && !status.startsWith("HTTP/1.0 200") && !status.startsWith("NOTIFY")) return null;

    Map<String, String> headers = readHeaders(response);
    String location = headers.get("location");
    if (location == null || location.isEmpty()) return null;
    WritableMap item = Arguments.createMap();
    item.putString("location", location);
    item.putString("st", valueOrEmpty(headers, "st"));
    item.putString("usn", valueOrEmpty(headers, "usn"));
    item.putString("server", valueOrEmpty(headers, "server"));
    return item;
  }

  private Map<String, String> readHeaders(String response) {
    Map<String, String> headers = new LinkedHashMap<>();
    String[] lines = response.split("\\r?\\n");
    for (int i = 1; i < lines.length; i++) {
      int index = lines[i].indexOf(':');
      if (index < 0) continue;
      String key = lines[i].substring(0, index).trim().toLowerCase(Locale.US);
      String value = lines[i].substring(index + 1).trim();
      if (!headers.containsKey(key)) headers.put(key, value);
    }
    return headers;
  }

  private String valueOrEmpty(Map<String, String> headers, String key) {
    String value = headers.get(key);
    return value == null ? "" : value;
  }
}
