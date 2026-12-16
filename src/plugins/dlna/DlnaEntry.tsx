import { useRef } from 'react'
import Button from '@/components/common/Button'
import Text from '@/components/common/Text'
import { useI18n } from '@/lang'
import { createStyle } from '@/utils/tools'
import DlnaModal, { type DlnaModalType } from './DlnaModal'

/** 播放设置弹窗里的投屏入口 */
export default () => {
  const modalRef = useRef<DlnaModalType>(null)
  const t = useI18n()

  return (
    <>
      <Button onPress={() => modalRef.current?.show()} style={styles.entry}>
        <Text size={13}>{t('dlna_entry')}</Text>
      </Button>
      <DlnaModal ref={modalRef} />
    </>
  )
}

const styles = createStyle({
  entry: {
    paddingVertical: 8,
  },
})
