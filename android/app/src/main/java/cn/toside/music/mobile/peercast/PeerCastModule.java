package cn.toside.music.mobile.peercast;

import android.content.Context;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.util.Log;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;

import java.net.NetworkInterface;
import java.util.Collections;
import java.util.Enumeration;

/** 设备投送模块：暴露给 JS 启动/停止常驻服务、广播心跳、监听设备、回写响应 */
public class PeerCastModule extends ReactContextBaseJavaModule {
  private static final String TAG = "PeerCastModule";

  private final ReactApplicationContext reactContext;
  private final PeerCastEvent event;
  private final PeerCastServer server;
  private final PeerCastDiscovery discovery;

  private int listenerCount = 0;

  PeerCastModule(ReactApplicationContext reactContext) {
    super(reactContext);
    this.reactContext = reactContext;
    this.event = new PeerCastEvent(reactContext);
    this.server = new PeerCastServer(new PeerCastServer.Callback() {
      @Override
      public void onRequest(String requestId, String method, String path, String body, String auth) {
        WritableMap params = Arguments.createMap();
        params.putString("requestId", requestId);
        params.putString("method", method);
        params.putString("path", path);
        params.putString("body", body);
        params.putString("auth", auth);
        event.sendEvent(PeerCastEvent.EVENT_REQUEST, params);
      }
    });
    this.discovery = new PeerCastDiscovery(reactContext, new PeerCastDiscovery.Callback() {
      @Override
      public void onBeacon(String deviceId, String name, int port, String ip) {
        WritableMap params = Arguments.createMap();
        params.putString("deviceId", deviceId);
        params.putString("name", name);
        params.putInt("port", port);
        params.putString("ip", ip);
        event.sendEvent(PeerCastEvent.EVENT_BEACON, params);
      }
    });
  }

  @Override
  public String getName() {
    return "PeerCastModule";
  }

  @ReactMethod
  public void addListener(String eventName) {
    listenerCount += 1;
  }

  @ReactMethod
  public void removeListeners(Integer count) {
    listenerCount -= count;
  }

  /** 设置本机身份（设备 ID、名称），供心跳广播携带 */
  @ReactMethod
  public void setIdentity(String deviceId, String name) {
    discovery.setIdentity(deviceId, name, server.getPort());
  }

  /** 启动常驻 HTTP 服务，返回 {ip, port, address} */
  @ReactMethod
  public void startServer(Promise promise) {
    try {
      int port = server.start();
      if (port < 0) {
        promise.reject("START_FAILED", "没有可用端口");
        return;
      }
      String ip = getLocalIp();
      if (ip == null) {
        promise.reject("NO_IP", "未连接到局域网");
        return;
      }
      WritableMap result = Arguments.createMap();
      result.putString("ip", ip);
      result.putInt("port", port);
      result.putString("address", "http://" + ip + ":" + port);
      promise.resolve(result);
    } catch (Exception e) {
      promise.reject("START_FAILED", e.getMessage());
    }
  }

  @ReactMethod
  public void stopServer(Promise promise) {
    server.stop();
    promise.resolve(null);
  }

  /** RN 处理完请求后回写响应 */
  @ReactMethod
  public void respond(String requestId, int status, String json) {
    server.respond(requestId, status, json);
  }

  /** 开启/停止广播本机心跳（= 可被发现） */
  @ReactMethod
  public void setBroadcastEnabled(boolean enabled) {
    if (enabled) discovery.startBroadcast();
    else discovery.stopBroadcast();
  }

  /** 开启/停止监听附近设备心跳（= 发现设备） */
  @ReactMethod
  public void setDiscoveryEnabled(boolean enabled) {
    if (enabled) discovery.startListen();
    else discovery.stopListen();
  }

  /** 获取本机局域网 IP（兼容 WiFi 与以太网） */
  @ReactMethod
  public void getLocalIp(Promise promise) {
    String ip = getLocalIp();
    if (ip == null) promise.reject("NO_IP", "未连接到局域网");
    else promise.resolve(ip);
  }

  private String getLocalIp() {
    try {
      WifiManager wifi = (WifiManager) reactContext.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
      if (wifi != null) {
        WifiInfo info = wifi.getConnectionInfo();
        int ip = info.getIpAddress();
        if (ip != 0) {
          String s = String.format(java.util.Locale.US, "%d.%d.%d.%d",
            (ip & 0xff), (ip >> 8 & 0xff), (ip >> 16 & 0xff), (ip >> 24 & 0xff));
          if (!"0.0.0.0".equals(s)) return s;
        }
      }
    } catch (Exception ignored) { }

    try {
      Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
      for (NetworkInterface ni : Collections.list(interfaces)) {
        if (!ni.isUp() || ni.isLoopback() || ni.isVirtual()) continue;
        Enumeration<java.net.InetAddress> addresses = ni.getInetAddresses();
        for (java.net.InetAddress addr : Collections.list(addresses)) {
          if (addr instanceof java.net.Inet4Address && !addr.isLoopbackAddress()) {
            String host = addr.getHostAddress();
            if (host != null && !host.startsWith("169.254")) return host;
          }
        }
      }
    } catch (Exception e) {
      Log.w(TAG, "遍历网卡异常：" + e.getMessage());
    }
    return null;
  }
}
