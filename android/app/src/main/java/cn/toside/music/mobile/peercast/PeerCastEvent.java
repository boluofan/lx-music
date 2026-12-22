package cn.toside.music.mobile.peercast;

import androidx.annotation.Nullable;

import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;

/** 设备投送服务向 JS 发送事件 */
class PeerCastEvent {
  static final String EVENT_REQUEST = "peer-cast-request";
  static final String EVENT_BEACON = "peer-cast-beacon";

  private final ReactApplicationContext reactContext;

  PeerCastEvent(ReactApplicationContext reactContext) {
    this.reactContext = reactContext;
  }

  void sendEvent(String eventName, @Nullable WritableMap params) {
    reactContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
      .emit(eventName, params);
  }
}
