package cn.toside.music.mobile.peercast;

import android.util.Log;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 设备投送常驻 HTTP 服务：纯 Java ServerSocket，零新增依赖。
 * 收到请求后通过回调把请求交给 RN 处理，RN 处理完再调用 respond() 回写响应，
 * 因此配对校验、播放调度等业务逻辑全部留在 JS 层，便于复用现有播放核心。
 */
class PeerCastServer {
  private static final String TAG = "PeerCastServer";
  private static final int BASE_PORT = 18931;
  private static final int MAX_PORT_TRY = 10;
  private static final long RESPONSE_TIMEOUT_MS = 15000;

  interface Callback {
    /** 收到请求，交给 RN 处理；RN 须调用 respond(requestId, status, json) 回写 */
    void onRequest(String requestId, String method, String path, String body, String auth);
  }

  /** 等待 RN 回写的响应槽 */
  private static class ResponseSlot {
    final Object lock = new Object();
    int status = 504;
    String body = "{\"ok\":false,\"msg\":\"timeout\"}";
    boolean done = false;
  }

  private final Callback callback;
  private final Map<String, ResponseSlot> slots = new ConcurrentHashMap<>();
  private ServerSocket serverSocket;
  private Thread acceptThread;
  private volatile boolean running = false;
  private int port = 0;

  PeerCastServer(Callback callback) {
    this.callback = callback;
  }

  /** 启动服务，返回实际端口；已启动则直接返回当前端口，失败返回 -1 */
  synchronized int start() {
    if (running && port > 0) return port;
    for (int p = BASE_PORT; p < BASE_PORT + MAX_PORT_TRY; p++) {
      try {
        ServerSocket socket = new ServerSocket();
        socket.setReuseAddress(true);
        socket.bind(new InetSocketAddress("0.0.0.0", p));
        this.serverSocket = socket;
        this.port = p;
        this.running = true;
        startAcceptLoop();
        Log.i(TAG, "服务已启动，端口=" + p);
        return p;
      } catch (Exception e) {
        Log.w(TAG, "端口 " + p + " 被占用，尝试下一个");
      }
    }
    return -1;
  }

  synchronized void stop() {
    running = false;
    try {
      if (serverSocket != null && !serverSocket.isClosed()) serverSocket.close();
    } catch (Exception e) {
      Log.w(TAG, "关闭服务异常：" + e.getMessage());
    }
    serverSocket = null;
    port = 0;
    // 唤醒所有还在等待 RN 响应的请求，避免线程挂起
    for (ResponseSlot slot : slots.values()) {
      synchronized (slot.lock) {
        slot.done = true;
        slot.lock.notifyAll();
      }
    }
    slots.clear();
    Log.i(TAG, "服务已停止");
  }

  int getPort() {
    return port;
  }

  /** RN 处理完请求后回写响应 */
  void respond(String requestId, int status, String json) {
    ResponseSlot slot = slots.get(requestId);
    if (slot == null) return;
    synchronized (slot.lock) {
      slot.status = status;
      slot.body = json == null ? "{}" : json;
      slot.done = true;
      slot.lock.notifyAll();
    }
  }

  private void startAcceptLoop() {
    acceptThread = new Thread(new Runnable() {
      @Override
      public void run() {
        while (running) {
          try {
            final Socket client = serverSocket.accept();
            client.setSoTimeout(10000);
            new Thread(new Runnable() {
              @Override
              public void run() {
                handleClient(client);
              }
            }).start();
          } catch (Exception e) {
            if (running) Log.w(TAG, "accept 异常：" + e.getMessage());
          }
        }
      }
    }, "peercast-accept");
    acceptThread.setDaemon(true);
    acceptThread.start();
  }

  private void handleClient(Socket client) {
    String requestId = null;
    try {
      InputStream in = client.getInputStream();
      String requestLine = readLine(in);
      if (requestLine == null) { closeQuietly(client); return; }

      String[] parts = requestLine.split(" ");
      if (parts.length < 2) { closeQuietly(client); return; }
      String method = parts[0];
      String path = parts[1];
      if (path.contains("?")) path = path.substring(0, path.indexOf('?'));

      int contentLength = 0;
      String auth = "";
      String line;
      while ((line = readLine(in)) != null && !line.isEmpty()) {
        String lower = line.toLowerCase(Locale.US);
        if (lower.startsWith("content-length:")) {
          try { contentLength = Integer.parseInt(line.substring(15).trim()); } catch (Exception ignored) { }
        } else if (lower.startsWith("authorization:")) {
          auth = line.substring(14).trim();
        }
      }

      // body 按字节读取，中文在 UTF-8 下占多字节，避免读不满导致阻塞
      String body = "";
      if (contentLength > 0 && contentLength < 40_000_000) {
        ByteArrayOutputStream bos = new ByteArrayOutputStream(contentLength);
        byte[] buf = new byte[4096];
        int remaining = contentLength;
        while (remaining > 0) {
          int n = in.read(buf, 0, Math.min(buf.length, remaining));
          if (n < 0) break;
          bos.write(buf, 0, n);
          remaining -= n;
        }
        body = new String(bos.toByteArray(), StandardCharsets.UTF_8);
      }

      requestId = UUID.randomUUID().toString();
      ResponseSlot slot = new ResponseSlot();
      slots.put(requestId, slot);
      try {
        callback.onRequest(requestId, method, path, body, auth);
        synchronized (slot.lock) {
          long deadline = System.currentTimeMillis() + RESPONSE_TIMEOUT_MS;
          while (!slot.done) {
            long left = deadline - System.currentTimeMillis();
            if (left <= 0) break;
            slot.lock.wait(left);
          }
        }
        respondJson(client, slot.status, slot.body);
      } finally {
        slots.remove(requestId);
      }
    } catch (Exception e) {
      Log.w(TAG, "处理请求异常：" + e.getMessage());
    } finally {
      closeQuietly(client);
    }
  }

  private static String readLine(InputStream in) throws Exception {
    ByteArrayOutputStream bos = new ByteArrayOutputStream(128);
    int b;
    while ((b = in.read()) != -1) {
      if (b == '\n') break;
      if (b != '\r') bos.write(b);
    }
    if (b == -1 && bos.size() == 0) return null;
    return new String(bos.toByteArray(), StandardCharsets.US_ASCII);
  }

  private void respondJson(Socket client, int code, String json) throws Exception {
    byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
    String reason = code == 200 ? "OK" : (code == 401 ? "Unauthorized" : (code == 403 ? "Forbidden" : (code == 404 ? "Not Found" : "Error")));
    OutputStream out = client.getOutputStream();
    String header = "HTTP/1.1 " + code + " " + reason + "\r\n"
      + "Content-Type: application/json; charset=utf-8\r\n"
      + "Content-Length: " + bytes.length + "\r\n"
      + "Cache-Control: no-store\r\n"
      + "Connection: close\r\n\r\n";
    out.write(header.getBytes(StandardCharsets.US_ASCII));
    out.write(bytes);
    out.flush();
  }

  private static void closeQuietly(Socket socket) {
    try { if (socket != null && !socket.isClosed()) socket.close(); } catch (Exception ignored) { }
  }
}
