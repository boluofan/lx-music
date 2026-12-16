import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react'
import { ScrollView, TouchableOpacity, View } from 'react-native'
import { Icon } from '@/components/common/Icon'
import Popup, { type PopupProps, type PopupType } from '@/components/common/Popup'
import Button from '@/components/common/Button'
import Slider from '@/components/common/Slider'
import Text from '@/components/common/Text'
import { useI18n } from '@/lang'
import { useTheme } from '@/store/theme/hook'
import { createStyle, toast } from '@/utils/tools'
import DlnaIcon from './DlnaIcon'
import { discoverDevices } from './discovery'
import { castToDevice, disconnectDlna, setDlnaVolume, stopDlna, toggleDlnaPlay, useDlnaSession } from './session'
import type { DlnaDevice } from './types'

export interface DlnaModalType {
  show: () => void
}

interface DlnaModalProps {
  position?: PopupProps['position']
}

const DlnaModal = forwardRef<DlnaModalType, DlnaModalProps>(({ position = 'left' }, ref) => {
  const popupRef = useRef<PopupType>(null)
  const [visible, setVisible] = useState(false)
  const [devices, setDevices] = useState<DlnaDevice[]>([])
  const [loading, setLoading] = useState(false)
  const session = useDlnaSession()
  const theme = useTheme()
  const t = useI18n()

  const scan = useCallback(async() => {
    setLoading(true)
    const found = await discoverDevices()
    setDevices(found)
    setLoading(false)
  }, [])

  useImperativeHandle(ref, () => ({
    show() {
      if (!visible) {
        setVisible(true)
        requestAnimationFrame(() => { popupRef.current?.setVisible(true) })
      } else popupRef.current?.setVisible(true)
      void scan()
    },
  }))

  const connect = useCallback(async(device: DlnaDevice) => {
    if (session.device?.id === device.id) return
    const success = await castToDevice(device)
    if (!success) {
      toast(t('dlna_cast_failed'), 'long')
      return
    }
    toast(t('dlna_connected_tip'), 'long')
  }, [session.device, t])

  return visible
    ? (
        <Popup
          ref={popupRef}
          title={t('dlna_title')}
          position={position}
          onHide={() => { setLoading(false) }}
        >
          <View style={styles.page}>
            <View style={styles.toolbar}>
              <Text size={12} color={theme['c-font-label']} style={styles.desc} numberOfLines={2}>
                {t('dlna_desc')}
              </Text>
              <TouchableOpacity style={styles.rescanBtn} activeOpacity={0.5} onPress={() => { void scan() }}>
                <Icon name="search-2" size={16} color={theme['c-font-label']} />
                <Text size={12} color={theme['c-font-label']}>{t('dlna_rescan')}</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.list}>
              {loading
                ? <Text size={13} color={theme['c-font-label']} style={styles.state}>{t('dlna_searching')}</Text>
                : devices.length === 0
                  ? <Text size={13} color={theme['c-font-label']} style={styles.state}>{t('dlna_no_device')}</Text>
                  : devices.map(device => {
                    const connected = session.device?.id === device.id
                    return (
                      <TouchableOpacity key={device.id} style={styles.device} activeOpacity={0.5} onPress={() => { void connect(device) }}>
                        <DlnaIcon active={connected} size={20} />
                        <Text size={14} style={styles.deviceName} numberOfLines={1}>{device.name}</Text>
                        {connected
                          ? <Icon name="checkbox-marked" size={17} color={theme['c-primary']} />
                          : null}
                      </TouchableOpacity>
                    )
                  })}
            </ScrollView>

            {session.device
              ? (
                  <View style={styles.bottom}>
                    <Text size={12} color={theme['c-font-label']}>{t('dlna_now_playing')}</Text>
                    <Text size={15} numberOfLines={1} style={styles.songName}>
                      {session.title}{session.artist ? ` - ${session.artist}` : ''}
                    </Text>
                    <View style={styles.controls}>
                      <Button style={styles.controlBtn} onPress={() => { void toggleDlnaPlay() }}>
                        <Icon name={session.playing ? 'pause' : 'play'} size={18} color={theme['c-primary']} />
                      </Button>
                      <Button style={styles.controlBtn} onPress={() => { void stopDlna() }}>
                        <Text size={13} color={theme['c-font-label']}>{t('dlna_stop')}</Text>
                      </Button>
                      <Button style={styles.controlBtn} onPress={() => { void disconnectDlna() }}>
                        <Text size={13} color={theme['c-font-label']}>{t('dlna_disconnect')}</Text>
                      </Button>
                    </View>
                    <View style={styles.volumeRow}>
                      <Icon name="volume-medium" size={16} color={theme['c-font-label']} />
                      <Slider minimumValue={0} maximumValue={100} step={1} value={session.volume} onSlidingComplete={setDlnaVolume} />
                    </View>
                  </View>
                )
              : null}
          </View>
        </Popup>
      )
    : null
})

DlnaModal.displayName = 'DlnaModal'

const styles = createStyle({
  page: {
    flex: 1,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 8,
    gap: 10,
  },
  desc: {
    flex: 1,
    lineHeight: 18,
  },
  rescanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  list: {
    flex: 1,
  },
  state: {
    paddingTop: 40,
    paddingHorizontal: 16,
    textAlign: 'center',
  },
  device: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  deviceName: {
    flex: 1,
  },
  bottom: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  songName: {
    paddingVertical: 4,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 8,
  },
  controlBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  volumeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
})

export default DlnaModal
