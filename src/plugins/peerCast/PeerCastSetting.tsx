import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, TouchableOpacity, View } from 'react-native'
import { Icon } from '@/components/common/Icon'
import IconMaterialIcons from 'react-native-vector-icons/MaterialIcons'
import SettingButton from '@/screens/Home/Views/Setting/components/Button'
import ConfirmAlert, { type ConfirmAlertType } from '@/components/common/ConfirmAlert'
import Text from '@/components/common/Text'
import { useI18n } from '@/lang'
import { useTheme } from '@/store/theme/hook'
import { clipboardWriteText, createStyle, toast } from '@/utils/tools'
import { applyPeerCastSettings, getAuthorizedPeers, getPairCodeState, getServerAddress, getSettings, rotatePairCode } from './index'
import { removeAuthorizedPeer } from './storage'
import type { AuthorizedPeer, PeerCastSettings } from './types'

/** A 端（被控端）设置：总开关控制常驻服务，配对开关控制是否展示配对码并广播心跳 */
export default memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const [enabled, setEnabled] = useState(false)
  const [pairingEnabled, setPairingEnabled] = useState(true)
  const [pairCode, setPairCode] = useState('')
  const [remaining, setRemaining] = useState(60)
  const [localAddress, setLocalAddress] = useState<string | null>(null)
  const [authorized, setAuthorized] = useState<AuthorizedPeer[]>([])
  const [pendingRemove, setPendingRemove] = useState<AuthorizedPeer | null>(null)
  const removeAlertRef = useRef<ConfirmAlertType>(null)

  const refresh = useCallback(async() => {
    const [s, peers] = await Promise.all([getSettings(), getAuthorizedPeers()])
    setEnabled(s.serverEnabled)
    setPairingEnabled(s.pairingEnabled)
    setAuthorized(peers)
    setLocalAddress(getServerAddress())
    // 总开关或新设备配对关闭时不读取配对码（getPairCodeState 会自动生成），保持清空状态
    if (s.serverEnabled && s.pairingEnabled) {
      const state = await getPairCodeState()
      setPairCode(state.code)
      setRemaining(state.remaining)
    } else {
      setPairCode('')
      setRemaining(0)
    }
  }, [])

  useEffect(() => {
    void refresh()
    // 每秒刷新配对码倒计时，过期时 getPairCodeState 会自动换新
    const timer = setInterval(() => { void refresh() }, 1000)
    return () => { clearInterval(timer) }
  }, [refresh])

  const toggleEnabled = useCallback(async(check: boolean) => {
    // 打开总开关时默认开放新设备配对并监听附近设备；关闭时一并停广播与配对
    const next: PeerCastSettings = {
      serverEnabled: check,
      pairingEnabled: check,
      discoveryEnabled: check,
    }
    try {
      await applyPeerCastSettings(next)
      setEnabled(check)
      setPairingEnabled(check)
      void refresh()
      toast(t(check ? 'peer_cast_server_on_tip' : 'peer_cast_server_off_tip'))
    } catch (err: any) {
      toast(t('peer_cast_server_failed', { message: err?.message ?? '' }), 'long')
      void refresh()
    }
  }, [refresh, t])

  const togglePairing = useCallback(async(check: boolean) => {
    // 仅切换是否允许新设备配对：保留总开关与其他设置，已授权设备不受影响
    const s = await getSettings()
    const next: PeerCastSettings = { ...s, pairingEnabled: check }
    try {
      await applyPeerCastSettings(next)
      setPairingEnabled(check)
      void refresh()
      toast(t(check ? 'peer_cast_pairing_on_tip' : 'peer_cast_pairing_off_tip'))
    } catch (err: any) {
      toast(t('peer_cast_server_failed', { message: err?.message ?? '' }), 'long')
      void refresh()
    }
  }, [refresh, t])

  const handleRotateCode = useCallback(async() => {
    setPairCode(await rotatePairCode())
    toast(t('peer_cast_code_rotated'))
  }, [t])

  const handleCopyAddress = useCallback(() => {
    if (!localAddress) return
    // 展示与复制都用 ip:端口，与 B 端手动输入的格式一致
    clipboardWriteText(localAddress.replace(/^https?:\/\//i, ''))
    toast(t('peer_cast_address_copied'))
  }, [localAddress, t])

  const confirmRemoveAuth = useCallback(async() => {
    if (!pendingRemove) return
    await removeAuthorizedPeer(pendingRemove.deviceId)
    setAuthorized(await getAuthorizedPeers())
    setPendingRemove(null)
    toast(t('peer_cast_authorized_removed'))
  }, [pendingRemove, t])

  return (
    <View style={styles.page}>
      <TouchableOpacity style={styles.row} activeOpacity={0.5} onPress={() => { void toggleEnabled(!enabled) }}>
        <Text size={14} style={styles.rowLabel}>{t('peer_cast_server_enable')}</Text>
        <Icon name={enabled ? 'checkbox-marked' : 'checkbox-blank-outline'} size={18} color={theme['c-primary']} />
      </TouchableOpacity>
      <Text size={12} color={theme['c-font-label']} style={styles.desc}>{t('peer_cast_server_desc')}</Text>

      {enabled
        ? <>
            <TouchableOpacity style={styles.row} activeOpacity={0.5} onPress={() => { void togglePairing(!pairingEnabled) }}>
              <Text size={14} style={styles.rowLabel}>{t('peer_cast_pairing_enable')}</Text>
              <Icon name={pairingEnabled ? 'checkbox-marked' : 'checkbox-blank-outline'} size={18} color={theme['c-primary']} />
            </TouchableOpacity>
            <Text size={12} color={theme['c-font-label']} style={styles.desc}>{t('peer_cast_pairing_desc')}</Text>
          </>
        : null}

      {/* 本机地址仅在开放配对时展示：配对关闭后其他设备无需获知本机地址 */}
      {enabled && pairingEnabled && localAddress
        ? <TouchableOpacity style={styles.addressRow} activeOpacity={0.5} onPress={handleCopyAddress}>
            <Text size={12} color={theme['c-font-label']}>{t('peer_cast_local_address')}</Text>
            <Text size={13} style={styles.addressText}>{localAddress.replace(/^https?:\/\//i, '')}</Text>
            <IconMaterialIcons name="content-copy" size={15} color={theme['c-font-label']} />
          </TouchableOpacity>
        : null}

      {enabled && pairingEnabled
        ? <View style={{ ...styles.pairBox, borderTopColor: theme['c-border-background'] }}>
            <Text size={13} style={styles.pairTitle}>{t('peer_cast_pair_title', { s: remaining })}</Text>
            <Text size={26} style={styles.code}>{pairCode}</Text>
            <View style={styles.rotateBtn}>
              <SettingButton onPress={() => { void handleRotateCode() }}>{t('peer_cast_code_rotate')}</SettingButton>
            </View>
          </View>
        : null}

      {enabled && !pairingEnabled
        ? <Text size={12} color={theme['c-font-label']} style={styles.pairingOffHint}>{t('peer_cast_pairing_off_hint')}</Text>
        : null}

      {authorized.length
        ? <View style={{ ...styles.authBox, borderTopColor: theme['c-border-background'] }}>
            <Text size={13} style={styles.pairTitle}>{t('peer_cast_authorized_title')}</Text>
            <ScrollView style={styles.authList}>
              {authorized.map(peer => (
                <View key={peer.deviceId} style={styles.authRow}>
                  <Text size={13} style={styles.authName} numberOfLines={1}>{peer.name}</Text>
                  <TouchableOpacity activeOpacity={0.5} onPress={() => { setPendingRemove(peer); removeAlertRef.current?.setVisible(true) }}>
                    <Icon name="close" size={16} color={theme['c-font-label']} />
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          </View>
        : null}

      <ConfirmAlert
        ref={removeAlertRef}
        title={t('peer_cast_authorized_remove_title')}
        text={t('peer_cast_authorized_remove_tip', { name: pendingRemove?.name ?? '' })}
        cancelText={t('cancel')}
        confirmText={t('peer_cast_authorized_remove_confirm')}
        onConfirm={() => { void confirmRemoveAuth() }}
      />
    </View>
  )
})

const styles = createStyle({
  page: {
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  rowLabel: {
    flexShrink: 1,
  },
  desc: {
    lineHeight: 17,
    marginBottom: 10,
  },
  pairingOffHint: {
    lineHeight: 17,
  },
  pairBox: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 8,
    borderTopWidth: 0.5,
  },
  pairTitle: {
    marginBottom: 6,
    alignSelf: 'flex-start',
  },
  code: {
    marginTop: 8,
    letterSpacing: 4,
  },
  rotateBtn: {
    marginTop: 10,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    marginBottom: 8,
  },
  addressText: {
    flexShrink: 1,
    letterSpacing: 0.5,
  },
  authBox: {
    marginTop: 10,
    borderTopWidth: 0.5,
    paddingTop: 10,
  },
  authList: {
    maxHeight: 160,
  },
  authRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  authName: {
    flexShrink: 1,
  },
})
