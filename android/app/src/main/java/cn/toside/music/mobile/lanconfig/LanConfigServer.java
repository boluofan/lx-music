package cn.toside.music.mobile.lanconfig;

import android.util.Log;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * 局域网配置服务的底层实现：纯 Java ServerSocket，零新增依赖。
 * 手机扫码打开配置网页，提交表单后由本服务接收，再通过回调交给 RN 层处理。
 */
class LanConfigServer {
  private static final String TAG = "LanConfigServer";
  private static final int BASE_PORT = 18921;
  private static final int MAX_PORT_TRY = 10;

  interface Callback {
    /** 收到音源脚本内容，交给 RN 直接导入 */
    void onSourceScript(String script);
    /** 收到音源脚本地址，交给 RN 拉取并导入 */
    void onSource(String url);
    /** 收到 lxserver 配置，交给 RN 保存 */
    void onLxserver(String address, String token);
    /** 收到搜索关键字，交给 RN 打开搜索页 */
    void onSearch(String keyword);
    /** 收到数据同步配置，交给 RN 保存并连接 */
    void onSync(String host, String code);
    /** 收到不喜欢规则，交给 RN 覆盖写入 */
    void onDislikeRules(String rules);
    /** token 校验钩子：默认放行，二期配对时在此校验 */
    boolean checkToken(String token);
  }

  /** 配置网页内容加载器，由 RN 层注入（从 assets 读取） */
  interface HtmlLoader {
    String load();
  }

  private final Callback callback;
  private HtmlLoader htmlLoader;
  private ServerSocket serverSocket;
  private Thread acceptThread;
  private volatile boolean running = false;
  private int port = 0;

  LanConfigServer(Callback callback) {
    this.callback = callback;
  }

  void setHtmlLoader(HtmlLoader htmlLoader) {
    this.htmlLoader = htmlLoader;
  }

  /** 启动服务，返回实际使用的端口；已启动则直接返回当前端口。失败返回 -1 */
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
    Log.i(TAG, "服务已停止");
  }

  boolean isRunning() {
    return running;
  }

  int getPort() {
    return port;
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
    }, "lan-config-accept");
    acceptThread.setDaemon(true);
    acceptThread.start();
  }

  private void handleClient(Socket client) {
    try {
      InputStream in = client.getInputStream();
      // 请求头是 ASCII，用逐字节读到 \r\n 的方式解析，避免字符流提前吞掉 body
      String requestLine = readLine(in);
      if (requestLine == null) { closeQuietly(client); return; }

      String[] parts = requestLine.split(" ");
      if (parts.length < 2) { closeQuietly(client); return; }
      String method = parts[0];
      String path = parts[1];
      if (path.contains("?")) path = path.substring(0, path.indexOf('?'));

      // 读取请求头，拿到 Content-Length，并收集 Authorization 头用于二期校验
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

      // body 必须按字节读取：Content-Length 是字节数，中文在 UTF-8 下占多字节，
      // 若用字符流按字节数读会导致读不满而阻塞超时，手机端表现为 Failed to fetch。
      String body = "";
      if (contentLength > 0 && contentLength < 10_000_000) {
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

      if ("GET".equals(method) && "/".equals(path)) {
        respondHtml(client);
      } else if ("POST".equals(method) && "/api/source-script".equals(path)) {
        if (!check(auth)) { respondJson(client, 403, "{\"ok\":false,\"msg\":\"forbidden\"}"); return; }
        String script = jsonString(body, "script");
        if (script == null || script.isEmpty()) { respondJson(client, 400, "{\"ok\":false,\"msg\":\"缺少脚本内容\"}"); return; }
        callback.onSourceScript(script);
        respondJson(client, 200, "{\"ok\":true}");
      } else if ("POST".equals(method) && "/api/source".equals(path)) {
        if (!check(auth)) { respondJson(client, 403, "{\"ok\":false,\"msg\":\"forbidden\"}"); return; }
        String url = jsonString(body, "url");
        if (url == null || url.isEmpty()) { respondJson(client, 400, "{\"ok\":false,\"msg\":\"缺少 url\"}"); return; }
        callback.onSource(url);
        respondJson(client, 200, "{\"ok\":true}");
      } else if ("POST".equals(method) && "/api/lxserver".equals(path)) {
        if (!check(auth)) { respondJson(client, 403, "{\"ok\":false,\"msg\":\"forbidden\"}"); return; }
        String address = jsonString(body, "address");
        String token = jsonString(body, "token");
        if (address == null || token == null) { respondJson(client, 400, "{\"ok\":false,\"msg\":\"参数不完整\"}"); return; }
        callback.onLxserver(address, token);
        respondJson(client, 200, "{\"ok\":true}");
      } else if ("POST".equals(method) && "/api/search".equals(path)) {
        if (!check(auth)) { respondJson(client, 403, "{\"ok\":false,\"msg\":\"forbidden\"}"); return; }
        String keyword = jsonString(body, "keyword");
        if (keyword == null || keyword.isEmpty()) { respondJson(client, 400, "{\"ok\":false,\"msg\":\"缺少关键字\"}"); return; }
        callback.onSearch(keyword);
        respondJson(client, 200, "{\"ok\":true}");
      } else if ("POST".equals(method) && "/api/sync".equals(path)) {
        if (!check(auth)) { respondJson(client, 403, "{\"ok\":false,\"msg\":\"forbidden\"}"); return; }
        String host = jsonString(body, "host");
        String code = jsonString(body, "code");
        if (host == null || host.isEmpty()) { respondJson(client, 400, "{\"ok\":false,\"msg\":\"缺少同步服务网址\"}"); return; }
        if (code == null) code = "";
        callback.onSync(host, code);
        respondJson(client, 200, "{\"ok\":true}");
      } else if ("POST".equals(method) && "/api/dislike-rules".equals(path)) {
        if (!check(auth)) { respondJson(client, 403, "{\"ok\":false,\"msg\":\"forbidden\"}"); return; }
        String rules = jsonString(body, "rules");
        if (rules == null) { respondJson(client, 400, "{\"ok\":false,\"msg\":\"缺少规则内容\"}"); return; }
        callback.onDislikeRules(rules);
        respondJson(client, 200, "{\"ok\":true}");
      } else {
        respondJson(client, 404, "{\"ok\":false,\"msg\":\"not found\"}");
      }
    } catch (Exception e) {
      Log.w(TAG, "处理请求异常：" + e.getMessage());
    } finally {
      closeQuietly(client);
    }
  }

  /** 按字节读取一行（ascii），遇到 \r\n 或 \n 结束，返回 null 表示流结束 */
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

  private boolean check(String auth) {
    return callback.checkToken(auth);
  }

  private void respondHtml(Socket client) throws Exception {
    String html = loadHtml();
    byte[] bytes = html.getBytes(StandardCharsets.UTF_8);
    OutputStream out = client.getOutputStream();
    String header = "HTTP/1.1 200 OK\r\n"
      + "Content-Type: text/html; charset=utf-8\r\n"
      + "Content-Length: " + bytes.length + "\r\n"
      + "Cache-Control: no-store\r\n"
      + "Connection: close\r\n\r\n";
    out.write(header.getBytes(StandardCharsets.US_ASCII));
    out.write(bytes);
    out.flush();
  }

  private void respondJson(Socket client, int code, String json) throws Exception {
    byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
    String reason = code == 200 ? "OK" : (code == 403 ? "Forbidden" : (code == 404 ? "Not Found" : "Bad Request"));
    OutputStream out = client.getOutputStream();
    String header = "HTTP/1.1 " + code + " " + reason + "\r\n"
      + "Content-Type: application/json; charset=utf-8\r\n"
      + "Content-Length: " + bytes.length + "\r\n"
      + "Connection: close\r\n\r\n";
    out.write(header.getBytes(StandardCharsets.US_ASCII));
    out.write(bytes);
    out.flush();
  }

  private String loadHtml() {
    if (htmlLoader == null) return "<h1>配置页面加载失败</h1>";
    return htmlLoader.load();
  }

  /** 极简 JSON 字符串取值，只处理本服务需要的扁平结构 */
  private static String jsonString(String json, String key) {
    if (json == null) return null;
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
      } else {
        sb.append(c);
      }
    }
    return sb.toString();
  }

  private static void closeQuietly(Socket socket) {
    try { if (socket != null && !socket.isClosed()) socket.close(); } catch (Exception ignored) { }
  }
}
