import { useEffect, useMemo, useRef, useState } from 'react'

import PageContent from '@/components/PageContent'
import StatusBar from '@/components/common/StatusBar'
import PlayerBar from '@/components/player/PlayerBar'
import OnlineList, { type OnlineListType } from '@/components/OnlineList'
import { getArtistDetail, type ArtistDetail } from '@/core/artist'
import { handlePlayArtist } from './listAction'
import Header from './Header'


/**
 * 歌手详情页：支持搜索结果与外部 NFC 卡片打开，按音源加载歌手信息与热门歌曲列表。
 */
export default ({ componentId, artistId, source = 'wy' }: { componentId: string, artistId: string, source?: LX.OnlineSource }) => {
  const listRef = useRef<OnlineListType>(null)
  const isUnmountedRef = useRef(false)
  const [detail, setDetail] = useState<ArtistDetail | null>(null)

  useEffect(() => {
    isUnmountedRef.current = false
    listRef.current?.setStatus('loading')
    void getArtistDetail(source, artistId).then(result => {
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
  }, [artistId, source])

  const handlePlayList = (index: number) => {
    if (detail) void handlePlayArtist(detail, index)
  }
  const handleRefresh = () => {
    listRef.current?.setStatus('refreshing')
    void getArtistDetail(source, artistId).then(result => {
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
