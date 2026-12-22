import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, TouchableOpacity, View } from 'react-native'
import { Icon } from '@/components/common/Icon'
import IconMaterialIcons from 'react-native-vector-icons/MaterialIcons'
import Button from '@/components/common/Button'
import ConfirmAlert, { type ConfirmAlertType } from '@/components/common/ConfirmAlert'
import Text from '@/components/common/Text'
import { useI18n } from '@/lang'
import { useTheme } from '@/store/theme/hook'
import { clipboardWriteText, createStyle, toast } from '@/utils/tools'
import { applyPeerCastSettings, getAuthorizedPeers, getPairCodeState, getServerAddress, getSettings, rotatePairCode } from './index'
import { removeAuthorizedPeer } from './storage'
import type { AuthorizedPeer, PeerCastSettings } from './types'

/** A 端（被控端）设置：打开开放配对后常驻服务并广播心跳，展示配对码供 B 端输入 */
export default memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const [enabled, setEnabled] = useState(false)
  const [pairCode, setPairCode] = useState('')
  const [remaining, setRemaining] = useState(60)
  const [localAddress, setLocalAddress] = useState<string | null>(null)
  const [authorized, setAuthorized] = useState<AuthorizedPeer[]>([])
  const [pendingRemove, setPendingRemove] = useState<AuthorizedPeer | null>(null)
  const removeAlertRef = useRef<ConfirmAlertType>(null)

  const refresh = useCallback(async() => {
    const [s, peers] = await Promise.all([getSettings(), getAuthorizedPeers()])
    setEnabled(s.serverEnabled)
    setAuthorized(peers)
    setLocalAddress(getServerAddress())
    // 总开关关闭时不读取配对码（getPairCodeState 会自动生成），保持清空状态
    if (s.serverEnabled) {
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
    // 打开开关时同时常驻服务（可被发现/配对）并监听附近设备（本端也能发现别人）
    const next: PeerCastSettings = { serverEnabled: check, discoveryEnabled: check }
    try {
      await applyPeerCastSettings(next)
      setEnabled(check)
      void refresh()
      toast(t(check ? 'peer_cast_server_on_tip' : 'peer_cast_server_off_tip'))
    } catch (err: any) {
      toast(t('peer_cast_server_failed', { message: err?.message ?? '' }), 'long')
      setEnabled(false)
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

      {enabled && localAddress
        ? <TouchableOpacity style={styles.addressRow} activeOpacity={0.5} onPress={handleCopyAddress}>
            <Text size={12} color={theme['c-font-label']}>{t('peer_cast_local_address')}</Text>
            <Text size={13} style={styles.addressText}>{localAddress.replace(/^https?:\/\//i, '')}</Text>
            <IconMaterialIcons name="content-copy" size={15} color={theme['c-font-label']} />
          </TouchableOpacity>
        : null}

      {enabled
        ? <View style={{ ...styles.pairBox, borderTopColor: theme['c-border-background'] }}>
            <Text size={13} style={styles.pairTitle}>{t('peer_cast_pair_title', { s: remaining })}</Text>
            <Text size={26} style={styles.code}>{pairCode}</Text>
            <View style={styles.rotateBtn}>
              <Button onPress={() => { void handleRotateCode() }}>
                <Text size={13} color={theme['c-button-font']}>{t('peer_cast_code_rotate')}</Text>
              </Button>
            </View>
          </View>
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
