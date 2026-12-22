let active = false

/** 标记本地播放器是否处于投屏遥控模式，供播放器底层跳过本地出声和状态回写 */
export const setDlnaRemoteActive = (value: boolean): void => {
  active = value
}

export const isDlnaRemoteActive = (): boolean => active
