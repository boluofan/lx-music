import { useCallback, useState } from 'react'
import { TouchableOpacity } from 'react-native'
import { Icon } from '@/components/common/Icon'
import { createStyle, toast } from '@/utils/tools'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang'
import { log } from '@/utils/log'
import { updateUserApiFromSource } from '@/core/userApi'

interface Props {
  apiId: string
  importUrl?: string
}

/** 在线导入的音源：从原在线地址重新拉取脚本并覆盖更新 */
export default ({ apiId, importUrl }: Props) => {
  const theme = useTheme()
  const t = useI18n()
  const [loading, setLoading] = useState(false)

  const handleUpdate = useCallback(() => {
    if (loading) return
    setLoading(true)
    void updateUserApiFromSource(apiId).then(() => {
      toast(t('user_api_update_success_tip'))
    }).catch((err: any) => {
      log.error(err?.stack ?? String(err))
      toast(t('user_api_update_failed_tip', { message: err?.message ?? '未知错误' }), 'long')
    }).finally(() => {
      setLoading(false)
    })
  }, [apiId, loading, t])

  // 仅在线导入的音源才显示更新入口
  if (!importUrl) return null

  return (
    <TouchableOpacity
      style={styles.btn}
      onPress={handleUpdate}
      disabled={loading}
      accessibilityLabel={t('user_api_update_btn_tip')}
    >
      <Icon
        name="available_updates"
        color={loading ? theme['c-font-label'] : theme['c-button-font']}
        size={18}
      />
    </TouchableOpacity>
  )
}

const styles = createStyle({
  btn: {
    padding: 10,
  },
})
