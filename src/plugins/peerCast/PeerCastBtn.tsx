import { memo, useRef } from 'react'
import { TouchableOpacity } from 'react-native'
import IconMaterialIcons from 'react-native-vector-icons/MaterialIcons'
import { useTheme } from '@/store/theme/hook'
import { scaleSizeW } from '@/utils/pixelRatio'
import PeerCastModal, { type PeerCastModalType } from './PeerCastModal'
import { useActivePeer } from './session'

/** 播放页设备投送按钮：打开控制端面板发现附近设备、投送当前歌曲并遥控 */
export default memo(({ size = 22, position = 'left' }: { size?: number, position?: 'left' | 'bottom' }) => {
  const modalRef = useRef<PeerCastModalType>(null)
  const activePeer = useActivePeer()
  const theme = useTheme()

  return (
    <>
      <TouchableOpacity
        activeOpacity={0.5}
        onPress={() => { modalRef.current?.show() }}
        style={{ justifyContent: 'center', alignItems: 'center', padding: 4 }}
      >
        <IconMaterialIcons
          name="devices"
          size={scaleSizeW(size)}
          color={activePeer ? theme['c-primary'] : theme['c-font-label']}
        />
      </TouchableOpacity>
      <PeerCastModal ref={modalRef} position={position} />
    </>
  )
})
