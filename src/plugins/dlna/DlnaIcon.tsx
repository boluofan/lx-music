import { memo } from 'react'
import IconMaterialIcons from 'react-native-vector-icons/MaterialIcons'
import { useTheme } from '@/store/theme/hook'
import { scaleSizeW } from '@/utils/pixelRatio'

interface DlnaIconProps {
  active?: boolean
  size?: number
  color?: string
}

/** 投屏图标：使用 cast 造型，连接设备后通过颜色区分状态 */
export default memo(({ active = false, size = 22, color }: DlnaIconProps) => {
  const theme = useTheme()

  return (
    <IconMaterialIcons
      name="cast"
      size={scaleSizeW(size)}
      color={color ?? (active ? theme['c-primary-font-active'] : theme['c-font-label'])}
    />
  )
})
