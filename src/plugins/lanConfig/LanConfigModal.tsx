import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { View } from 'react-native'
import Dialog, { type DialogType } from '@/components/common/Dialog'
import Text from '@/components/common/Text'
import Button from '@/components/common/Button'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang'
import { createStyle, toast } from '@/utils/tools'
import QrCodeView from './QrCodeView'
import { getCachedLanConfigAddress, setLanConfigInUse, startLanConfigServer, stopLanConfigServer } from './native'
import { onLanConfigSubmitted } from './event'

export interface LanConfigModalType {
  show: () => void
}

export type LanConfigTab = 'script' | 'url' | 'lxserver' | 'search' | 'sync' | 'rules'

/** 给地址加上入口页签后缀，网页据此自动切到对应页签 */
const withTab = (address: string, tab: LanConfigTab): string => `${address}/#${tab}`

/**
 * 横屏局域网配置弹窗：启动本地服务并展示二维码。
 * 手机扫码后在网页里提交音源 / lxserver / 搜索关键字 / 数据同步 / 不喜欢规则。
 */
interface Props {
  /** 扫码打开的网页默认落在哪个页签 */
  tab?: LanConfigTab
}

export default forwardRef<LanConfigModalType, Props>(({ tab = 'script' }, ref) => {
  const dialogRef = useRef<DialogType>(null)
  const [visible, setVisible] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const theme = useTheme()
  const t = useI18n()

  // 启动服务。二维码已在 show() 用缓存地址先行渲染，这里不阻塞显示
  const start = useCallback(async() => {
    const address = await startLanConfigServer()
    if (!address) {
      toast(t('lan_config_start_failed'), 'long')
      return
    }
    setUrl(withTab(address, tab))
  }, [t, tab])

  const doShow = useCallback(() => {
    dialogRef.current?.setVisible(true)
    // 让弹窗与二维码先渲染出来，再启动服务，避免原生调用拖慢首帧
    setTimeout(() => { void start() }, 0)
  }, [start])

  useImperativeHandle(ref, () => ({
    show() {
      // 标记占用，避免此时并行的预热把刚启动的服务停掉
      setLanConfigInUse(true)
      // 地址已预热缓存，首帧直接渲染二维码；服务在后台并行启动，用户扫码的间隙即已就绪
      const cached = getCachedLanConfigAddress()
      if (cached) setUrl(withTab(cached, tab))
      if (visible) doShow()
      else {
        setVisible(true)
        requestAnimationFrame(() => { doShow() })
      }
    },
  }))

  const handleHide = useCallback(() => {
    setLanConfigInUse(false)
    stopLanConfigServer()
    setUrl(null)
  }, [])

  // 手机端提交成功后自动关闭弹窗，避免二维码一直遮挡画面
  useEffect(() => onLanConfigSubmitted(() => {
    dialogRef.current?.setVisible(false)
  }), [])

  return visible
    ? (
        <Dialog ref={dialogRef} title={t('lan_config_title')} onHide={handleHide}>
          <View style={styles.content}>
            <Text size={13} color={theme['c-500']} style={styles.desc}>
              {t('lan_config_desc')}
            </Text>
            {url
              ? <QrCodeView value={url} size={220} />
              : <Text size={14} style={styles.tip}>{t('lan_config_starting')}</Text>}
            {url
              ? <Text size={12} color={theme['c-500']} style={styles.address}>{url}</Text>
              : null}
            <Button onPress={() => { void start() }}>
              <Text size={14} color={theme['c-button-font']}>{t('lan_config_restart')}</Text>
            </Button>
          </View>
        </Dialog>
      )
    : null
})

const styles = createStyle({
  content: {
    paddingHorizontal: 15,
    paddingTop: 15,
    paddingBottom: 20,
    minWidth: 280,
    alignItems: 'center',
  },
  desc: {
    marginBottom: 15,
    textAlign: 'center',
  },
  tip: {
    marginVertical: 30,
  },
  address: {
    marginTop: 12,
    marginBottom: 15,
  },
})
