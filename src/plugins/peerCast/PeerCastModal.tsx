import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { ScrollView, TextInput, TouchableOpacity, View } from 'react-native'
import IconMaterialIcons from 'react-native-vector-icons/MaterialIcons'
import Popup, { type PopupProps, type PopupType } from '@/components/common/Popup'
import Text from '@/components/common/Text'
import SettingButton from '@/screens/Home/Views/Setting/components/Button'
import { useI18n } from '@/lang'
import { useTheme } from '@/store/theme/hook'
import { createStyle, toast } from '@/utils/tools'
import { applyPeerCastSettings, getIdentity, getPairedPeers, getSettings, pairWithDevice, probePeer, usePeerDevices, setActivePeer } from './index'
import { refreshPairedLinks } from './connection'
import { exitPeerCastRemote } from './remote'
import { isPeerCastRemoteActive } from './remoteFlag'
import type { PeerDevice } from './types'

export interface PeerCastModalType {
  show: () => void
}

interface PairTarget {
  ip: string
  port: number
  name: string
}

/** B 端（控制端）配对弹窗：发现附近设备或手输地址 → 输配对码配对 → 设为当前控制目标 */
const PeerCastModal = forwardRef<PeerCastModalType, { position?: PopupProps['position'] }>(({ position = 'bottom' }, ref) => {
  const popupRef = useRef<PopupType>(null)
  const [visible, setVisible] = useState(false)
  const [manualAddress, setManualAddress] = useState('')
  const [pairTarget, setPairTarget] = useState<PairTarget | null>(null)
  const [pairCode, setPairCode] = useState('')
  const [pairing, setPairing] = useState(false)
  const [selfId, setSelfId] = useState<string | null>(null)
  const [pairedIds, setPairedIds] = useState<string[]>([])
  const devices = usePeerDevices()
  const theme = useTheme()
  const t = useI18n()

  // 附近设备列表过滤本机与已配对设备，避免重复配对或把本机当成目标
  const nearbyDevices = useMemo(() => {
    const pairedSet = new Set(pairedIds)
    return devices.filter(device => device.deviceId !== selfId && !pairedSet.has(device.deviceId))
  }, [devices, selfId, pairedIds])

  const loadFilters = useCallback(async() => {
    const [identity, peers] = await Promise.all([getIdentity(), getPairedPeers()])
    setSelfId(identity.deviceId)
    setPairedIds(peers.map(p => p.deviceId))
  }, [])

  useEffect(() => { void loadFilters() }, [loadFilters])

  useImperativeHandle(ref, () => ({
    show() {
      if (!visible) {
        setVisible(true)
        requestAnimationFrame(() => { popupRef.current?.setVisible(true) })
      } else popupRef.current?.setVisible(true)
      // 打开弹窗时刷新配对过滤与已配对设备连接状态
      void loadFilters()
      void refreshPairedLinks()
      // 进入弹窗时确保已开启设备发现
      void getSettings().then(async(s) => {
        if (!s.discoveryEnabled) await applyPeerCastSettings({ ...s, discoveryEnabled: true })
      })
    },
  }))

  /** 选中未配对设备，弹出配对码输入 */
  const handleRequestPair = useCallback((target: PairTarget) => {
    setPairTarget(target)
    setPairCode('')
  }, [])

  /** 提交配对码完成配对，并设为当前控制目标 */
  const handleConfirmPair = useCallback(async() => {
    if (!pairTarget) return
    const code = pairCode.trim()
    if (!code) {
      toast(t('peer_cast_code_required'), 'long')
      return
    }
    setPairing(true)
    try {
      const peer = await pairWithDevice(pairTarget, code)
      if (isPeerCastRemoteActive()) exitPeerCastRemote()
      setActivePeer(peer)
      setPairTarget(null)
      setPairCode('')
      // 配对成功后立即从附近设备列表移除，并更新在线状态
      setPairedIds(prev => prev.includes(peer.deviceId) ? prev : [...prev, peer.deviceId])
      void refreshPairedLinks()
      toast(t('peer_cast_pair_success', { name: peer.name }))
    } catch (err: any) {
      toast(t('peer_cast_pair_failed', { message: err?.message ?? '' }), 'long')
    } finally {
      setPairing(false)
    }
  }, [pairTarget, pairCode, t])

  /** 手动输入地址（发现不可用时兜底） */
  const handleProbe = useCallback(async() => {
    const raw = manualAddress.trim()
    if (!raw) return
    // RN 内置 URL 未实现 hostname/port，所以自行解析 host:port
    const parsed = parseHostPort(raw)
    if (!parsed) {
      toast(t('peer_cast_probe_failed', { message: t('peer_cast_invalid_address') }), 'long')
      return
    }
    const address = `http://${parsed.ip}:${parsed.port}`
    try {
      const info = await probePeer(address)
      const identity = await getIdentity()
      // 禁止把本机当成目标配对（同一台设备既开启总开关又打开控制弹窗时会出现）
      if (info.deviceId === identity.deviceId) {
        toast(t('peer_cast_self_not_allowed'), 'long')
        return
      }
      const peers = await getPairedPeers()
      if (peers.some(peer => peer.deviceId === info.deviceId)) {
        toast(t('peer_cast_already_paired'), 'long')
        return
      }
      handleRequestPair({ ip: parsed.ip, port: parsed.port, name: info.name })
    } catch (err: any) {
      toast(t('peer_cast_probe_failed', { message: err?.message ?? '' }), 'long')
    }
  }, [manualAddress, handleRequestPair, t])

  return visible
    ? (
        <Popup ref={popupRef} title={t('peer_cast_title')} position={position} onHide={() => { setPairTarget(null) }}>
          <View style={styles.page}>
            {pairTarget
              ? <View style={styles.pairPanel}>
                  <Text size={14} style={styles.sectionTitle}>{t('peer_cast_pair_with', { name: pairTarget.name || pairTarget.ip })}</Text>
                  <Text size={12} color={theme['c-font-label']} style={styles.desc}>{t('peer_cast_pair_code_hint')}</Text>
                  <TextInput
                    style={{ ...styles.codeInput, color: theme['c-font'], borderColor: theme['c-border-background'] }}
                    value={pairCode}
                    onChangeText={setPairCode}
                    placeholder={t('peer_cast_pair_code_placeholder')}
                    placeholderTextColor={theme['c-font-label']}
                    keyboardType="number-pad"
                    maxLength={6}
                    autoFocus
                  />
                  <View style={styles.btnRow}>
                    <SettingButton onPress={() => { setPairTarget(null) }}>{t('cancel')}</SettingButton>
                    <SettingButton onPress={() => { void handleConfirmPair() }} disabled={pairing}>{t('peer_cast_pair_confirm')}</SettingButton>
                  </View>
                </View>
              : null}

            {/* 发现到的附近设备（已过滤本机与已配对设备） */}
            <View style={styles.section}>
              <Text size={13} style={styles.sectionTitle}>{t('peer_cast_nearby_title')}</Text>
              {nearbyDevices.length
                ? <ScrollView style={styles.list}>
                    {nearbyDevices.map((device: PeerDevice) => (
                      <View key={device.deviceId} style={styles.peerRow}>
                        <View style={styles.peerMain}>
                          <IconMaterialIcons name="cast" size={17} color={theme['c-primary']} />
                          <Text size={14} style={styles.peerName} numberOfLines={1}>{device.name || device.ip}</Text>
                        </View>
                        <TouchableOpacity activeOpacity={0.5} onPress={() => { handleRequestPair({ ip: device.ip, port: device.port, name: device.name }) }}>
                          <Text size={13} color={theme['c-primary']}>{t('peer_cast_pair_btn')}</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </ScrollView>
                : <Text size={12} color={theme['c-font-label']} style={styles.desc}>{t('peer_cast_no_device')}</Text>}
            </View>

            {/* 手动输入地址兜底 */}
            <View style={styles.manualBox}>
              <TextInput
                style={{ ...styles.addressInput, color: theme['c-font'], borderColor: theme['c-border-background'] }}
                value={manualAddress}
                onChangeText={setManualAddress}
                placeholder={t('peer_cast_manual_placeholder')}
                placeholderTextColor={theme['c-font-label']}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <SettingButton onPress={() => { void handleProbe() }}>{t('peer_cast_manual_btn')}</SettingButton>
            </View>
          </View>
        </Popup>
      )
    : null
})

/** 解析手动输入的 host:port，兼容带 http(s):// 前缀与结尾斜杠 */
const parseHostPort = (input: string): { ip: string, port: number } | null => {
  const match = input.trim().match(/^(?:https?:\/\/)?([^/:]+)(?::(\d+))?(?:\/.*)?$/i)
  if (!match) return null
  const ip = match[1]
  const port = match[2] ? Number(match[2]) : 18931
  if (!ip || port <= 0 || port > 65535) return null
  return { ip, port }
}

PeerCastModal.displayName = 'PeerCastModal'

const styles = createStyle({
  page: {
    width: '100%',
    paddingHorizontal: 15,
    paddingTop: 8,
    paddingBottom: 15,
  },
  section: {
    marginBottom: 12,
  },
  sectionTitle: {
    marginBottom: 6,
  },
  desc: {
    lineHeight: 17,
    marginBottom: 8,
  },
  list: {
    maxHeight: 180,
  },
  peerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  peerMain: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: 8,
  },
  peerName: {
    flexShrink: 1,
  },
  pairPanel: {
    marginBottom: 12,
    paddingBottom: 10,
  },
  codeInput: {
    borderWidth: 0.5,
    borderRadius: 4,
    height: 36,
    paddingHorizontal: 10,
    fontSize: 18,
    marginBottom: 10,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  manualBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  addressInput: {
    flex: 1,
    borderWidth: 0.5,
    borderRadius: 4,
    height: 34,
    paddingHorizontal: 8,
    fontSize: 13,
  },
})

export default PeerCastModal
