import { memo } from 'react'
import { View } from 'react-native'
import Button from '@/components/common/Button'
import Text from '@/components/common/Text'
import { createStyle, toast } from '@/utils/tools'
import { pop } from '@/navigation'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang'
import { useIsArtistFavorite } from '@/store/artistFavorite'
import { toggleArtistFavorite } from '@/core/artistFavorite'
import type { ArtistDetail } from '@/core/artist'
import { handlePlayArtist } from './listAction'


/**
 * 歌手详情页操作栏：收藏歌手、播放全部、返回。
 * 布局与歌单详情页 ActionBar 保持一致。
 */
export default memo(({ componentId, detail }: { componentId: string, detail: ArtistDetail }) => {
  const theme = useTheme()
  const t = useI18n()
  const isFavorite = useIsArtistFavorite(detail.id, detail.source)

  const back = () => {
    void pop(componentId)
  }

  const handlePlayAll = () => {
    if (!detail.list.length) return
    void handlePlayArtist(detail, 0)
  }

  const handleCollect = () => {
    void toggleArtistFavorite(detail).then(favorited => {
      toast(t(favorited ? 'collect_artist_success' : 'cancel_collect_artist_success', { name: detail.name }))
    }).catch(() => { toast(t('collect_artist_fail')) })
  }

  return (
    <View style={styles.container}>
      <Button onPress={handleCollect} style={styles.controlBtn}>
        <Text style={{ ...styles.controlBtnText, color: theme['c-button-font'] }}>{t(isFavorite ? 'cancel_collect_artist' : 'collect_artist')}</Text>
      </Button>
      <Button onPress={handlePlayAll} style={styles.controlBtn}>
        <Text style={{ ...styles.controlBtnText, color: theme['c-button-font'] }}>{t('play_all')}</Text>
      </Button>
      <Button onPress={back} style={styles.controlBtn}>
        <Text style={{ ...styles.controlBtnText, color: theme['c-button-font'] }}>{t('back')}</Text>
      </Button>
    </View>
  )
})

const styles = createStyle({
  container: {
    flexDirection: 'row',
    width: '100%',
    flexGrow: 0,
    flexShrink: 0,
  },
  controlBtn: {
    flexGrow: 1,
    flexShrink: 1,
    width: '33%',
    paddingTop: 12,
    paddingBottom: 12,
    paddingLeft: 10,
    paddingRight: 10,
  },
  controlBtnText: {
    fontSize: 13,
    textAlign: 'center',
  },
})
