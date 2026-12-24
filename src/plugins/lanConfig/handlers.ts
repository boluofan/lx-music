import { httpFetch } from '@/utils/request'
import { importUserApi } from '@/core/userApi'
import { updateSetting, setNavActiveId } from '@/core/common'
import { verifyLxServer, setVerifiedUsername, getLxServerVerifiedKey } from '@/core/lxserver'
import { setSearchText } from '@/core/search/search'
import { connectServer } from '@/plugins/sync'
import { addSyncHostHistory, setSyncHost } from '@/plugins/sync/data'
import { overwirteDislikeInfo } from '@/core/dislikeList'
import { toast } from '@/utils/tools'
import { log } from '@/utils/log'
import { emitLanConfigSearch, emitLanConfigSubmitted } from './event'
import { subscribeLanConfig } from './native'

let unsubscribe: (() => void) | null = null

/** 导入音源脚本（手机提交的文件内容 / 在线地址下载后都走这里） */
const doImportScript = async(script: string, from: string, importUrl?: string) => {
  const t = global.i18n.t
  if (script.length > 9_000_000) {
    toast(t('lan_config_too_large', { from }), 'long')
    return
  }
  try {
    await importUserApi(script, importUrl)
    toast(t('lan_config_import_success', { from }))
  } catch (err: any) {
    log.error(err?.stack ?? String(err))
    toast(t('lan_config_import_failed', { message: err?.message ?? '未知错误' }), 'long')
  }
}

/**
 * 安装局域网配置处理器（全局只注册一次）。
 * 手机端提交的四类请求分别走这里处理后写回应用。
 */
export const installLanConfigHandlers = () => {
  if (unsubscribe) return
  unsubscribe = subscribeLanConfig({
    onSourceScript: (script) => {
      emitLanConfigSubmitted()
      void doImportScript(script, global.i18n.t('lan_config_from_script'))
    },
    onSourceUrl: (url) => {
      emitLanConfigSubmitted()
      const t = global.i18n.t
      void httpFetch(url).promise.then(resp => {
        const script = resp.body as string
        if (!script) throw new Error('下载内容为空')
        void doImportScript(script, t('lan_config_from_url'), url)
      }).catch((err: any) => {
        toast(t('lan_config_url_failed', { message: err?.message ?? '未知错误' }), 'long')
      })
    },
    onLxserver: (address, token) => {
      emitLanConfigSubmitted()
      const t = global.i18n.t
      updateSetting({ 'lxserver.address': address, 'lxserver.token': token })
      if (!address || !token) {
        updateSetting({ 'lxserver.verifiedKey': '' })
        setVerifiedUsername(null)
        toast(t('lan_config_lxserver_cleared'))
        return
      }
      void verifyLxServer(address, token).then(result => {
        setVerifiedUsername(result.username, address, token)
        updateSetting({ 'lxserver.verifiedKey': getLxServerVerifiedKey(address, token) })
        toast(t('lan_config_lxserver_ok', { name: result.username ?? t('setting_lxserver_test_success') }))
      }).catch((err: any) => {
        toast(t('lan_config_lxserver_test_failed', { message: err?.message ?? '未知错误' }), 'long')
      })
    },
    onSearch: (keyword) => {
      emitLanConfigSubmitted()
      setSearchText(keyword)
      setNavActiveId('nav_search')
      // 搜索页挂载后通过事件收到关键字并执行搜索
      emitLanConfigSearch(keyword)
    },
    onSync: (host, code) => {
      emitLanConfigSubmitted()
      const t = global.i18n.t
      updateSetting({ 'sync.enable': true })
      void setSyncHost(host)
      void addSyncHostHistory(host)
      // 授权码仅用于本次认证，成功握手后由 sync 模块持久化密钥
      void connectServer(host, code || undefined).then(() => {
        toast(t('lan_config_sync_ok'))
      }).catch((err: any) => {
        toast(t('lan_config_sync_failed', { message: err?.message ?? '未知错误' }), 'long')
      })
    },
    onDislikeRules: (rules) => {
      emitLanConfigSubmitted()
      const t = global.i18n.t
      void overwirteDislikeInfo(rules).then(() => {
        toast(t('lan_config_rules_ok'))
      }).catch((err: any) => {
        log.error(err?.stack ?? String(err))
        toast(t('lan_config_rules_failed', { message: err?.message ?? '未知错误' }), 'long')
      })
    },
  })
}
