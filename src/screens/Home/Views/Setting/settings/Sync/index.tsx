import { memo, useState } from 'react'
import { View } from 'react-native'

import Section from '../../components/Section'
import IsEnable from './IsEnable'
import History from './History'
import { useI18n } from '@/lang'
import { createStyle } from '@/utils/tools'
import { LanConfigEntry } from '@/plugins/lanConfig'
import { PeerCastEntry } from '@/plugins/peerCast'
// import SyncHost from './SyncHost'

export default memo(() => {
  const t = useI18n()

  const [host, setHost] = useState('')

  return (
    <Section title={t('setting_sync')}>
      <IsEnable host={host} setHost={setHost} />
      <View style={styles.btnRow}>
        <History setHost={setHost} />
        <LanConfigEntry tab="sync" labelKey="lan_config_sync_btn" />
      </View>
      <PeerCastEntry />
    </Section>
  )
})

const styles = createStyle({
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 25,
    marginBottom: 15,
  },
})
