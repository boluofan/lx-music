package cn.toside.music.mobile.nfc;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import cn.toside.music.mobile.MainActivity;

/**
 * 接收外部音源 NFC 音乐卡的入口 Activity。
 * 卡片内容是一条 URI，不同音源的卡片格式不同：
 * - tx 卡片：qqmusic://qq.com/media/playSonglist?p={"song":[{"songmid":"xxx"}]}
 * - wy 卡片：orpheus://song/<数字id>（单曲）、orpheus://playlist/<数字id>（歌单）、
 *   orpheus://artist/<数字id>（歌手详情）
 * - kg 卡片：kugou://play?songid=<id>、kugou://play/<id>，
 *   或 kugou://start.weixin?{"jsonStr":{"hash":"<32位hash>"}}（参数藏在 JSON 里）
 * 本 Activity 解析出来源、卡片类型与 id，转成应用内深链交给 MainActivity 处理，然后立即结束。
 */
public class NfcCardActivity extends Activity {
  private static final String TAG = "NfcCardActivity";
  // tx 卡片参数 JSON 中的 songmid / songMid 两种写法
  private static final Pattern TX_SONG_ID_PATTERN = Pattern.compile("\"song(?:mid|Mid)\"\\s*:\\s*\"([^\"]+)\"");
  // wy 卡片路径中的数字歌曲 id：/song/<id>
  private static final Pattern WY_SONG_ID_PATTERN = Pattern.compile("/song/(\\d+)");
  // wy 歌单卡片路径中的数字歌单 id：/playlist/<id>
  private static final Pattern WY_PLAYLIST_ID_PATTERN = Pattern.compile("/playlist/(\\d+)");
  // wy 歌手卡片路径中的数字歌手 id：/artist/<id>
  private static final Pattern WY_ARTIST_ID_PATTERN = Pattern.compile("/artist/(\\d+)");
  // kg 卡片路径中的歌曲 id：/play/<id> 或 /song/<id>
  private static final Pattern KG_PATH_ID_PATTERN = Pattern.compile("/(?:play|song)/([^/?#]+)");
  // kg 卡片参数中的歌曲 id，兼容 songid 后缺少等号的老写法
  private static final Pattern KG_QUERY_ID_PATTERN = Pattern.compile("(?i)songid=?([^&#]+)");
  // kg 卡片参数 JSON 中的 hash：{"jsonStr":{"hash":"<32位hash>"}}
  private static final Pattern KG_JSON_HASH_PATTERN = Pattern.compile("\"hash\"\\s*:\\s*\"([0-9a-fA-F]{32})\"");

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    try {
      Intent intent = getIntent();
      Uri data = intent == null ? null : intent.getData();
      if (data == null) {
        Log.w(TAG, "NFC 卡片中没有 URI");
        finish();
        return;
      }
      String scheme = data.getScheme();
      String source = null;
      String songId = null;
      // 卡片类型：song（默认，单曲播放）/ playlist（歌单播放）/ artist（歌手详情页）
      String cardType = "song";
      if ("qqmusic".equalsIgnoreCase(scheme)) {
        source = "tx";
        songId = parseTxSongId(data.toString());
      } else if ("orpheus".equalsIgnoreCase(scheme)) {
        source = "wy";
        // 依次匹配歌单 /playlist、歌手 /artist，最后是单曲 /song
        Matcher playlistMatcher = WY_PLAYLIST_ID_PATTERN.matcher(data.toString());
        Matcher artistMatcher = WY_ARTIST_ID_PATTERN.matcher(data.toString());
        if (playlistMatcher.find()) {
          songId = playlistMatcher.group(1);
          cardType = "playlist";
        } else if (artistMatcher.find()) {
          songId = artistMatcher.group(1);
          cardType = "artist";
        } else {
          songId = parseWySongId(data.toString());
        }
      } else if ("kugou".equalsIgnoreCase(scheme) || "kugouURL".equalsIgnoreCase(scheme)) {
        source = "kg";
        songId = parseKgSongId(data);
      }
      if (songId == null || songId.isEmpty()) {
        Log.w(TAG, "NFC 卡片中未找到歌曲 id，原始内容：" + data.toString());
        finish();
        return;
      }
      Log.d(TAG, "NFC 卡片" + cardType + "：" + source + " / " + songId);

      Intent mainIntent = new Intent(this, MainActivity.class);
      mainIntent.setAction(Intent.ACTION_VIEW);
      // 深链带上来源与类型：
      // 单曲 lxmusic://nfc/card/<source>/<id>
      // 歌单 lxmusic://nfc/card/<source>/playlist/<id>
      // 歌手 lxmusic://nfc/card/<source>/artist/<id>
      String typePath = "song".equals(cardType) ? "" : "/" + cardType;
      String deepLink = "lxmusic://nfc/card/" + source + typePath + "/" + Uri.encode(songId);
      mainIntent.setData(Uri.parse(deepLink));
      // 复用 MainActivity 的 singleTask，避免重复压栈
      mainIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
      startActivity(mainIntent);
    } catch (Exception e) {
      Log.e(TAG, "处理 NFC 卡片失败", e);
    }
    finish();
  }

  /**
   * 从 tx 卡片 URI 中提取歌曲 id，参数 JSON 可能被百分号编码，先解码再匹配。
   */
  private static String parseTxSongId(String raw) {
    if (raw == null) return null;
    String decoded = raw;
    try {
      decoded = URLDecoder.decode(raw, StandardCharsets.UTF_8.name());
    } catch (Exception ignored) {
      // 解码失败时按原始内容继续匹配
    }
    Matcher matcher = TX_SONG_ID_PATTERN.matcher(decoded);
    if (matcher.find()) return matcher.group(1);
    return null;
  }

  /**
   * 从 wy 卡片 URI 中提取数字歌曲 id。
   */
  private static String parseWySongId(String raw) {
    if (raw == null) return null;
    Matcher matcher = WY_SONG_ID_PATTERN.matcher(raw);
    if (matcher.find()) return matcher.group(1);
    return null;
  }

  /**
   * 从 kg 卡片 URI 中提取歌曲 id，兼容参数式与路径式写法。
   */
  private static String parseKgSongId(Uri data) {
    String raw = data.toString();
    // 参数 JSON 可能被百分号编码，先解码再提取其中的 hash
    String decoded = raw;
    try {
      decoded = URLDecoder.decode(raw, StandardCharsets.UTF_8.name());
    } catch (Exception ignored) {
      // 解码失败时按原始内容继续匹配
    }
    Matcher hashMatcher = KG_JSON_HASH_PATTERN.matcher(decoded);
    if (hashMatcher.find()) return hashMatcher.group(1);

    String[] keys = { "songid", "songId", "hash", "id", "mixsongid" };
    for (String key : keys) {
      String value = data.getQueryParameter(key);
      if (value != null && !value.isEmpty()) return value;
    }
    Matcher matcher = KG_QUERY_ID_PATTERN.matcher(raw);
    if (matcher.find()) return matcher.group(1);
    matcher = KG_PATH_ID_PATTERN.matcher(raw);
    if (matcher.find()) return matcher.group(1);
    return null;
  }
}
