import { useState } from 'react'
import { View } from 'react-native'
import { BorderWidths } from '@/theme'
import { scaleSizeW } from '@/utils/pixelRatio'
import { useTheme } from '@/store/theme/hook'
import { useStatusbarHeight } from '@/store/common/hook'
import Text from '@/components/common/Text'
import Image from '@/components/common/Image'
import { createStyle } from '@/utils/tools'
import type { ArtistDetail } from '@/core/artist'
import ActionBar from './ActionBar'


const AVATAR_SIZE = scaleSizeW(80)

export default ({ componentId, detail }: { componentId: string, detail: ArtistDetail }) => {
  const statusBarHeight = useStatusbarHeight()
  const theme = useTheme()
  const [expanded, setExpanded] = useState(false)

  return (
    <View style={{ ...styles.container, paddingTop: statusBarHeight, borderBottomColor: theme['c-border-background'] }}>
      <View style={styles.infoRow}>
        <Image url={detail.avatar} style={{ ...styles.avatar, width: AVATAR_SIZE, height: AVATAR_SIZE }} />
        <View style={styles.infoText}>
          <View style={styles.titleRow}>
            <Text size={16} numberOfLines={ 2 }>{detail.name}</Text>
            <Text size={10} color={theme['c-font-label']} style={styles.source}>{detail.source.toUpperCase()}</Text>
          </View>
          <Text size={12} color={theme['c-font-label']} numberOfLines={ 1 }>{`${detail.musicSize} 首歌曲 · ${detail.albumSize} 张专辑`}</Text>
        </View>
      </View>
      {
        detail.desc
          ? <Text
              size={12}
              color={theme['c-font-label']}
              numberOfLines={ expanded ? undefined : 2 }
              onPress={() => { setExpanded(v => !v) }}
              style={styles.desc}
            >{detail.desc}</Text>
          : null
      }
      <ActionBar componentId={componentId} detail={detail} />
    </View>
  )
}

const styles = createStyle({
  container: {
    flexDirection: 'column',
    flexWrap: 'nowrap',
    borderBottomWidth: BorderWidths.normal,
    paddingBottom: 10,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
  },
  avatar: {
    borderRadius: 40,
    flexShrink: 0,
  },
  infoText: {
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    paddingLeft: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  source: {
    flexShrink: 0,
  },
  desc: {
    paddingLeft: 10,
    paddingRight: 10,
  },
})
