package cn.toside.music.mobile.lanconfig;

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

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.NetworkInterface;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Enumeration;

/** 局域网配置模块：暴露给 JS 启动/停止服务、获取二维码地址 */
public class LanConfigModule extends ReactContextBaseJavaModule {
  private static final String TAG = "LanConfigModule";

  private final ReactApplicationContext reactContext;
  private final LanConfigEvent event;
  private final LanConfigServer server;

  private int listenerCount = 0;

  LanConfigModule(ReactApplicationContext reactContext) {
    super(reactContext);
    this.reactContext = reactContext;
    this.event = new LanConfigEvent(reactContext);
    this.server = new LanConfigServer(new LanConfigServer.Callback() {
      @Override
      public void onSourceScript(String script) {
        WritableMap params = Arguments.createMap();
        params.putString("script", script);
        event.sendEvent(LanConfigEvent.EVENT_SOURCE_SCRIPT, params);
      }

      @Override
      public void onSource(String url) {
        WritableMap params = Arguments.createMap();
        params.putString("url", url);
        event.sendEvent(LanConfigEvent.EVENT_SOURCE, params);
      }

      @Override
      public void onLxserver(String address, String token) {
        WritableMap params = Arguments.createMap();
        params.putString("address", address);
        params.putString("token", token);
        event.sendEvent(LanConfigEvent.EVENT_LXSERVER, params);
      }

      @Override
      public void onSearch(String keyword) {
        WritableMap params = Arguments.createMap();
        params.putString("keyword", keyword);
        event.sendEvent(LanConfigEvent.EVENT_SEARCH, params);
      }

      @Override
      public void onSync(String host, String code) {
        WritableMap params = Arguments.createMap();
        params.putString("host", host);
        params.putString("code", code);
        event.sendEvent(LanConfigEvent.EVENT_SYNC, params);
      }

      @Override
      public void onDislikeRules(String rules) {
        WritableMap params = Arguments.createMap();
        params.putString("rules", rules);
        event.sendEvent(LanConfigEvent.EVENT_DISLIKE_RULES, params);
      }

      @Override
      public boolean checkToken(String token) {
        // 一期不做配对，默认放行；二期在此接入配对码校验
        return true;
      }
    });
    // 让服务从 assets 读取配置网页
    this.server.setHtmlLoader(new LanConfigServer.HtmlLoader() {
      @Override
      public String load() {
        return readHtmlFromAssets();
      }
    });
  }

  @Override
  public String getName() {
    return "LanConfigModule";
  }

  @ReactMethod
  public void addListener(String eventName) {
    listenerCount += 1;
  }

  @ReactMethod
  public void removeListeners(Integer count) {
    listenerCount -= count;
  }

  /** 启动服务，返回带 IP 的完整地址，如 http://192.168.1.10:18921 */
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
      promise.resolve("http://" + ip + ":" + port);
    } catch (Exception e) {
      promise.reject("START_FAILED", e.getMessage());
    }
  }

  @ReactMethod
  public void stopServer(Promise promise) {
    server.stop();
    promise.resolve(null);
  }

  /** 获取本机局域网 IP（兼容 WiFi 与以太网） */
  private String getLocalIp() {
    // 先尝试 WiFi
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

    // 再遍历网卡（以太网 / 车机）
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

  private String readHtmlFromAssets() {
    try {
      InputStream in = reactContext.getAssets().open("lan_config.html");
      BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
      StringBuilder sb = new StringBuilder();
      String line;
      while ((line = reader.readLine()) != null) sb.append(line).append('\n');
      reader.close();
      return sb.toString();
    } catch (Exception e) {
      Log.e(TAG, "读取配置网页失败：" + e.getMessage());
      return "<h1>配置页面加载失败</h1>";
    }
  }
}
