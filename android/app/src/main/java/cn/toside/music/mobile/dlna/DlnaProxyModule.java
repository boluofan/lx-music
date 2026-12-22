package cn.toside.music.mobile.dlna;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.util.Log;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.ReadableMapKeySetIterator;
import com.facebook.react.bridge.ReadableType;
import com.facebook.react.bridge.ReactMethod;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** 本地媒体中转模块：把手机端可访问的音频地址转成局域网渲染器可访问的 HTTP 地址 */
public class DlnaProxyModule extends ReactContextBaseJavaModule {
  private static final String TAG = "DlnaProxyModule";
  private static final String DEFAULT_USER_AGENT = "Mozilla/5.0 (Linux; Android) AppleWebKit/537.36 Chrome/79 Mobile Safari/537.36";
  private static final int BUFFER_SIZE = 16 * 1024;

  private final ReactApplicationContext reactContext;
  private final ExecutorService executor = Executors.newCachedThreadPool();
  private final Map<String, String> requestHeaders = new ConcurrentHashMap<>();

  private volatile ServerSocket serverSocket;
  private volatile boolean running = false;
  private volatile String token = "";
  private volatile String sourceUrl = "";
  private volatile String userAgent = DEFAULT_USER_AGENT;
  private volatile String contentType = "";

  DlnaProxyModule(ReactApplicationContext reactContext) {
    super(reactContext);
    this.reactContext = reactContext;
  }

  @Override
  public String getName() {
    return "DlnaProxyModule";
  }

  /** 启动中转服务，返回渲染器可访问的局域网地址 */
  @ReactMethod
  public void start(String url, ReadableMap options, Promise promise) {
    executor.execute(() -> {
      stopInternal();
      if (url == null || !url.matches("(?i)^https?://.+")) {
        promise.reject("INVALID_URL", "仅支持 HTTP 或 HTTPS 音频地址");
        return;
      }
      String host = getLocalIpAddress();
      if (host == null) {
        promise.reject("NO_NETWORK", "未找到可用的局域网地址");
        return;
      }

      try {
        sourceUrl = url;
        applyOptions(options);
        token = UUID.randomUUID().toString().replace("-", "");
        ServerSocket socket = new ServerSocket(0, 64, InetAddress.getByName("0.0.0.0"));
        serverSocket = socket;
        running = true;
        String proxyUrl = "http://" + host + ":" + socket.getLocalPort() + "/media/" + token;
        promise.resolve(proxyUrl);
        acceptLoop(socket);
      } catch (Exception e) {
        Log.w(TAG, "启动媒体中转失败：" + e.getMessage());
        promise.reject("PROXY_START_FAILED", String.valueOf(e.getMessage()));
      }
    });
  }

  /** 停止中转服务，断开正在拉取的流 */
  @ReactMethod
  public void stop() {
    executor.execute(this::stopInternal);
  }

  private void stopInternal() {
    running = false;
    ServerSocket socket = serverSocket;
    serverSocket = null;
    token = "";
    sourceUrl = "";
    requestHeaders.clear();
    if (socket != null) {
      try {
        socket.close();
      } catch (IOException ignored) {
        // 关闭失败不影响状态复位
      }
    }
  }

  private void acceptLoop(ServerSocket socket) {
    while (running && !socket.isClosed()) {
      try {
        Socket client = socket.accept();
        executor.execute(() -> handleClient(client));
      } catch (SocketException e) {
        if (running) Log.w(TAG, "接受中转连接失败：" + e.getMessage());
        break;
      } catch (IOException e) {
        if (running) Log.w(TAG, "接受中转连接失败：" + e.getMessage());
      }
    }
  }

  private void handleClient(Socket client) {
    try {
      client.setSoTimeout(10000);
      BufferedReader reader = new BufferedReader(new InputStreamReader(client.getInputStream(), StandardCharsets.ISO_8859_1));
      String requestLine = reader.readLine();
      if (requestLine == null || requestLine.trim().isEmpty()) return;
      String[] parts = requestLine.split(" ");
      if (parts.length < 2) return;
      String method = parts[0].toUpperCase(Locale.US);
      String target = parts[1];

      Map<String, String> headers = new LinkedHashMap<>();
      String line;
      while ((line = reader.readLine()) != null && !line.isEmpty()) {
        int index = line.indexOf(':');
        if (index < 0) continue;
        String key = line.substring(0, index).trim().toLowerCase(Locale.US);
        headers.putIfAbsent(key, line.substring(index + 1).trim());
      }

      if ((!method.equals("GET") && !method.equals("HEAD")) || !target.equals("/media/" + token)) {
        writeError(client, 404, "Not Found");
        return;
      }

      forward(client, method, headers.get("range"));
    } catch (Exception e) {
      try {
        writeError(client, 502, "Bad Gateway");
      } catch (Exception ignored) {
        // 连接已断开时不再重复写错误响应
      }
    } finally {
      try {
        client.close();
      } catch (IOException ignored) {
        // 关闭失败不影响下一次请求
      }
    }
  }

  private void forward(Socket client, String method, String range) throws IOException {
    HttpURLConnection connection = null;
    try {
      connection = (HttpURLConnection) new URL(sourceUrl).openConnection();
      connection.setRequestMethod(method);
      connection.setInstanceFollowRedirects(true);
      connection.setConnectTimeout(10000);
      connection.setReadTimeout(20000);
      connection.setRequestProperty("Accept-Encoding", "identity");
      connection.setRequestProperty("User-Agent", userAgent);
      for (Map.Entry<String, String> entry : requestHeaders.entrySet()) {
        connection.setRequestProperty(entry.getKey(), entry.getValue());
      }
      if (range != null && !range.isEmpty()) connection.setRequestProperty("Range", sanitizeHeaderValue(range));

      int status = connection.getResponseCode();
      if (status < 200 || status >= 300) {
        writeError(client, 502, "Bad Gateway");
        return;
      }

      Map<String, String> responseHeaders = new LinkedHashMap<>();
      String type = contentType.isEmpty() ? connection.getContentType() : contentType;
      responseHeaders.put("Content-Type", type == null || type.isEmpty() ? "application/octet-stream" : type);
      String length = connection.getHeaderField("Content-Length");
      if (length != null && !length.isEmpty()) responseHeaders.put("Content-Length", sanitizeHeaderValue(length));
      String contentRange = connection.getHeaderField("Content-Range");
      if (contentRange != null && !contentRange.isEmpty()) responseHeaders.put("Content-Range", sanitizeHeaderValue(contentRange));
      responseHeaders.put("Accept-Ranges", "bytes");
      responseHeaders.put("Cache-Control", "no-store");
      writeHeaders(client, status, connection.getResponseMessage(), responseHeaders);

      if (method.equals("HEAD")) return;
      InputStream input = connection.getInputStream();
      OutputStream output = client.getOutputStream();
      byte[] buffer = new byte[BUFFER_SIZE];
      int count;
      while (running && (count = input.read(buffer)) != -1) {
        output.write(buffer, 0, count);
      }
      output.flush();
    } finally {
      if (connection != null) connection.disconnect();
    }
  }

  private void applyOptions(ReadableMap options) {
    userAgent = DEFAULT_USER_AGENT;
    contentType = "";
    requestHeaders.clear();
    if (options == null) return;

    if (options.hasKey("userAgent") && options.getType("userAgent") == ReadableType.String) {
      String value = options.getString("userAgent");
      if (value != null && !value.trim().isEmpty()) userAgent = sanitizeHeaderValue(value);
    }
    if (options.hasKey("contentType") && options.getType("contentType") == ReadableType.String) {
      String value = options.getString("contentType");
      if (value != null) contentType = sanitizeHeaderValue(value);
    }
    if (options.hasKey("headers") && options.getType("headers") == ReadableType.Map) {
      ReadableMap headers = options.getMap("headers");
      if (headers == null) return;
      ReadableMapKeySetIterator iterator = headers.keySetIterator();
      while (iterator.hasNextKey()) {
        String key = iterator.nextKey();
        if (headers.getType(key) != ReadableType.String) continue;
        String lower = key.toLowerCase(Locale.US);
        if (lower.equals("host") || lower.equals("connection") || lower.equals("range") || lower.equals("accept-encoding")) continue;
        String value = headers.getString(key);
        if (value != null) requestHeaders.put(key, sanitizeHeaderValue(value));
      }
    }
  }

  private String sanitizeHeaderValue(String value) {
    return value.replace("\r", "").replace("\n", "");
  }

  private String getLocalIpAddress() {
    WifiManager wifi = (WifiManager) reactContext.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
    if (wifi != null) {
      int address = wifi.getConnectionInfo().getIpAddress();
      if (address != 0) {
        byte[] bytes = new byte[] {
          (byte) (address & 0xff),
          (byte) ((address >> 8) & 0xff),
          (byte) ((address >> 16) & 0xff),
          (byte) ((address >> 24) & 0xff)
        };
        try {
          return InetAddress.getByAddress(bytes).getHostAddress();
        } catch (Exception ignored) {
          // 继续尝试枚举网卡地址
        }
      }
    }
    try {
      Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
      while (interfaces != null && interfaces.hasMoreElements()) {
        NetworkInterface networkInterface = interfaces.nextElement();
        if (!networkInterface.isUp() || networkInterface.isLoopback() || networkInterface.isVirtual()) continue;
        Enumeration<InetAddress> addresses = networkInterface.getInetAddresses();
        while (addresses.hasMoreElements()) {
          InetAddress address = addresses.nextElement();
          if (address instanceof Inet4Address && !address.isLoopbackAddress() && !address.isLinkLocalAddress()) {
            return address.getHostAddress();
          }
        }
      }
    } catch (Exception ignored) {
      // 下面统一返回空值
    }
    return null;
  }

  private void writeHeaders(Socket client, int status, String message, Map<String, String> headers) throws IOException {
    StringBuilder builder = new StringBuilder();
    builder.append("HTTP/1.1 ").append(status).append(' ').append(reason(status, message)).append("\r\n");
    for (Map.Entry<String, String> entry : headers.entrySet()) {
      builder.append(entry.getKey()).append(": ").append(entry.getValue()).append("\r\n");
    }
    builder.append("Connection: close\r\n\r\n");
    client.getOutputStream().write(builder.toString().getBytes(StandardCharsets.ISO_8859_1));
    client.getOutputStream().flush();
  }

  private void writeError(Socket client, int status, String message) throws IOException {
    byte[] body = message.getBytes(StandardCharsets.UTF_8);
    Map<String, String> headers = new LinkedHashMap<>();
    headers.put("Content-Type", "text/plain; charset=utf-8");
    headers.put("Content-Length", String.valueOf(body.length));
    writeHeaders(client, status, message, headers);
    client.getOutputStream().write(body);
    client.getOutputStream().flush();
  }

  private String reason(int status, String message) {
    if (message != null && !message.trim().isEmpty()) return sanitizeHeaderValue(message);
    switch (status) {
      case 200:
        return "OK";
      case 206:
        return "Partial Content";
      case 404:
        return "Not Found";
      case 416:
        return "Range Not Satisfiable";
      default:
        return "Bad Gateway";
    }
  }
}
