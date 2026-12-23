import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react'
import { ScrollView, TouchableOpacity, View } from 'react-native'
import Popup, { type PopupProps, type PopupType } from '@/components/common/Popup'
import { Icon } from '@/components/common/Icon'
import SettingButton from '@/screens/Home/Views/Setting/components/Button'
import Text from '@/components/common/Text'
import { useI18n } from '@/lang'
import { useTheme } from '@/store/theme/hook'
import { createStyle, toast } from '@/utils/tools'
import { buildConfigPayload, getConfigSections, getConfigSectionLabelKey, getConfigSnapshot } from './configPush'
import { pushPeerConfig } from './client'
import type { PairedPeer, PeerConfigSelection, PeerConfigSectionState, PeerCustomSourceMeta } from './types'

export interface PeerCastConfigModalType {
  show: (peer: PairedPeer) => void
}

const defaultSelected = (): Record<'lxserver' | 'sync', boolean> => ({
  lxserver: false,
  sync: false,
})

/** B 端配置推送弹窗：勾选要推送的自定义音源及其他配置项，一键推送到已配对的 A 端 */
const PeerCastConfigModal = forwardRef<PeerCastConfigModalType, { position?: PopupProps['position'] }>(({ position = 'bottom' }, ref) => {
  const popupRef = useRef<PopupType>(null)
  const [visible, setVisible] = useState(false)
  const [peer, setPeer] = useState<PairedPeer | null>(null)
  const [sources, setSources] = useState<PeerCustomSourceMeta[]>([])
  const [selectedSources, setSelectedSources] = useState<Record<string, boolean>>({})
  const [sections, setSections] = useState<PeerConfigSectionState[]>([])
  const [selected, setSelected] = useState<Record<'lxserver' | 'sync', boolean>>(defaultSelected)
  const [loading, setLoading] = useState(false)
  const [pushing, setPushing] = useState(false)
  const theme = useTheme()
  const t = useI18n()

  const loadSections = useCallback(async() => {
    setLoading(true)
    try {
      const snapshot = await getConfigSnapshot()
      const list = getConfigSections(snapshot)
      const nextSelected = defaultSelected()
      for (const item of list) {
        if (item.available) nextSelected[item.key] = true
      }
      const nextSources: Record<string, boolean> = {}
      for (const source of snapshot.sources) nextSources[source.id] = true
      setSources(snapshot.sources)
      setSelectedSources(nextSources)
      setSections(list)
      setSelected(nextSelected)
    } catch {
      setSources([])
      setSelectedSources({})
      setSections([])
      setSelected(defaultSelected())
    } finally {
      setLoading(false)
    }
  }, [])

  useImperativeHandle(ref, () => ({
    show(targetPeer: PairedPeer) {
      setPeer(targetPeer)
      setSources([])
      setSelectedSources({})
      setSections([])
      setSelected(defaultSelected())
      if (!visible) {
        setVisible(true)
        requestAnimationFrame(() => { popupRef.current?.setVisible(true) })
      } else popupRef.current?.setVisible(true)
      void loadSections()
    },
  }))

  const handleToggleSource = useCallback((id: string) => {
    setSelectedSources(prev => ({ ...prev, [id]: !prev[id] }))
  }, [])

  const handleToggleSection = useCallback((item: PeerConfigSectionState) => {
    if (!item.available) return
    setSelected(prev => ({ ...prev, [item.key]: !prev[item.key] }))
  }, [])

  const handlePush = useCallback(async() => {
    if (!peer || pushing) return
    const selection: PeerConfigSelection = {
      sourceIds: sources.filter(source => selectedSources[source.id]).map(source => source.id),
      lxserver: sections.some(item => item.key === 'lxserver' && item.available) && selected.lxserver,
      sync: sections.some(item => item.key === 'sync' && item.available) && selected.sync,
    }
    if (!selection.sourceIds.length && !selection.lxserver && !selection.sync) {
      toast(t('peer_cast_config_empty_selected'))
      return
    }
    setPushing(true)
    try {
      const payload = await buildConfigPayload(selection)
      await pushPeerConfig(peer, payload)
      toast(t('peer_cast_config_push_success', { name: peer.name }))
      popupRef.current?.setVisible(false)
    } catch (err: any) {
      toast(t('peer_cast_config_push_failed', { message: err?.message ?? '' }), 'long')
    } finally {
      setPushing(false)
    }
  }, [peer, pushing, sources, selectedSources, sections, selected, t])

  const getSectionDetail = useCallback((item: PeerConfigSectionState) => {
    if (item.key === 'lxserver') {
      return item.available
        ? t('peer_cast_config_lxserver_current', { address: item.detail })
        : t('peer_cast_config_lxserver_empty')
    }
    return item.available
      ? t('peer_cast_config_sync_current', { host: item.detail })
      : t('peer_cast_config_sync_empty')
  }, [t])

  const hasSelected = sources.some(source => selectedSources[source.id]) ||
    sections.some(item => item.available && selected[item.key])

  return visible
    ? (
        <Popup ref={popupRef} title={t('peer_cast_config_title', { name: peer?.name ?? '' })} position={position}>
          <View style={styles.page}>
            <Text size={12} color={theme['c-font-label']} style={styles.desc}>{t('peer_cast_config_desc')}</Text>
            <ScrollView style={styles.list}>
              {sources.length
                ? <View style={styles.section}>
                    <Text size={13} style={styles.sectionTitle}>{t('peer_cast_config_sources_title')}</Text>
                    {sources.map(source => {
                      const checked = !!selectedSources[source.id]
                      const version = source.version ? (/^\d/.test(source.version) ? `v${source.version}` : source.version) : ''
                      const detail = source.importUrl
                        ? t('peer_cast_config_source_online', { url: source.importUrl })
                        : t('peer_cast_config_source_local')
                      return (
                        <TouchableOpacity key={source.id} style={styles.row} activeOpacity={0.5} onPress={() => { handleToggleSource(source.id) }}>
                          <Icon name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'} size={18} color={theme['c-primary']} />
                          <View style={styles.rowContent}>
                            <View style={styles.nameRow}>
                              <Text size={14} style={styles.sourceName} numberOfLines={1}>
                                {source.name}{version ? `  ${version}` : ''}
                              </Text>
                              {source.active
                                ? <Text size={11} color={theme['c-primary']} style={styles.activeTag}>{t('peer_cast_config_source_active')}</Text>
                                : null}
                            </View>
                            <Text size={12} color={theme['c-font-label']} style={styles.detail} numberOfLines={1}>{detail}</Text>
                          </View>
                        </TouchableOpacity>
                      )
                    })}
                  </View>
                : <Text size={12} color={theme['c-font-label']} style={styles.emptySource}>{t('peer_cast_config_source_empty')}</Text>}
              {sections.map(item => {
                const checked = item.available && selected[item.key]
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={styles.row}
                    activeOpacity={0.5}
                    disabled={!item.available}
                    onPress={() => { handleToggleSection(item) }}
                  >
                    <Icon
                      name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'}
                      size={18}
                      color={item.available ? theme['c-primary'] : theme['c-font-label']}
                    />
                    <View style={styles.rowContent}>
                      <Text size={14} color={item.available ? theme['c-font'] : theme['c-font-label']}>{t(getConfigSectionLabelKey(item.key))}</Text>
                      <Text size={12} color={theme['c-font-label']} style={styles.detail} numberOfLines={1}>{getSectionDetail(item)}</Text>
                    </View>
                  </TouchableOpacity>
                )
              })}
            </ScrollView>
            <View style={styles.btnRow}>
              <SettingButton onPress={() => { popupRef.current?.setVisible(false) }}>{t('cancel')}</SettingButton>
              <SettingButton onPress={() => { void handlePush() }} disabled={loading || pushing || !hasSelected}>
                {t(pushing ? 'peer_cast_config_pushing' : 'peer_cast_config_push_btn')}
              </SettingButton>
            </View>
          </View>
        </Popup>
      )
    : null
})

PeerCastConfigModal.displayName = 'PeerCastConfigModal'

const styles = createStyle({
  page: {
    width: '100%',
    paddingHorizontal: 15,
    paddingTop: 8,
    paddingBottom: 15,
  },
  desc: {
    lineHeight: 17,
    marginBottom: 8,
  },
  list: {
    maxHeight: 300,
  },
  section: {
    marginBottom: 6,
  },
  sectionTitle: {
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 7,
  },
  rowContent: {
    flexShrink: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sourceName: {
    flexShrink: 1,
  },
  activeTag: {
    flexShrink: 0,
  },
  detail: {
    marginTop: 2,
  },
  emptySource: {
    marginBottom: 6,
  },
  btnRow: {
    flexDirection: 'row',
    marginTop: 10,
  },
})

export default PeerCastConfigModal
