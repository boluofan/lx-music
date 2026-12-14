/**
 * NFC 网易云歌手卡片的兼容入口。
 * 取数逻辑已统一到 core/artist/wy，这里只做转出，避免重复维护。
 */
import { getArtistDetail } from '@/core/artist/wy'
import type { ArtistDetail } from '@/core/artist/types'

/** 兼容原有引用的类型别名 */
export type ArtistDetailForNfc = ArtistDetail

/** 兼容原有引用的取数入口 */
export const getArtistDetailForNfc = getArtistDetail
