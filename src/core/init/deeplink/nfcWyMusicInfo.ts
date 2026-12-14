import musicDetail from '@/utils/musicSdk/wy/musicDetail'


/**
 * 按歌曲 id 反查 wy 歌曲信息。
 * 复用 wy 的详情接口：它同时返回歌曲与音质权限，能生成完整的音质列表，
 * 而单曲信息接口会丢弃权限信息，导致后续取播放地址时无可用音质。
 * @param songId 卡片里的数字歌曲 id
 */
export const getWyMusicInfoForNfc = async(songId: string) => {
  const { list } = await musicDetail.getList([songId])
  return list?.[0] ?? null
}
