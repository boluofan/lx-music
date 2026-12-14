import { useEffect, useMemo, useRef, useState } from 'react'

import PageContent from '@/components/PageContent'
import StatusBar from '@/components/common/StatusBar'
import PlayerBar from '@/components/player/PlayerBar'
import OnlineList, { type OnlineListType } from '@/components/OnlineList'
import { getArtistDetailForNfc, type ArtistDetailForNfc } from '@/core/init/deeplink/nfcWyArtist'
import { handlePlayArtist } from './listAction'
import Header from './Header'


/**
 * 歌手详情页：由外部 NFC 卡片深链打开，展示歌手信息与热门歌曲列表。
 * 数据来自独立的 wy 详情工具，不依赖歌单 store。
 */
export default ({ componentId, artistId }: { componentId: string, artistId: string }) => {
  const listRef = useRef<OnlineListType>(null)
  const isUnmountedRef = useRef(false)
  const [detail, setDetail] = useState<ArtistDetailForNfc | null>(null)

  useEffect(() => {
    isUnmountedRef.current = false
    listRef.current?.setStatus('loading')
    void getArtistDetailForNfc(artistId).then(result => {
      if (isUnmountedRef.current) return
      setDetail(result)
      listRef.current?.setList(result.list)
      listRef.current?.setStatus('end')
    }).catch(() => {
      if (isUnmountedRef.current) return
      listRef.current?.setStatus('error')
    })
    return () => {
      isUnmountedRef.current = true
    }
  }, [artistId])

  const handlePlayList = (index: number) => {
    if (detail) void handlePlayArtist(detail, index)
  }
  const handleRefresh = () => {
    listRef.current?.setStatus('refreshing')
    void getArtistDetailForNfc(artistId).then(result => {
      if (isUnmountedRef.current) return
      setDetail(result)
      listRef.current?.setList(result.list)
      listRef.current?.setStatus('end')
    }).catch(() => {
      if (isUnmountedRef.current) return
      listRef.current?.setStatus('error')
    })
  }

  const header = useMemo(() => detail ? <Header componentId={componentId} detail={detail} /> : null, [componentId, detail])

  return (
    <PageContent>
      <StatusBar />
      <OnlineList
        ref={listRef}
        onPlayList={handlePlayList}
        onRefresh={handleRefresh}
        onLoadMore={() => {}}
        ListHeaderComponent={header ?? undefined}
      />
      <PlayerBar />
    </PageContent>
  )
}
