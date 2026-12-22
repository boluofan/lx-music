import { memo, useRef } from 'react'
import Button from '@/screens/Home/Views/Setting/components/Button'
import Text from '@/components/common/Text'
import { useI18n } from '@/lang'
import PeerCastSetting from './PeerCastSetting'
import PeerCastModal, { type PeerCastModalType } from './PeerCastModal'

/**
 * 设备投送入口：设置页内嵌「开放配对」开关与配对码（A 端），
 * 并提供「发现并投送」按钮打开控制端面板（B 端）。
 * 独立组件，设置页只需渲染本组件，无需感知内部实现。
 */
export default memo(() => {
  const t = useI18n()
  const modalRef = useRef<PeerCastModalType>(null)

  return (
    <>
      <PeerCastSetting />
      <Button onPress={() => { modalRef.current?.show() }}>
        <Text size={13}>{t('peer_cast_control_btn')}</Text>
      </Button>
      <PeerCastModal ref={modalRef} position="left" />
    </>
  )
})
