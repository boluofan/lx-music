import { memo, useMemo } from 'react'
import { View } from 'react-native'
// 直接引用核心编码模块，避开根入口附带的 canvas / svg 渲染器在 RN 环境下的兼容问题
// @ts-expect-error qrcode 核心模块没有独立类型声明
import QRCodeCore from 'qrcode/lib/core/qrcode'
import Text from '@/components/common/Text'

// Hermes 没有内置 TextEncoder，qrcode 编码字符串时会用到；这里补一个最小 UTF-8 实现
if (typeof globalThis.TextEncoder === 'undefined') {
  class MiniTextEncoder {
    encode(input = ''): Uint8Array {
      const bytes: number[] = []
      for (let i = 0; i < input.length; i++) {
        let code = input.charCodeAt(i)
        if (code < 0x80) {
          bytes.push(code)
        } else if (code < 0x800) {
          bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
        } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
          const next = input.charCodeAt(i + 1)
          if (next >= 0xdc00 && next <= 0xdfff) {
            i++
            code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00)
            bytes.push(
              0xf0 | (code >> 18),
              0x80 | ((code >> 12) & 0x3f),
              0x80 | ((code >> 6) & 0x3f),
              0x80 | (code & 0x3f),
            )
            continue
          }
          bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
        } else {
          bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
        }
      }
      return new Uint8Array(bytes)
    }
  }
  Object.defineProperty(globalThis, 'TextEncoder', { value: MiniTextEncoder, configurable: true })
}

/**
 * 用 qrcode 生成矩阵，再用 RN View 网格渲染二维码（零原生依赖）。
 * 固定白底黑块以保证扫码对比度。
 * data 是一维数组，size*size 长度，值为 1 表示黑块。
 */
export default memo(({ value, size = 200 }: { value: string, size?: number }) => {
  const result = useMemo(() => {
    try {
      const qr = QRCodeCore.create(value, { errorCorrectionLevel: 'M' })
      return {
        size: qr.modules.size as number,
        data: qr.modules.data as Uint8Array,
        error: null as string | null,
      }
    } catch (e) {
      return { size: 0, data: new Uint8Array(0), error: String(e) }
    }
  }, [value])

  if (result.error) {
    return <Text size={12} color="#ff6b6b">{`二维码生成失败：${result.error}`}</Text>
  }

  const matrixSize = result.size
  const cell = Math.floor(size / (matrixSize + 2))
  const margin = (size - cell * matrixSize) / 2
  const dark = '#000000'
  const light = '#ffffff'

  // 只渲染黑块，白底由容器提供：View 数量减半，绝对定位免去逐格 flex 计算，首帧更快
  const blocks = []
  for (let y = 0; y < matrixSize; y++) {
    for (let x = 0; x < matrixSize; x++) {
      if (result.data[y * matrixSize + x] === 1) {
        blocks.push(
          <View
            key={`${x}-${y}`}
            style={{ position: 'absolute', left: margin + x * cell, top: margin + y * cell, width: cell, height: cell, backgroundColor: dark }}
          />,
        )
      }
    }
  }

  return (
    <View style={{ width: size, height: size, alignSelf: 'center', backgroundColor: light }}>
      {blocks}
    </View>
  )
})
