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
 * 卡片内容是一条 URI（scheme 由发起方约定），其中携带歌曲 id。
 * 本 Activity 只做一件事：解析出歌曲 id，转成应用内深链交给 MainActivity 播放，然后立即结束。
 */
public class NfcCardActivity extends Activity {
  private static final String TAG = "NfcCardActivity";
  // 同时兼容参数 JSON 中的 songmid / songMid 两种写法
  private static final Pattern SONG_ID_PATTERN = Pattern.compile("\"song(?:mid|Mid)\"\\s*:\\s*\"([^\"]+)\"");

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    try {
      Intent intent = getIntent();
      Uri data = intent == null ? null : intent.getData();
      String songId = data == null ? null : parseSongId(data.toString());
      if (songId == null || songId.isEmpty()) {
        Log.w(TAG, "NFC 卡片中未找到歌曲 id，原始内容：" + (data == null ? "" : data.toString()));
        finish();
        return;
      }
      Log.d(TAG, "NFC 卡片歌曲 id：" + songId);

      Intent mainIntent = new Intent(this, MainActivity.class);
      mainIntent.setAction(Intent.ACTION_VIEW);
      mainIntent.setData(Uri.parse("lxmusic://nfc/card/" + Uri.encode(songId)));
      // 复用 MainActivity 的 singleTask，避免重复压栈
      mainIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
      startActivity(mainIntent);
    } catch (Exception e) {
      Log.e(TAG, "处理 NFC 卡片失败", e);
    }
    finish();
  }

  /**
   * 从卡片 URI 中提取歌曲 id。URI 中的 JSON 可能被百分号编码，先解码再匹配。
   */
  private static String parseSongId(String raw) {
    if (raw == null) return null;
    String decoded = raw;
    try {
      decoded = URLDecoder.decode(raw, StandardCharsets.UTF_8.name());
    } catch (Exception ignored) {
      // 解码失败时按原始内容继续匹配
    }
    Matcher matcher = SONG_ID_PATTERN.matcher(decoded);
    if (matcher.find()) return matcher.group(1);
    return null;
  }
}
