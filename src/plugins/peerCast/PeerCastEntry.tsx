import { memo } from 'react'
import PeerCastSetting from './PeerCastSetting'
import PeerCastTargetSetting from './PeerCastTargetSetting'

/**
 * 设备投送入口：设置页内嵌 A 端「开放配对」开关与配对码，
 * 以及 B 端「控制目标设备」勾选、发现并配对、解除配对。
 * 独立组件，设置页只需渲染本组件，无需感知内部实现。
 */
export default memo(() => {
  return (
    <>
      <PeerCastSetting />
      <PeerCastTargetSetting />
    </>
  )
})
