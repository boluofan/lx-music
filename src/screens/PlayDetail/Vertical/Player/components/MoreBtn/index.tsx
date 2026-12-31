import { createStyle } from '@/utils/tools'
import { View } from 'react-native'
import PlayModeBtn from './PlayModeBtn'
import MusicAddBtn from './MusicAddBtn'
import DesktopLyricBtn from './DesktopLyricBtn'
import CommentBtn from './CommentBtn'
import DlnaBtn from './DlnaBtn'
import PeerCastBtn from '@/plugins/peerCast/PeerCastBtn'
import { BTN_ICON_SIZE } from './Btn'

export default () => {
  return (
    <View style={styles.container}>
      <DesktopLyricBtn />
      <MusicAddBtn />
      <PlayModeBtn />
      <CommentBtn />
      <DlnaBtn />
      {/* 显式传入同排按钮的图标尺寸，保证与 DLNA 等按钮大小一致 */}
      <PeerCastBtn size={BTN_ICON_SIZE} position="bottom" />
    </View>
  )
}


const styles = createStyle({
  container: {
    // flexShrink: 0,
    // flexGrow: 0,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    // backgroundColor: 'rgba(0,0,0,0.1)',
  },
})
