import { memo, useCallback, useState } from 'react'
import { TouchableOpacity } from 'react-native'
import IconMaterialIcons from 'react-native-vector-icons/MaterialIcons'
import { useI18n } from '@/lang'
import { useTheme } from '@/store/theme/hook'
import { scaleSizeW } from '@/utils/pixelRatio'
import { toast } from '@/utils/tools'
import { getActivePeer } from './session'
import { enterPeerCastRemote, exitPeerCastRemote } from './remote'
import { usePeerCastRemoteActive } from './remoteFlag'

/** 播放页设备投送开关：打开连接设置页勾选的设备并用播放页按钮控制 A，关闭恢复本地播放 */
export default memo(({ size = 22 }: { size?: number, position?: 'left' | 'bottom' }) => {
  const theme = useTheme()
  const t = useI18n()
  const remoteActive = usePeerCastRemoteActive()
  const [connecting, setConnecting] = useState(false)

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
