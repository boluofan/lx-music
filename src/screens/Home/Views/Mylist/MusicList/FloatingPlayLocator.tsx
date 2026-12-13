import { memo } from 'react'
import { TouchableOpacity } from 'react-native'
import IconMaterialIcons from 'react-native-vector-icons/MaterialIcons'

import { useTheme } from '@/store/theme/hook'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { createStyle } from '@/utils/tools'

export interface FloatingPlayLocatorProps {
  visible: boolean
  onPress: () => void
}

/**
 * 列表下滑时出现在右侧的悬浮定位按钮。
 * 点击后滚动到当前正在播放的歌曲；没有正在播放的歌曲时不显示（对应需求里的“假如有”）。
 * 显隐由外部根据列表滚动位置控制，本组件只负责渲染与点击。
 */
export default memo(({ visible, onPress }: FloatingPlayLocatorProps) => {
  const theme = useTheme()
  const musicInfo = usePlayerMusicInfo()

  if (!visible || !musicInfo.id) return null

  return (
    <TouchableOpacity
      accessibilityLabel="定位正在播放的歌曲"
      style={[styles.btn, { backgroundColor: theme['c-primary'] }]}
      activeOpacity={0.8}
      onPress={onPress}>
      <IconMaterialIcons name="my-location" size={22} color="#fff" />
    </TouchableOpacity>
  )
})

const styles = createStyle({
  btn: {
    position: 'absolute',
    right: 6,
    bottom: 24,
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
    elevation: 3,
  },
})
