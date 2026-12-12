import { memo, type ReactNode } from 'react'
import { Animated, type GestureResponderHandlers, StyleSheet } from 'react-native'
import { useTheme } from '@/store/theme/hook'

interface DraggableRowProps {
  children: ReactNode
  index: number
  draggingIndex: number
  panHandlers: GestureResponderHandlers
  translateY: Animated.Value
  translateX: Animated.Value
  // 该行在列容器中的宽度：竖屏 100%、横屏 50%。
  // FlatList 在 numColumns > 1 时会把每两首歌包进一个 flexDirection:row 的容器，
  // 包装层必须显式占满自己的一份宽度，否则内部 ListItem 的百分比基准会塌陷。
  rowWidth: `${number}%`
}

/**
 * 歌曲行的拖拽包装层。
 * 只在被拖动的那一行应用浮起样式与位移，其余行保持原样，避免整列跟随移动。
 */
export default memo(({ children, index, draggingIndex, panHandlers, translateY, translateX, rowWidth }: DraggableRowProps) => {
  const theme = useTheme()
  const isDragging = draggingIndex === index

  return (
    <Animated.View
      {...panHandlers}
      style={[
        styles.row,
        { width: rowWidth },
        isDragging && {
          zIndex: 100,
          transform: [{ translateX }, { translateY }, { scale: 1.03 }],
          backgroundColor: theme['c-primary-background-hover'],
          ...createShadow(),
        },
      ]}
    >
      {children}
    </Animated.View>
  )
}, (prev, next) => {
  // 只在行号、拖拽身份、宽度或子节点变化时重渲染；panHandlers / translate 均为稳定引用
  return prev.index === next.index &&
    prev.rowWidth === next.rowWidth &&
    (prev.draggingIndex === prev.index) === (next.draggingIndex === next.index) &&
    prev.children === next.children
})

const createShadow = () => ({
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.3,
  shadowRadius: 4,
  elevation: 6,
})

const styles = StyleSheet.create({
  row: {
    // 拖拽浮起时允许溢出到相邻行之上
    zIndex: 0,
  },
})
