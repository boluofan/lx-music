import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, TouchableOpacity, View } from 'react-native'
import { Icon } from '@/components/common/Icon'
import ConfirmAlert, { type ConfirmAlertType } from '@/components/common/ConfirmAlert'
import SettingButton from '@/screens/Home/Views/Setting/components/Button'
import Text from '@/components/common/Text'
import { useI18n } from '@/lang'
import { useTheme } from '@/store/theme/hook'
import { createStyle, toast } from '@/utils/tools'
import { getPairedPeers, setActivePeer, unpairPeer, useActivePeer } from './index'
import { exitPeerCastRemote } from './remote'
import { isPeerCastRemoteActive } from './remoteFlag'
import PeerCastModal, { type PeerCastModalType } from './PeerCastModal'
import PeerCastConfigModal, { type PeerCastConfigModalType } from './PeerCastConfigModal'
import type { PairedPeer } from './types'

/**
 * B 端（控制端）设置：勾选当前要控制的已配对设备、发现并配对新设备、解除配对。
 * 播放页「设备投送」开关连接的就是这里勾选的设备；独立组件，设置页只需渲染本组件。
 */
export default memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const [paired, setPaired] = useState<PairedPeer[]>([])
  const [pendingRemove, setPendingRemove] = useState<PairedPeer | null>(null)
  const removeAlertRef = useRef<ConfirmAlertType>(null)
  const modalRef = useRef<PeerCastModalType>(null)
  const configModalRef = useRef<PeerCastConfigModalType>(null)
  const activePeer = useActivePeer()

  const refresh = useCallback(async() => {
    setPaired(await getPairedPeers())
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const handleSelect = useCallback(async(peer: PairedPeer) => {
    // 切换目标时若正处于投送遥控，先退出遥控避免控制到旧设备
    if (isPeerCastRemoteActive()) exitPeerCastRemote()
    setActivePeer(peer)
    toast(t('peer_cast_target_selected', { name: peer.name }))
  }, [t])

  const confirmRemove = useCallback(async() => {
    if (!pendingRemove) return
    if (activePeer?.deviceId === pendingRemove.deviceId) {
      if (isPeerCastRemoteActive()) exitPeerCastRemote()
      setActivePeer(null)
    }
    await unpairPeer(pendingRemove)
    await refresh()
    setPendingRemove(null)
    toast(t('peer_cast_unpaired'))
  }, [pendingRemove, activePeer, refresh, t])

  return (
    <View style={styles.page}>
      <Text size={13} style={styles.title}>{t('peer_cast_target_title')}</Text>
      {paired.length
        ? <ScrollView style={styles.list}>
            {paired.map(peer => {
              const active = activePeer?.deviceId === peer.deviceId
              return (
                <View key={peer.deviceId} style={styles.row}>
                  <TouchableOpacity style={styles.rowMain} activeOpacity={0.5} onPress={() => { void handleSelect(peer) }}>
                    <Icon name={active ? 'checkbox-marked' : 'checkbox-blank-outline'} size={17} color={theme['c-primary']} />
                    <Text size={14} style={styles.name} numberOfLines={1}>{peer.name}</Text>
                  </TouchableOpacity>
                  <View style={styles.actions}>
                    <TouchableOpacity activeOpacity={0.5} onPress={() => { configModalRef.current?.show(peer) }}>
                      <Text size={12} color={theme['c-primary']}>{t('peer_cast_config_push')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity activeOpacity={0.5} onPress={() => { setPendingRemove(peer); removeAlertRef.current?.setVisible(true) }}>
                      <Icon name="close" size={16} color={theme['c-font-label']} />
                    </TouchableOpacity>
                  </View>
                </View>
              )
            })}
          </ScrollView>
        : <Text size={12} color={theme['c-font-label']} style={styles.desc}>{t('peer_cast_target_empty')}</Text>}
      <View style={styles.pairBtn}>
        <SettingButton onPress={() => { modalRef.current?.show() }}>{t('peer_cast_control_btn')}</SettingButton>
      </View>

      <ConfirmAlert
        ref={removeAlertRef}
        title={t('peer_cast_unpair_title')}
        text={t('peer_cast_unpair_tip', { name: pendingRemove?.name ?? '' })}
        cancelText={t('cancel')}
        confirmText={t('peer_cast_unpair_confirm')}
        onConfirm={() => { void confirmRemove() }}
      />
      <PeerCastModal ref={modalRef} />
      <PeerCastConfigModal ref={configModalRef} />
    </View>
  )
})

const styles = createStyle({
  page: {
    paddingHorizontal: 15,
    paddingTop: 10,
  },
  title: {
    marginBottom: 6,
  },
  desc: {
    lineHeight: 17,
    marginBottom: 8,
  },
  list: {
    maxHeight: 180,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  rowMain: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: 8,
  },
  name: {
    flexShrink: 1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pairBtn: {
    flexDirection: 'row',
    marginTop: 8,
    // 与设置页「历史地址」按钮保持一致的底部间距
    marginBottom: 15,
  },
})
