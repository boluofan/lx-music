import { memo, useEffect, useRef } from 'react'
import { TouchableOpacity } from 'react-native'
import IconMaterialIcons from 'react-native-vector-icons/MaterialIcons'
import { useI18n } from '@/lang'
import { useTheme } from '@/store/theme/hook'
import { createStyle } from '@/utils/tools'
import LanConfigModal, { type LanConfigModalType } from './LanConfigModal'
import { installLanConfigHandlers } from './handlers'
import { prewarmLanConfigAddress } from './native'

/**
 * 搜索栏扫码按钮：复用局域网配置弹窗。
 * 手机扫码后在网页提交搜索关键字，电视端切到搜索页并执行搜索。
 * 图标沿用 Material Design 的 qr-code（与参考项目同款）。
 */
export default memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const modalRef = useRef<LanConfigModalType>(null)

  useEffect(() => {
    installLanConfigHandlers()
    void prewarmLanConfigAddress()
  }, [])

  return (
    <>
      <TouchableOpacity
        accessibilityLabel={t('lan_config_scan')}
        style={styles.btn}
        onPress={() => { modalRef.current?.show() }}>
        <IconMaterialIcons name="qr-code" size={20} color={theme['c-500']} />
      </TouchableOpacity>
      <LanConfigModal ref={modalRef} tab="search" />
    </>
  )
})

const styles = createStyle({
  btn: {
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
})
