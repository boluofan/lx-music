import { memo, useRef } from 'react'
import { TouchableOpacity } from 'react-native'
import DlnaIcon from '@/plugins/dlna/DlnaIcon'
import DlnaModal, { type DlnaModalType } from '@/plugins/dlna/DlnaModal'
import { disconnectDlna, useDlnaSession } from '@/plugins/dlna/session'
import { createStyle } from '@/utils/tools'
import { BTN_ICON_SIZE, BTN_WIDTH } from './Btn'

/** 横屏播放页左侧投屏按钮 */
export default memo(() => {
  const modalRef = useRef<DlnaModalType>(null)
  const session = useDlnaSession()

  return (
    <>
      <TouchableOpacity
        style={{ ...styles.btn, width: BTN_WIDTH, height: BTN_WIDTH }}
        activeOpacity={0.5}
        onPress={() => {
          if (session.device) void disconnectDlna()
          else modalRef.current?.show()
        }}
      >
        <DlnaIcon active={!!session.device} size={BTN_ICON_SIZE} />
      </TouchableOpacity>
      <DlnaModal ref={modalRef} position="left" />
    </>
  )
})

const styles = createStyle({
  btn: {
    marginBottom: 5,
    justifyContent: 'center',
    alignItems: 'center',
    shadowOpacity: 1,
    textShadowRadius: 1,
  },
})
