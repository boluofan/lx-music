import { useCallback, useMemo, useRef, useState } from 'react'
import { Animated, PanResponder } from 'react-native'
import { updateListMusicPosition } from '@/core/list'

interface DragSortOptions {
  // 歌单 id，用于持久化排序结果
  listId: string
  // 当前展示的歌曲列表
  list: LX.List.ListMusics
  // 单行高度（px）
  itemHeight: number
  // 每行列数：竖屏 1，横屏 2
  rowNum: number
  // 列表容器的实际宽度（px）。横屏左侧有导航栏，不能用屏幕宽度代替，
  // 否则每列宽度偏大导致横向落点判定错位。
  listWidth: number
  // 长按未拖动时进入多选的回调，保留原有交互
  onMultiSelect: (item: LX.Music.MusicInfo, index: number) => void
}

interface DragState {
  fromIndex: number
  toIndex: number
  item: LX.Music.MusicInfo
  listId: string
  // 是否已进入拖拽（长按触发）
  activated: boolean
  // 手指是否产生有效位移，用于判定落位
  moved: boolean
  // PanResponder 是否已接管手势；用于区分 onPressOut 是"长按松手"还是"拖拽被抢占"
  panTaken: boolean
}

// 判定为拖拽的最小位移（px），超过该值才算拖动，避免长按松手时手抖误判
const MOVE_THRESHOLD = 8

/**
 * 歌单内歌曲长按拖拽排序。
 *
 * 交互：长按歌曲后，若手指不移动直接松手 → 进入多选（保留原交互）；
 * 若手指移动 → 进入拖拽排序，浮起当前项、其余项让位，松手落位并持久化。
 *
 * 落点计算使用手指相对接管时刻的累计位移（PanResponder 的 dx/dy），
 * 拖拽期间禁用列表滚动，因此位移与索引的换算稳定可靠。
 */
export const useDragSort = ({
  listId,
  list,
  itemHeight,
  rowNum,
  listWidth,
  onMultiSelect,
}: DragSortOptions) => {
  // 用 ref 持有最新值，避免 PanResponder 闭包捕获到旧数据
  const listRef = useRef(list)
  listRef.current = list
  const rowNumRef = useRef(rowNum)
  rowNumRef.current = rowNum
  const onMultiSelectRef = useRef(onMultiSelect)
  onMultiSelectRef.current = onMultiSelect

  const dragRef = useRef<DragState | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  // 拖拽时用于展示的数组：把源项从原位置移到目标位置，其余项让位
  const [displayList, setDisplayList] = useState<LX.List.ListMusics>(list)
  // 当前浮起项在展示数组中的位置
  const [draggingIndex, setDraggingIndex] = useState(-1)

  const translateY = useRef(new Animated.Value(0)).current
  const translateX = useRef(new Animated.Value(0)).current

  const colWidth = listWidth / (rowNum || 1)

  const resetDrag = useCallback(() => {
    dragRef.current = null
    setIsDragging(false)
    setDraggingIndex(-1)
    translateY.setValue(0)
    translateX.setValue(0)
  }, [translateX, translateY])

  // 长按触发：记录起点与源项，进入待拖拽状态
  const handleLongPress = (item: LX.Music.MusicInfo, index: number) => {
    dragRef.current = {
      fromIndex: index,
      toIndex: index,
      item,
      listId,
      activated: true,
      moved: false,
      panTaken: false,
    }
    setDisplayList([...listRef.current])
    setDraggingIndex(index)
    setIsDragging(true)
  }

  // 长按未拖动、直接松手时进入多选。
  // 由列表项的 TouchableOpacity onPressOut 触发：此时 PanResponder 尚未接管手势，
  // 收不到 onPanResponderRelease，需要这个兜底来结束拖拽态并保留原多选交互。
  const handlePressOut = () => {
    const drag = dragRef.current
    // 只有"长按激活且从未发生移动手势"才算纯长按，进入多选；
    // 拖拽场景下 panTaken 已置位，交由 onPanResponderRelease 处理落位
    if (!drag?.activated || drag.panTaken) return
    const { item, fromIndex } = drag
    resetDrag()
    onMultiSelectRef.current(item, fromIndex)
  }

  const panHandlers = useMemo(() => PanResponder.create({
    // 按下时不抢手势，保证点击播放与列表滚动不受影响
    onStartShouldSetPanResponder: () => false,
    onStartShouldSetPanResponderCapture: () => false,
    // 仅当长按已激活时才接管移动手势，并在捕获阶段抢占，避免被列表项的点击组件截获。
    // 捕获阶段先于点击组件的 onPressOut，在此标记 panTaken 可避免纯长按被误判为拖拽。
    onMoveShouldSetPanResponder: () => !!dragRef.current?.activated,
    onMoveShouldSetPanResponderCapture: () => {
      if (!dragRef.current?.activated) return false
      dragRef.current.panTaken = true
      return true
    },
    onPanResponderGrant: () => {
      if (dragRef.current) dragRef.current.panTaken = true
    },
    onPanResponderMove: (_event, gesture) => {
      const drag = dragRef.current
      if (!drag?.activated) return

      const { dx, dy } = gesture
      if (Math.abs(dx) > MOVE_THRESHOLD || Math.abs(dy) > MOVE_THRESHOLD) drag.moved = true

      const rowNumNow = rowNumRef.current || 1
      const currentList = listRef.current
      // 源项在网格中的行列位置。行号 = floor(index / 列数)，列号 = index % 列数
      const fromRow = Math.floor(drag.fromIndex / rowNumNow)
      const fromCol = drag.fromIndex % rowNumNow

      // 位移换算为跨越的行数、列数。
      // 行：垂直位移 / 行高；列：水平位移 / 列宽（用真实列表宽度算出的列宽）。
      let rowDelta = Math.round(dy / itemHeight)
      let colDelta = 0
      // listWidth 在首次 onLayout 前为 0，此时 colWidth 也是 0，
      // dx / 0 会得到 Infinity/NaN，导致竖向拖拽也被误判成跨列，必须加保护。
      if (rowNumNow > 1 && colWidth > 0) colDelta = Math.round(dx / colWidth)

      // 目标行列先各自 clamp 再合成 index，避免横向越界时串到上/下一行。
      // 例：左列(fromCol=0)向左拖 colDelta=-1，应停在本行左列，而不是跳到上一行右列。
      const toRow = Math.max(0, Math.min(
        Math.ceil(currentList.length / rowNumNow) - 1,
        fromRow + rowDelta,
      ))
      const toCol = Math.max(0, Math.min(rowNumNow - 1, fromCol + colDelta))
      let toIndex = toRow * rowNumNow + toCol
      if (toIndex >= currentList.length) toIndex = currentList.length - 1

      if (toIndex !== drag.toIndex) {
        drag.toIndex = toIndex
        // 每次都从原始列表重建，保证幂等：源项始终来自 fromIndex，
        // 不会因 toIndex 连续变化而在上一次的重排结果上叠加交换。
        const next = [...currentList]
        if (rowNumNow > 1) {
          // 横屏双列：线性下标与视觉网格一一对应（index = 行 * 2 + 列）。
          // 不能像竖屏那样 splice 插入——插入会把中间的歌整体推移一位，
          // 在双列下表现为目标行另一列的歌被挤到相邻行（即"右侧歌曲被切换"）。
          // 改为直接交换源、目标两个下标，另一列的歌完全不动。
          const temp = next[drag.fromIndex]
          next[drag.fromIndex] = next[toIndex]
          next[toIndex] = temp
        } else {
          // 竖屏单列保持不变：移除源项后插入到目标位置，中间的歌顺次让位。
          const [movedItem] = next.splice(drag.fromIndex, 1)
          next.splice(toIndex, 0, movedItem)
        }
        setDisplayList(next)
        setDraggingIndex(toIndex)
      }

      // 让浮起项视觉上跟随手指：减去重排后它自身行列位置带来的跳变。
      // 重排后浮起项位于 (toRow, toCol)，相对源位置 (fromRow, fromCol) 移动了
      // (toRow-fromRow) 行、(toCol-fromCol) 列，这部分位移已由数组重排体现，
      // 需要从手指位移里扣掉，剩下的才是跟手的偏移。
      const toRowNow = Math.floor(toIndex / rowNumNow)
      const toColNow = toIndex % rowNumNow
      translateY.setValue(dy - (toRowNow - fromRow) * itemHeight)
      translateX.setValue(rowNumNow > 1 ? dx - (toColNow - fromCol) * colWidth : 0)
    },
    onPanResponderRelease: () => {
      const drag = dragRef.current
      if (!drag) return
      const { fromIndex, toIndex, item, listId: targetListId, moved } = drag
      const isMultiRow = (rowNumRef.current || 1) > 1
      resetDrag()
      if (!moved) {
        // 长按未拖动：按原有行为进入多选并选中当前歌曲
        onMultiSelectRef.current(item, fromIndex)
      } else if (toIndex !== fromIndex) {
        if (isMultiRow) {
          // 横屏双列：交换语义只动这两首，右列不能跟着错位。
          // 底层 API 是「先移除传入的 id，再按给定顺序插到 position」，
          // 从 position=0 传入完整目标顺序即可精确落位为交换结果。
          const next = [...listRef.current]
          const temp = next[fromIndex]
          next[fromIndex] = next[toIndex]
          next[toIndex] = temp
          void updateListMusicPosition(targetListId, 0, next.map(m => m.id))
        } else {
          // 竖屏单列：保持原有「按目标位置移动单首」的落位方式，
          // 与上游其他调用点语义一致，不用整列表覆盖。
          void updateListMusicPosition(targetListId, toIndex, [item.id])
        }
      }
    },
    onPanResponderTerminate: () => {
      // 手势被系统打断（如来电）时安全复位，不做落位
      resetDrag()
    },
  }).panHandlers, [itemHeight, colWidth, translateX, translateY, resetDrag])

  return {
    // 拖拽期间用让位后的数组，否则用真实列表
    listData: isDragging ? displayList : list,
    isDragging,
    panHandlers,
    handleLongPress,
    handlePressOut,
    draggingIndex,
    translateY,
    translateX,
  }
}
