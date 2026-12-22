package cn.toside.music.mobile.lanconfig;

import androidx.annotation.Nullable;

import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;

/** 局域网配置服务向 JS 发送事件 */
class LanConfigEvent {
  static final String EVENT_SOURCE_SCRIPT = "lan-config-source-script";
  static final String EVENT_SOURCE = "lan-config-source";
  static final String EVENT_LXSERVER = "lan-config-lxserver";
  static final String EVENT_SEARCH = "lan-config-search";
  static final String EVENT_SYNC = "lan-config-sync";
  static final String EVENT_DISLIKE_RULES = "lan-config-dislike-rules";

  private final ReactApplicationContext reactContext;

  LanConfigEvent(ReactApplicationContext reactContext) {
    this.reactContext = reactContext;
  }

  void sendEvent(String eventName, @Nullable WritableMap params) {
    reactContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
      .emit(eventName, params);
  }
}
