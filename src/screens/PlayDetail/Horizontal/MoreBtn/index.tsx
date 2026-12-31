import { createStyle } from '@/utils/tools'
import { View } from 'react-native'
import PlayModeBtn from './PlayModeBtn'
import MusicAddBtn from './MusicAddBtn'
import TimeoutExitBtn from './TimeoutExitBtn'
import DlnaBtn from './DlnaBtn'
import PeerCastBtn from '@/plugins/peerCast/PeerCastBtn'
import { BTN_ICON_SIZE } from './Btn'

export default () => {
  return (
    <View style={styles.container}>
      <TimeoutExitBtn />
      <MusicAddBtn />
      <PlayModeBtn />
      <DlnaBtn />
      {/* 显式传入同排按钮的图标尺寸，保证与 DLNA 等按钮大小一致 */}
      <PeerCastBtn size={BTN_ICON_SIZE} position="left" />
    </View>
  )
}


const styles = createStyle({
  container: {
    flexShrink: 0,
    flexGrow: 0,
    flexDirection: 'column',
    alignItems: 'center',
    // backgroundColor: 'rgba(0,0,0,0.1)',
    justifyContent: 'center',
    position: 'absolute',
    height: '100%',
    left: 0,
    gap: 16,
    zIndex: 1,
  },
})
