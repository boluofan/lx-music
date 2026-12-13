import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'

import { View } from 'react-native'

import Text from '@/components/common/Text'
import Input from '@/components/common/Input'
import Button from '@/components/common/Button'
import Dialog, { type DialogType } from '@/components/common/Dialog'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang/i18n'
import { useSettingValue } from '@/store/setting/hook'
import { updateSetting } from '@/core/common'
import { getLxServerStatus, getLxServerVerifiedKey, setVerifiedUsername, verifyLxServer } from '@/core/lxserver'
import { createStyle, toast } from '@/utils/tools'

export interface LxServerModalType {
  show: () => void
}

export default forwardRef<LxServerModalType, {}>((props, ref) => {
  const dialogRef = useRef<DialogType>(null)
  const [visible, setVisible] = useState(false)
  const t = useI18n()
  const theme = useTheme()
  const address = useSettingValue('lxserver.address')
  const token = useSettingValue('lxserver.token')
  const [testing, setTesting] = useState(false)
  const [status, setStatus] = useState(getLxServerStatus)
  // 输入框实时值：确认按钮与测试都据此判断，避免依赖失焦才写入的设置项
  const [addressInput, setAddressInput] = useState(address)
  const [tokenInput, setTokenInput] = useState(token)

  useEffect(() => { setAddressInput(address) }, [address])
  useEffect(() => { setTokenInput(token) }, [token])

  useEffect(() => {
    const handleApiSourceUpdated = () => { setStatus(getLxServerStatus()) }
    global.state_event.on('apiSourceUpdated', handleApiSourceUpdated)
    return () => {
      global.state_event.off('apiSourceUpdated', handleApiSourceUpdated)
    }
  }, [])

  const handleShow = () => {
    setStatus(getLxServerStatus())
    dialogRef.current?.setVisible(true)
  }
  useImperativeHandle(ref, () => ({
    show() {
      if (visible) handleShow()
      else {
        setVisible(true)
        requestAnimationFrame(() => {
          handleShow()
        })
      }
    },
  }))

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
    const finalAddress = addressInput.trim().replace(/\/+$/, '')
    const finalToken = tokenInput.trim()
    setTesting(true)
    try {
      const result = await verifyLxServer(finalAddress, finalToken)
      setVerifiedUsername(result.username, finalAddress, finalToken)
      // 测试通过时把实时输入一并写入存储，保证地址/token 与验证标识一致，
      // 否则输入框未失焦时存储仍是旧值，导致外层勾选框因校验不匹配而不显示
      updateSetting({
        'lxserver.address': finalAddress,
        'lxserver.token': finalToken,
        'lxserver.verifiedKey': getLxServerVerifiedKey(finalAddress, finalToken),
      })
      setStatus({
        status: 'connected',
        message: t('setting_lxserver_connected_as', { name: result.username ?? '' }),
      })
      toast(t('setting_lxserver_test_success'))
      // 测试通过后自动关闭弹窗，避免遮挡下方内容
      dialogRef.current?.setVisible(false)
    } catch (err: any) {
      const message = err?.message ?? String(err)
      setStatus({ status: 'failed', message })
      toast(t('setting_lxserver_test_failed', { message }), 'long')
    } finally {
      setTesting(false)
    }
  }, [addressInput, tokenInput, testing, t])

  return visible
    ? (
        <Dialog ref={dialogRef} title={t('setting_lxserver_title')}>
          <View style={styles.content}>
            <Text size={13} color={theme['c-500']} style={styles.desc}>{t('setting_lxserver_desc')}</Text>

            <Field
              label={t('setting_lxserver_address_label')}
              value={address}
              placeholder={t('setting_lxserver_address_placeholder')}
              inputMode="url"
              autoCapitalize="none"
              autoCorrect={false}
              onChanged={handleAddressChanged}
              onValueChange={setAddressInput}
            />
            <Field
              label={t('setting_lxserver_token_label')}
              value={token}
              placeholder={t('setting_lxserver_token_placeholder')}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              onChanged={handleTokenChanged}
              onValueChange={setTokenInput}
            />

            <Button
              style={{ ...styles.testBtn, backgroundColor: theme['c-button-background'] }}
              disabled={testing || !addressInput.trim() || !tokenInput.trim()}
              onPress={handleTest}
            >
              <Text size={14} color={theme['c-button-font']}>
                {testing ? t('setting_lxserver_btn_testing') : t('setting_lxserver_btn_test')}
              </Text>
            </Button>

            {status.message
              ? <Text size={13} color={status.status == 'failed' ? '#f44336' : theme['c-500']} style={styles.status}>{status.message}</Text>
              : null}
          </View>
        </Dialog>
      )
    : null
})

const Field = ({ label, value, onChanged, onValueChange, ...inputProps }: {
  label: string
  value: string
  onChanged: (value: string, callback: (value: string) => void) => void
  onValueChange: (value: string) => void
  [key: string]: any
}) => {
  const [text, setText] = useState(value)
  const textRef = useRef(value)
  const theme = useTheme()

  useEffect(() => {
    if (value != text) {
      setText(value)
      textRef.current = value
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const save = () => {
    onChanged(text, (newValue: string) => {
      const next = String(newValue)
      setText(next)
      textRef.current = next
    })
  }

  return (
    <View style={styles.field}>
      <Text size={14} style={styles.fieldLabel}>{label}</Text>
      <Input
        value={text}
        onChangeText={(value: string) => { setText(value); textRef.current = value; onValueChange(value) }}
        onBlur={save}
        style={{ ...styles.fieldInput, backgroundColor: theme['c-primary-input-background'] }}
        {...inputProps}
      />
    </View>
  )
}

const styles = createStyle({
  content: {
    paddingHorizontal: 15,
    paddingTop: 15,
    paddingBottom: 20,
    minWidth: 320,
  },
  desc: {
    marginBottom: 15,
  },
  field: {
    marginBottom: 14,
  },
  fieldLabel: {
    marginBottom: 4,
  },
  fieldInput: {
    height: 36,
    borderRadius: 4,
    paddingHorizontal: 8,
  },
  testBtn: {
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: 4,
    marginTop: 4,
  },
  status: {
    marginTop: 12,
  },
})
