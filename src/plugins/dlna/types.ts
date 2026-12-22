/** SSDP 响应头 */
export interface SsdpResponse {
  location: string
  st: string
  usn: string
  server: string
}

/** 通过描述文档筛选出的媒体渲染器 */
export interface DlnaDevice {
  id: string
  name: string
  model: string
  location: string
  controlUrl: string
  renderingControlUrl: string
}

/** 渲染器上报的播放状态 */
export interface DlnaPlaybackState {
  transportState: string
  position: number | null
  duration: number | null
}
