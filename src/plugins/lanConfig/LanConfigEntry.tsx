import { memo, useEffect, useRef } from 'react'
import { useDeviceOrientation } from '@/utils/hooks'
import { useI18n } from '@/lang'
import Button from '@/screens/Home/Views/Setting/components/Button'
import LanConfigModal, { type LanConfigModalType } from './LanConfigModal'
import { installLanConfigHandlers } from './handlers'
import { prewarmLanConfigAddress } from './native'

/**
 * 局域网配置入口：仅横屏显示。
 * 安装 native 事件处理器（全局一次），点击按钮弹出二维码配置弹窗。
 * 设置页只需渲染本组件一行，无需感知内部实现。
 */
export default memo(() => {
  const { landscape } = useDeviceOrientation()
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
      <Button onPress={() => { modalRef.current?.show() }}>{t('lan_config_btn')}</Button>
      <LanConfigModal ref={modalRef} />
    </>
  )
})
