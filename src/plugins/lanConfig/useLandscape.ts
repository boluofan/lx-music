import { useEffect, useState } from 'react'
import { Dimensions, type ScaledSize } from 'react-native'

/**
 * 横屏判断：使用官方 Dimensions API，订阅对象的 remove() 可靠。
 * 不复用上游 useDeviceOrientation（其清理逻辑对 windowSizeTools 返回的取消函数调用了不存在的 remove()）。
 */
export default () => {
  const [landscape, setLandscape] = useState(() => {
    const { width, height } = Dimensions.get('window')
    return width >= height
  })

  useEffect(() => {
    const onChange = ({ window }: { window: ScaledSize }) => {
      setLandscape(window.width >= window.height)
    }
    const subscription = Dimensions.addEventListener('change', onChange)
    return () => { subscription.remove() }
  }, [])

  return landscape
}
