import { memo, useCallback, useEffect, useState } from 'react'

import { View } from 'react-native'

import Section from '../../components/Section'
import InputItem from '../../components/InputItem'
import Button from '../../components/Button'
import Text from '@/components/common/Text'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang/i18n'
import { useSettingValue } from '@/store/setting/hook'
import { updateSetting } from '@/core/common'
import { setApiSource } from '@/core/apiSource'
import { getLxServerStatus, LXSERVER_API_ID, setVerifiedUsername, verifyLxServer } from '@/core/lxserver'
import { createStyle, toast } from '@/utils/tools'

export default memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const address = useSettingValue('lxserver.address')
  const token = useSettingValue('lxserver.token')
  const apiSource = useSettingValue('common.apiSource')
  const [testing, setTesting] = useState(false)
  const [status, setStatus] = useState(getLxServerStatus)

  useEffect(() => {
    const handleApiSourceUpdated = () => { setStatus(getLxServerStatus()) }
    global.state_event.on('apiSourceUpdated', handleApiSourceUpdated)
    return () => {
      global.state_event.off('apiSourceUpdated', handleApiSourceUpdated)
    }
  }, [])

  const handleAddressChanged = useCallback((value: string, callback: (value: string) => void) => {
    const newAddress = value.trim().replace(/\/+$/, '')
    if (newAddress && !/^https?:\/\//i.test(newAddress)) {
      toast(t('setting_lxserver_address_error'), 'long')
      callback(address)
      return
    }
    updateSetting({ 'lxserver.address': newAddress })
    callback(newAddress)
  }, [address, t])

  const handleTokenChanged = useCallback((value: string, callback: (value: string) => void) => {
    const newToken = value.trim()
    updateSetting({ 'lxserver.token': newToken })
    callback(newToken)
  }, [])

  const handleTest = useCallback(async() => {
    if (testing) return
    setTesting(true)
    try {
      const result = await verifyLxServer(address, token)
      setVerifiedUsername(result.username)
      setStatus({
        status: 'connected',
        message: t('setting_lxserver_connected_as', { name: result.username ?? '' }),
      })
      toast(t('setting_lxserver_test_success'))
    } catch (err: any) {
      const message = err?.message ?? String(err)
      setStatus({ status: 'failed', message })
      toast(t('setting_lxserver_test_failed', { message }), 'long')
    } finally {
      setTesting(false)
    }
  }, [address, token, testing, t])

  return (
    <Section title={t('setting_lxserver_title')}>
      <Text size={13} color={theme['c-500']} style={styles.desc}>{t('setting_lxserver_desc')}</Text>
      <InputItem
        value={address}
        label={t('setting_lxserver_address_label')}
        placeholder={t('setting_lxserver_address_placeholder')}
        inputMode="url"
        autoCapitalize="none"
        autoCorrect={false}
        onChanged={handleAddressChanged}
      />
      <InputItem
        value={token}
        label={t('setting_lxserver_token_label')}
        placeholder={t('setting_lxserver_token_placeholder')}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        onChanged={handleTokenChanged}
      />
      <View style={styles.btn}>
        <Button disabled={testing || !address || !token} onPress={handleTest}>
          {testing ? t('setting_lxserver_btn_testing') : t('setting_lxserver_btn_test')}
        </Button>
        {apiSource != LXSERVER_API_ID
          ? <Button disabled={!address || !token} onPress={() => { setApiSource(LXSERVER_API_ID) }}>{t('setting_lxserver')}</Button>
          : null}
      </View>
      {status.message
        ? <Text size={13} color={status.status == 'failed' ? '#f44336' : theme['c-500']} style={styles.status}>{status.message}</Text>
        : null}
    </Section>
  )
})

const styles = createStyle({
  desc: {
    paddingLeft: 25,
    marginBottom: 10,
  },
  btn: {
    marginTop: 5,
    flexDirection: 'row',
  },
  status: {
    paddingLeft: 25,
    marginTop: 8,
  },
})
