import { action, state } from '@/store/userApi'
import { addUserApi, getUserApiScript, removeUserApi as removeUserApiFromStore, setUserApiAllowShowUpdateAlert as setUserApiAllowShowUpdateAlertFromStore, updateUserApi as updateUserApiFromStore } from '@/utils/data'
import { destroy, loadScript } from '@/utils/nativeModules/userApi'
import { httpFetch } from '@/utils/request'
import { log as writeLog } from '@/utils/log'
import settingState from '@/store/setting/state'


export const setUserApi = async(apiId: string) => {
  global.lx.qualityList = {}
  setUserApiStatus(false, 'initing')

  const target = state.list.find(api => api.id === apiId)
  if (!target) throw new Error('api not found')
  const script = await getUserApiScript(target.id)
  loadScript({ ...target, script })
}

export const destroyUserApi = () => {
  destroy()
}


export const setUserApiStatus: typeof action['setStatus'] = (status, message) => {
  action.setStatus(status, message)
}

export const setUserApiList: typeof action['setUserApiList'] = (list) => {
  action.setUserApiList(list)
}

export const importUserApi = async(script: string, importUrl?: string): Promise<LX.UserApi.UserApiInfo> => {
  const info = await addUserApi(script, importUrl)
  action.addUserApi(info)
  return info
}

/** 从音源的原始在线地址重新拉取脚本并覆盖本地内容；若该音源正在使用则立即重新加载 */
export const updateUserApiFromSource = async(id: string): Promise<LX.UserApi.UserApiInfo> => {
  const target = state.list.find(api => api.id === id)
  if (!target) throw new Error('api not found')
  if (!target.importUrl) throw new Error(global.i18n.t('user_api_update_no_url_tip'))
  const script = await httpFetch(target.importUrl).promise.then(resp => resp.body) as string
  if (!script) throw new Error(global.i18n.t('user_api_update_failed_tip', { message: 'Empty script' }))
  if (script.length > 9_000_000) throw new Error(global.i18n.t('user_api_update_failed_tip', { message: 'Too large script' }))
  const info = await updateUserApiFromStore(id, script)
  action.updateUserApi(info)
  if (settingState.setting['common.apiSource'] === id) void setUserApi(id)
  return info
}

export const removeUserApi = async(ids: string[]) => {
  const list = await removeUserApiFromStore(ids)
  action.setUserApiList(list)
}

export const setUserApiAllowShowUpdateAlert = async(id: string, enable: boolean) => {
  await setUserApiAllowShowUpdateAlertFromStore(id, enable)
  action.setUserApiAllowShowUpdateAlert(id, enable)
}

export const log = {
  r_info(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    writeLog.info(...params)
  },
  r_warn(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    writeLog.warn(...params)
  },
  r_error(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    writeLog.error(...params)
  },
  log(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    if (global.lx.isEnableUserApiLog) writeLog.info(...params)
  },
  info(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    if (global.lx.isEnableUserApiLog) writeLog.info(...params)
  },
  warn(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    if (global.lx.isEnableUserApiLog) writeLog.warn(...params)
  },
  error(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    if (global.lx.isEnableUserApiLog) writeLog.error(...params)
  },
}
