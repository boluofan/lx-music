import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { ScrollView, TextInput, TouchableOpacity, View } from 'react-native'
import { Icon } from '@/components/common/Icon'
import IconMaterialIcons from 'react-native-vector-icons/MaterialIcons'
import Popup, { type PopupProps, type PopupType } from '@/components/common/Popup'
import Text from '@/components/common/Text'
import Button from '@/components/common/Button'
import { useI18n } from '@/lang'
import { useTheme } from '@/store/theme/hook'
import { createStyle, toast } from '@/utils/tools'
import playerState from '@/store/player/state'
import { applyPeerCastSettings, castToPeer, fetchPeerStatus, getIdentity, getPairedPeers, getSettings, pairWithDevice, probePeer, sendRemoteCommand, unpairPeer, useActivePeer, usePeerDevices, setActivePeer } from './index'
import { syncActivePeer } from './session'
import type { PairedPeer, PeerDevice, PeerPlaybackStatus } from './types'

export interface PeerCastModalType {
  show: () => void
}

interface PairTarget {
  ip: string
  port: number
  name: string
}

/** B 端（控制端）弹窗：发现设备 → 申请配对（输配对码）→ 投送当前歌曲 → 遥控 */
const PeerCastModal = forwardRef<PeerCastModalType, { position?: PopupProps['position'] }>(({ position = 'left' }, ref) => {
  const popupRef = useRef<PopupType>(null)
  const [visible, setVisible] = useState(false)
  const [paired, setPaired] = useState<PairedPeer[]>([])
  const [manualAddress, setManualAddress] = useState('')
  const [pairTarget, setPairTarget] = useState<PairTarget | null>(null)
  const [pairCode, setPairCode] = useState('')
  const [pairing, setPairing] = useState(false)
  const [status, setStatus] = useState<PeerPlaybackStatus | null>(null)
  const devices = usePeerDevices()
  const activePeer = useActivePeer()
  const theme = useTheme()
  const t = useI18n()

  const loadPaired = useCallback(async() => {
    const list = await getPairedPeers()
    setPaired(list)
    await syncActivePeer()
  }, [])

  const refreshStatus = useCallback(async(peer: PairedPeer) => {
    try {
      setStatus(await fetchPeerStatus(peer))
    } catch {
      setStatus(null)
    }
  }, [])

  useImperativeHandle(ref, () => ({
    show() {
      if (!visible) {
        setVisible(true)
        requestAnimationFrame(() => { popupRef.current?.setVisible(true) })
      } else popupRef.current?.setVisible(true)
      void loadPaired()
      // 进入弹窗时确保已开启设备发现
      void getSettings().then(async(s) => {
        if (!s.discoveryEnabled) await applyPeerCastSettings({ ...s, discoveryEnabled: true })
      })
    },
  }))

  useEffect(() => {
    if (activePeer) void refreshStatus(activePeer)
    else setStatus(null)
  }, [activePeer, refreshStatus])

  /** 选中未配对设备，弹出配对码输入 */
  const handleRequestPair = useCallback((target: PairTarget) => {
    setPairTarget(target)
    setPairCode('')
  }, [])

  /** 提交配对码完成配对 */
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
      await loadPaired()
      setActivePeer(peer)
      setPairTarget(null)
      setPairCode('')
      toast(t('peer_cast_pair_success', { name: peer.name }))
    } catch (err: any) {
      toast(t('peer_cast_pair_failed', { message: err?.message ?? '' }), 'long')
    } finally {
      setPairing(false)
    }
  }, [pairTarget, pairCode, loadPaired, t])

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
      handleRequestPair({ ip: parsed.ip, port: parsed.port, name: info.name })
    } catch (err: any) {
      toast(t('peer_cast_probe_failed', { message: err?.message ?? '' }), 'long')
    }
  }, [manualAddress, handleRequestPair, t])

  /** 投送当前播放歌曲 */
  const handleCast = useCallback(async() => {
    if (!activePeer) return
    const raw = playerState.playMusicInfo.musicInfo
    if (!raw) {
      toast(t('peer_cast_no_song'), 'long')
      return
    }
    const musicInfo = 'progress' in raw ? raw.metadata.musicInfo : raw
    try {
      await castToPeer(activePeer, musicInfo)
      toast(t('peer_cast_cast_success', { name: activePeer.name }))
      void refreshStatus(activePeer)
    } catch (err: any) {
      toast(t('peer_cast_cast_failed', { message: err?.message ?? '' }), 'long')
    }
  }, [activePeer, refreshStatus, t])

  const handleCommand = useCallback(async(action: 'play' | 'pause' | 'next' | 'prev', value?: number) => {
    if (!activePeer) return
    try {
      await sendRemoteCommand(activePeer, { action, value })
      setTimeout(() => { void refreshStatus(activePeer) }, 300)
    } catch (err: any) {
      toast(t('peer_cast_control_failed', { message: err?.message ?? '' }), 'long')
    }
  }, [activePeer, refreshStatus, t])

  const handleSeek = useCallback(async(seconds: number) => {
    if (!activePeer) return
    try {
      await sendRemoteCommand(activePeer, { action: 'seek', value: seconds })
      void refreshStatus(activePeer)
    } catch (err: any) {
      toast(t('peer_cast_control_failed', { message: err?.message ?? '' }), 'long')
    }
  }, [activePeer, refreshStatus, t])

  const handleUnpair = useCallback(async(peer: PairedPeer) => {
    await unpairPeer(peer)
    await loadPaired()
    toast(t('peer_cast_unpaired'))
  }, [loadPaired, t])

  // 配对状态改变时刷新已配对列表
  useEffect(() => { if (visible) void loadPaired() }, [visible, loadPaired])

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
                    <Button onPress={() => { setPairTarget(null) }}>
                      <Text size={13} color={theme['c-button-font']}>{t('cancel')}</Text>
                    </Button>
                    <Button onPress={() => { void handleConfirmPair() }} disabled={pairing}>
                      <Text size={13} color={theme['c-button-font']}>{t('peer_cast_pair_confirm')}</Text>
                    </Button>
                  </View>
                </View>
              : null}

            {/* 已配对设备：选中后可投送与遥控 */}
            {paired.length
              ? <View style={styles.section}>
                  <Text size={13} style={styles.sectionTitle}>{t('peer_cast_paired_title')}</Text>
                  <ScrollView style={styles.list}>
                    {paired.map(peer => {
                      const active = activePeer?.deviceId === peer.deviceId
                      return (
                        <View key={peer.deviceId} style={styles.peerRow}>
                          <TouchableOpacity style={styles.peerMain} activeOpacity={0.5} onPress={() => { setActivePeer(peer) }}>
                            <Icon name={active ? 'checkbox-marked' : 'checkbox-blank-outline'} size={17} color={theme['c-primary']} />
                            <Text size={14} style={styles.peerName} numberOfLines={1}>{peer.name}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity activeOpacity={0.5} onPress={() => { void handleUnpair(peer) }}>
                            <Icon name="close" size={16} color={theme['c-font-label']} />
                          </TouchableOpacity>
                        </View>
                      )
                    })}
                  </ScrollView>
                </View>
              : null}

            {/* 当前目标：投送当前歌曲 + 遥控 */}
            {activePeer
              ? <View style={styles.controlBox}>
                  <Text size={13} style={styles.sectionTitle}>{t('peer_cast_control_title', { name: activePeer.name })}</Text>
                  {status
                    ? <Text size={12} color={theme['c-font-label']} style={styles.nowPlaying} numberOfLines={1}>
                        {status.name ? `${status.name}${status.singer ? ` - ${status.singer}` : ''}` : t('peer_cast_idle')}
                        {`  ${formatTime(status.progress)} / ${formatTime(status.duration)}`}
                      </Text>
                    : null}
                  <Button onPress={() => { void handleCast() }}>
                    <Text size={14} color={theme['c-button-font']}>{t('peer_cast_cast_current')}</Text>
                  </Button>
                  <View style={styles.controls}>
                    <TouchableOpacity style={styles.ctrlBtn} activeOpacity={0.5} onPress={() => { void handleCommand('prev') }}>
                      <Icon name="prevMusic" color={theme['c-font']} rawSize={22} />
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.ctrlBtn} activeOpacity={0.5} onPress={() => { void handleCommand(status?.playing ? 'pause' : 'play') }}>
                      <Icon name={status?.playing ? 'pause' : 'play'} color={theme['c-font']} rawSize={22} />
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.ctrlBtn} activeOpacity={0.5} onPress={() => { void handleCommand('next') }}>
                      <Icon name="nextMusic" color={theme['c-font']} rawSize={22} />
                    </TouchableOpacity>
                  </View>
                  {status && status.duration > 0
                    ? <View style={styles.seekRow}>
                        <TouchableOpacity activeOpacity={0.5} onPress={() => { void handleSeek(Math.max(0, status.progress - 10)) }}>
                          <Text size={13} color={theme['c-font-label']}>-10s</Text>
                        </TouchableOpacity>
                        <TouchableOpacity activeOpacity={0.5} onPress={() => { void handleSeek(Math.min(status.duration, status.progress + 10)) }}>
                          <Text size={13} color={theme['c-font-label']}>+10s</Text>
                        </TouchableOpacity>
                      </View>
                    : null}
                </View>
              : null}

            {/* 发现到的附近设备 */}
            <View style={styles.section}>
              <Text size={13} style={styles.sectionTitle}>{t('peer_cast_nearby_title')}</Text>
              {devices.length
                ? <ScrollView style={styles.list}>
                    {devices.map((device: PeerDevice) => {
                      const isPaired = paired.some(p => p.deviceId === device.deviceId)
                      return (
                        <View key={device.deviceId} style={styles.peerRow}>
                          <View style={styles.peerMain}>
                            <IconMaterialIcons name="cast" size={17} color={theme['c-primary']} />
                            <Text size={14} style={styles.peerName} numberOfLines={1}>{device.name || device.ip}</Text>
                          </View>
                          {isPaired
                            ? <Text size={12} color={theme['c-font-label']}>{t('peer_cast_paired_tag')}</Text>
                            : <TouchableOpacity activeOpacity={0.5} onPress={() => { handleRequestPair({ ip: device.ip, port: device.port, name: device.name }) }}>
                                <Text size={13} color={theme['c-primary']}>{t('peer_cast_pair_btn')}</Text>
                              </TouchableOpacity>}
                        </View>
                      )
                    })}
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
              <Button onPress={() => { void handleProbe() }}>
                <Text size={13} color={theme['c-button-font']}>{t('peer_cast_manual_btn')}</Text>
              </Button>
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

const formatTime = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

PeerCastModal.displayName = 'PeerCastModal'

const styles = createStyle({
  page: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    minWidth: 300,
    maxWidth: 420,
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
  controlBox: {
    marginBottom: 12,
    padding: 10,
    borderRadius: 6,
  },
  nowPlaying: {
    marginBottom: 8,
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
    marginTop: 10,
  },
  ctrlBtn: {
    padding: 6,
  },
  seekRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
    marginTop: 6,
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
