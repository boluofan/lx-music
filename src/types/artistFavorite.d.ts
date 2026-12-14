
declare namespace LX {
  namespace ArtistFavorite {
    /** 收藏歌手项，字段与歌手详情页 ArtistDetail 对齐 */
    interface ArtistFavoriteInfo {
      id: string
      source: OnlineSource
      name: string
      avatar: string
    }
  }
}
