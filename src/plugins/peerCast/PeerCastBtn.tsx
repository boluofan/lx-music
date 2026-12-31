import { memo, useCallback, useEffect, useState } from 'react'
import { TouchableOpacity } from 'react-native'
import IconMaterialIcons from 'react-native-vector-icons/MaterialIcons'
import { useI18n } from '@/lang'
import { useTheme } from '@/store/theme/hook'
import { scaleSizeW } from '@/utils/pixelRatio'
import { toast } from '@/utils/tools'
import { getActivePeer, useActivePeer } from './session'
import { getPeerLinkState, startPeerLinkMonitor, usePeerLinks } from './connection'
import { enterPeerCastRemote, exitPeerCastRemote } from './remote'
import { usePeerCastRemoteActive } from './remoteFlag'

/** 播放页设备投送开关：打开连接设置页勾选的设备并用播放页按钮控制 A，关闭恢复本地播放 */
export default memo(({ size = 22 }: { size?: number, position?: 'left' | 'bottom' }) => {
  const theme = useTheme()
  const t = useI18n()
  const remoteActive = usePeerCastRemoteActive()
  const peer = useActivePeer()
  // 订阅已配对设备的在线状态变化，目标设备上线/掉线时按钮实时出现/隐藏
  usePeerLinks()
  const [connecting, setConnecting] = useState(false)

  // 按需展示：仅当已处于投送遥控，或已配对并勾选的目标设备在线时才渲染按钮
  const visible = remoteActive || (peer != null && getPeerLinkState(peer.deviceId) === 'online')

  // 挂载期间持续探测已配对设备在线状态（与设置页同一套心跳检测）
  useEffect(() => startPeerLinkMonitor(), [])

  const handleToggle = useCallback(async() => {
    if (connecting) return
    if (remoteActive) {
      exitPeerCastRemote()
      toast(t('peer_cast_remote_off'))
      return
    }
    const peer = getActivePeer()
    if (!peer) {
      toast(t('peer_cast_no_target'), 'long')
      return
    }
    setConnecting(true)
    try {
      await enterPeerCastRemote(peer)
      toast(t('peer_cast_remote_on', { name: peer.name }))
    } catch (err: any) {
      toast(t('peer_cast_remote_failed', { message: err?.message ?? '' }), 'long')
    } finally {
      setConnecting(false)
    }
  }, [connecting, remoteActive, t])

  if (!visible) return null

  return (
    <TouchableOpacity
      activeOpacity={0.5}
      onPress={() => { void handleToggle() }}
      style={{ justifyContent: 'center', alignItems: 'center', padding: 4 }}
    >
      {/* 与 DLNA 投屏按钮保持一致：图标形状不随状态变化，仅用颜色区分激活态 */}
      <IconMaterialIcons
        name="devices"
        size={scaleSizeW(size)}
        color={remoteActive ? theme['c-primary-font-active'] : theme['c-font-label']}
      />
    </TouchableOpacity>
  )
})
