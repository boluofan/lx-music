import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { FlatList, RefreshControl, TouchableOpacity, View, type FlatListProps } from 'react-native'

import { search } from '@/core/search/artist'
import searchArtistState, { type Source, type ArtistInfo } from '@/store/search/artist/state'
import Image from '@/components/common/Image'
import Text from '@/components/common/Text'
import Badge from '@/components/common/Badge'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang'
import { scaleSizeW } from '@/utils/pixelRatio'
import { createStyle } from '@/utils/tools'
import { navigations } from '@/navigation'
import commonState from '@/store/common/state'

export interface ArtistListType {
  loadList: (text: string, source: Source) => void
}

type FlatListType = FlatListProps<ArtistInfo>
type Status = 'loading' | 'refreshing' | 'end' | 'error' | 'idle'

export default forwardRef<ArtistListType, {}>((props, ref) => {
  const [currentList, setCurrentList] = useState<ArtistInfo[]>([])
  const [status, setStatus] = useState<Status>('idle')
  // 聚合搜索时展示每条结果所属音源，与歌曲/歌单搜索保持一致
  const [showSource, setShowSource] = useState(false)
  const theme = useTheme()
  const searchInfoRef = useRef<{ text: string, source: Source }>({ text: '', source: 'wy' })
  const isUnmountedRef = useRef(false)

  const applyList = (list: ArtistInfo[], source: Source) => {
    setCurrentList(list)
    setStatus(searchArtistState.maxPages[source] == searchArtistState.listInfos[source]?.page ? 'end' : 'idle')
  }

  useImperativeHandle(ref, () => ({
    async loadList(text, source) {
      setCurrentList([])
      setShowSource(source == 'all')
      const state = searchArtistState
      if (state.searchText == text && state.source == source && state.listInfos[source]?.list.length) {
        requestAnimationFrame(() => {
          applyList(state.listInfos[source]!.list, source)
        })
        return
      }
      setStatus('loading')
      const page = 1
      searchInfoRef.current.text = text
      searchInfoRef.current.source = source
      return search(text, page, source).then((list) => {
        if (isUnmountedRef.current) return
        requestAnimationFrame(() => { applyList(list, source) })
      }).catch(() => {
        setStatus('error')
      })
    },
  }), [])

  useEffect(() => {
    isUnmountedRef.current = false
    return () => {
      isUnmountedRef.current = true
    }
  }, [])

  const handleRefresh = () => {
    setStatus('refreshing')
    const { text, source } = searchInfoRef.current
    search(text, 1, source).then((list) => {
      if (isUnmountedRef.current) return
      requestAnimationFrame(() => { applyList(list, source) })
    }).catch(() => { setStatus('error') })
  }

  const handleLoadMore = () => {
    if (status != 'idle') return
    setStatus('loading')
    const { text, source } = searchInfoRef.current
    const info = searchArtistState.listInfos[source]!
    const page = info.list.length ? info.page + 1 : 1
    search(text, page, source).then((list) => {
      if (isUnmountedRef.current) return
      requestAnimationFrame(() => { applyList(list, source) })
    }).catch(() => { setStatus('error') })
  }

  const handleOpenDetail = (item: ArtistInfo) => {
    navigations.pushArtistDetailScreen(commonState.componentIds.home!, String(item.id), item.source)
  }

  const renderItem: FlatListType['renderItem'] = ({ item }) => (
    <ArtistItem item={item} showSource={showSource} onPress={handleOpenDetail} />
  )
  const keyExtractor: FlatListType['keyExtractor'] = item => String(item.id)
  const refreshControl = useMemo(() => (
    <RefreshControl
      colors={[theme['c-primary']]}
      refreshing={status == 'refreshing'}
      onRefresh={handleRefresh} />
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [status, theme])

  return (
    <FlatList
      style={styles.container}
      data={currentList}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      maxToRenderPerBatch={6}
      windowSize={8}
      onEndReachedThreshold={0.6}
      onEndReached={handleLoadMore}
      refreshControl={refreshControl}
      ListFooterComponent={<Footer status={status} onRetry={handleRefresh} />}
    />
  )
})

const ArtistItem = ({ item, showSource, onPress }: { item: ArtistInfo, showSource: boolean, onPress: (item: ArtistInfo) => void }) => {
  const theme = useTheme()
  const alias = item.alias?.length ? item.alias.join(' / ') : ''
  const subText = alias || (item.albumSize ? `${item.albumSize} 张专辑` : '')
  return (
    <TouchableOpacity style={styles.item} onPress={() => { onPress(item) }} activeOpacity={0.6}>
      <Image url={item.picUrl} style={{ ...styles.avatar, backgroundColor: theme['c-primary-light-900-alpha-200'] }} />
      <View style={styles.info}>
        <Text size={14} numberOfLines={1}>{item.name}</Text>
        <View style={styles.subInfo}>
          { showSource ? <Badge type="tertiary">{item.source}</Badge> : null }
          <Text size={11} color={theme['c-font-label']} numberOfLines={1}>{subText}</Text>
        </View>
      </View>
    </TouchableOpacity>
  )
}

type FooterLabel = 'list_loading' | 'list_end' | 'list_error' | null
const Footer = ({ status, onRetry }: { status: Status, onRetry: () => void }) => {
  const t = useI18n()
  const theme = useTheme()
  let label: FooterLabel = null
  switch (status) {
    case 'loading': label = 'list_loading'; break
    case 'end': label = 'list_end'; break
    case 'error': label = 'list_error'; break
  }
  if (!label) return null
  return (
    <TouchableOpacity style={styles.footer} onPress={label == 'list_error' ? onRetry : undefined}>
      <Text size={12} color={theme['c-font-label']}>{t(label)}</Text>
    </TouchableOpacity>
  )
}

const AVATAR_SIZE = scaleSizeW(46)

const styles = createStyle({
  container: {
    flex: 1,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 15,
    paddingRight: 15,
    paddingTop: 8,
    paddingBottom: 8,
  },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    overflow: 'hidden',
  },
  info: {
    flex: 1,
    marginLeft: 12,
    gap: 3,
  },
  subInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  footer: {
    paddingTop: 10,
    paddingBottom: 10,
    alignItems: 'center',
  },
})
