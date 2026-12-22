import { memo, useEffect, useRef } from 'react'
import { useI18n } from '@/lang'
import type { Message } from '@/lang'
import Button from '@/screens/Home/Views/Setting/components/Button'
import LanConfigModal, { type LanConfigModalType, type LanConfigTab } from './LanConfigModal'
import { installLanConfigHandlers } from './handlers'
import { prewarmLanConfigAddress } from './native'
import useLandscape from './useLandscape'

interface Props {
  /** 扫码打开的网页默认落在哪个页签 */
  tab?: LanConfigTab
  /** 入口按钮文案，默认「扫码配置」 */
  labelKey?: keyof Message
}

/**
 * 局域网配置入口：仅横屏显示。
 * 安装 native 事件处理器（全局一次），点击按钮弹出二维码配置弹窗。
 * 设置页只需渲染本组件一行，无需感知内部实现。
 */
export default memo(({ tab = 'script', labelKey = 'lan_config_btn' }: Props) => {
  const landscape = useLandscape()
  const t = useI18n()
  const modalRef = useRef<LanConfigModalType>(null)

  useEffect(() => {
    installLanConfigHandlers()
  }, [])

  // 横屏时提前算出地址并缓存（临时启动后立即停止，不常驻），点开弹窗即可秒显二维码
  useEffect(() => {
    if (landscape) void prewarmLanConfigAddress()
  }, [landscape])

  if (!landscape) return null

  return (
    <>
      <Button onPress={() => { modalRef.current?.show() }}>{t(labelKey)}</Button>
      <LanConfigModal ref={modalRef} tab={tab} />
    </>
  )
})
