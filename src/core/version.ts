import { compareVer } from '@/utils'
import { downloadNewVersion, getVersionInfo } from '@/utils/version'
import versionActions from '@/store/version/action'
import versionState, { type InitState } from '@/store/version/state'
import { getIgnoreVersion, getIgnoreVersionFailTipTime, saveIgnoreVersion, saveIgnoreVersionFailTipTime } from '@/utils/data'
import { showVersionModal } from '@/navigation'
import { Navigation } from 'react-native-navigation'
import { toast } from '@/utils/tools'

// 版本的唯一标识：有 versionCode 时用它区分重发版，否则回退到 version 字符串。
export const getVersionKey = (newVersion: InitState['versionInfo']['newVersion']): string => {
  if (!newVersion) return ''
  return newVersion.versionCode != null ? `v${newVersion.versionCode}` : newVersion.version
}

// 版本展示名优先用 Release tag（如 v1.9.4-online.7），
// 让用户和开发者能直接对上 GitHub Release；缺少 tag 时回退到版本号。
export const formatVersionLabel = (info: { version?: string, tag?: string } | null | undefined): string => {
  if (!info) return ''
  if (info.tag) return info.tag.startsWith('v') ? info.tag : `v${info.tag}`
  return info.version ? `v${info.version}` : ''
}

export const showModal = () => {
  if (versionState.showModal) return
  versionActions.setVisibleModal(true)
  showVersionModal()
}

export const hideModal = (componentId: string) => {
  if (!versionState.showModal) return
  versionActions.setVisibleModal(false)
  void Navigation.dismissOverlay(componentId)
}

export const checkUpdate = async() => {
  versionActions.setVersionInfo({ status: 'checking' })
  let versionInfo: InitState['versionInfo'] = { ...versionState.versionInfo }
  try {
    const { version, versionCode, desc, history, tag } = await getVersionInfo()
    versionInfo.newVersion = {
      version,
      versionCode,
      desc,
      history,
      tag,
    }
  } catch (err) {
    versionInfo.newVersion = {
      version: '0.0.0',
      versionCode: null,
      desc: '',
      history: [],
    }
  }
  // const versionInfo = {
  //   version: '1.9.0',
  //   desc: '- 更新xxx\n- 修复xxx123的萨达修复xxx123的萨达修复xxx123的萨达修复xxx123的萨达修复xxx123的萨达',
  //   history: [{ version: '1.8.0', desc: '- 更新xxx22\n- 修复xxx22' }, { version: '1.7.0', desc: '- 更新xxx22\n- 修复xxx22' }],
  // }
  if (versionInfo.newVersion.version == '0.0.0') {
    versionInfo.isUnknown = true
    versionInfo.status = 'error'
  } else {
    versionInfo.status = 'idle'
    versionInfo.isUnknown = false
    const newVersionCode = versionInfo.newVersion.versionCode
    if (newVersionCode != null) {
      // 优先按自增的版本码判定，避免 version 字符串不变时重发版被误判为已是最新。
      if (versionInfo.versionCode >= newVersionCode) versionInfo.isLatest = true
    } else if (compareVer(versionInfo.version, versionInfo.newVersion.version) != -1) {
      // 旧格式（无 versionCode）回退到字符串版本比较。
      versionInfo.isLatest = true
    }
  }

  versionActions.setVersionInfo(versionInfo)

  if (!versionInfo.isLatest) {
    if (versionInfo.isUnknown) {
      const time = await getIgnoreVersionFailTipTime()
      if (Date.now() - time < 7 * 86400000) return
      saveIgnoreVersionFailTipTime(Date.now())
      toast(global.i18n.t('version_tip_unknown'))
    } else if (getVersionKey(versionInfo.newVersion) != await getIgnoreVersion()) {
      showModal()
    }
  }
  // console.log(compareVer(process.versions.app, versionInfo.version))
  // console.log(process.versions.app, versionInfo.version)
}

export const downloadUpdate = () => {
  versionActions.setVersionInfo({ status: 'downloading' })
  versionActions.setProgress({ total: 0, current: 0 })

  downloadNewVersion(versionState.versionInfo.newVersion!.version, (total: number, current: number) => {
    // console.log(total, current)
    versionActions.setProgress({ total, current })
  }, versionState.versionInfo.newVersion!.tag).then(() => {
    versionActions.setVersionInfo({ status: 'downloaded' })
  }).catch(() => {
    versionActions.setVersionInfo({ status: 'error' })
    // console.log(err)
  })
}


export const setIgnoreVersion = (version: InitState['ignoreVersion']) => {
  versionActions.setIgnoreVersion(version)
  saveIgnoreVersion(version)
}
