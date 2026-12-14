import { httpGet } from '@/utils/request'
import { name } from '../../package.json'
import { downloadFile, stopDownload, temporaryDirectoryPath } from '@/utils/fs'
import { applicationId, getSupportedAbis, installApk } from '@/utils/nativeModules/utils'

const abis = [
  'arm64-v8a',
  'armeabi-v7a',
  'x86_64',
  'x86',
  'universal',
]

// 更新信息全部取自本仓库，不再回落到上游或其他镜像。
const UPDATE_OWNER = 'boluofan'
const UPDATE_REPO = 'lx-music'
const UPDATE_BRANCH = 'online'

// GitHub 下载代理前缀，按国内实测速度从快到慢排列；直连作为最后的兜底。
// 用法：代理前缀 + 原始 github.com 链接。
const DOWNLOAD_PROXIES = [
  'https://gh.monlor.com/',
  'https://gh-proxy.org/',
  'https://gh-proxy.com/',
  'https://ghproxy.net/',
]

// 各下载源历史成功/失败次数，用于把不稳定的源排到后面。
const proxyStats = new Map()
const recordResult = (url, success) => {
  const stat = proxyStats.get(url) || { success: 0, fail: 0 }
  if (success) ++stat.success
  else ++stat.fail
  proxyStats.set(url, stat)
}
const stability = (url) => {
  const stat = proxyStats.get(url)
  if (!stat) return 1
  const total = stat.success + stat.fail
  if (total < 2) return 1
  return stat.success / total
}

// 下载前用 Range 请求探测各源前 64KB，以耗时近似速度。
const PROBE_BYTES = 65536
const probe = (url) => new Promise((resolve) => {
  const start = Date.now()
  httpGet(url, { headers: { Range: `bytes=0-${PROBE_BYTES - 1}` }, timeout: 8000 }, (err, resp) => {
    const ok = !err && resp && (resp.statusCode === 200 || resp.statusCode === 206)
    resolve({ url, ok: !!ok, latency: ok ? Date.now() - start : Infinity })
  })
})

const address = [
  // 优先读随 Release 一起发布的 version.json 资产（download 域名），其中带 versionCode 用于判定更新。
  [`https://github.com/${UPDATE_OWNER}/${UPDATE_REPO}/releases/latest/download/version.json`, 'direct'],
  [`https://raw.githubusercontent.com/${UPDATE_OWNER}/${UPDATE_REPO}/${UPDATE_BRANCH}/publish/version.json`, 'direct'],
  [`https://cdn.jsdelivr.net/gh/${UPDATE_OWNER}/${UPDATE_REPO}@${UPDATE_BRANCH}/publish/version.json`, 'direct'],
  [`https://fastly.jsdelivr.net/gh/${UPDATE_OWNER}/${UPDATE_REPO}@${UPDATE_BRANCH}/publish/version.json`, 'direct'],
  [`https://gcore.jsdelivr.net/gh/${UPDATE_OWNER}/${UPDATE_REPO}@${UPDATE_BRANCH}/publish/version.json`, 'direct'],
  // 最后兜底：GitHub API 无 versionCode，会回退到字符串版本比较。
  [`https://api.github.com/repos/${UPDATE_OWNER}/${UPDATE_REPO}/releases/latest`, 'github'],
]


const request = async(url, retryNum = 0) => {
  return new Promise((resolve, reject) => {
    httpGet(url, {
      timeout: 10000,
    }, (err, resp, body) => {
      if (err || resp.statusCode != 200) {
        ++retryNum >= 3
          ? reject(err || new Error(resp.statusMessage || resp.statusCode))
          : request(url, retryNum).then(resolve).catch(reject)
      } else resolve(body)
    })
  })
}

const getDirectInfo = async(url) => {
  return request(url).then(info => {
    if (info.version == null) throw new Error('failed')
    // versionCode 必须是正整数，否则视为旧格式，交由调用方回退到字符串版本比较。
    const versionCode = Number.isInteger(info.versionCode) && info.versionCode > 0 ? info.versionCode : null
    return {
      ...info,
      versionCode,
      tag: info.tag || `v${info.version}-online`,
    }
  })
}

const getGithubInfo = async(url) => {
  return request(url).then(json => {
    const tag = json.tag_name
    if (!tag) throw new Error('failed')
    // tag 形如 v<版本>-online，下载链接只需要纯版本号。
    const version = tag.replace(/^v/, '').replace(/-online.*$/, '')
    if (!version) throw new Error('failed')
    return {
      version,
      versionCode: null,
      desc: json.body || '',
      history: [],
      tag,
    }
  })
}

export const getVersionInfo = async(index = 0) => {
  const [url, source] = address[index]
  let promise
  switch (source) {
    case 'direct':
      promise = getDirectInfo(url)
      break
    case 'github':
      promise = getGithubInfo(url)
      break
  }

  return promise.catch(async(err) => {
    index++
    if (index >= address.length) throw err
    return getVersionInfo(index)
  })
}

const getTargetAbi = async() => {
  const supportedAbis = await getSupportedAbis()
  for (const abi of abis) {
    if (supportedAbis.includes(abi)) return abi
  }
  return abis[abis.length - 1]
}
let downloadJobId = null
const noop = (total, download) => {}
let apkSavePath

export const downloadNewVersion = async(version, onDownload = noop, tag) => {
  const abi = await getTargetAbi()
  const releaseTag = tag || `v${version}-online`
  // 默认包沿用原文件名；指定包名版本下载带简短后缀的专属包，实现自我更新。
  // 后缀须与 build.gradle 保持一致，否则文件名不匹配会下载失败。
  // applicationId 缺失时按默认包处理，避免旧原生模块未暴露常量导致链接异常。
  const currentAppId = applicationId || 'cn.toside.music.mobile'
  const isDefaultApp = currentAppId === 'cn.toside.music.mobile'
  const appIdSuffix = isDefaultApp
    ? ''
    : (currentAppId === 'com.tencent.qqmusic' ? '-qm' : `-${currentAppId.replace(/\./g, '_')}`)
  const apkName = `${name}-v${version}${appIdSuffix}-${abi}.apk`
  const rawUrl = `https://github.com/${UPDATE_OWNER}/${UPDATE_REPO}/releases/download/${releaseTag}/${apkName}`
  // 代理优先、直连兜底；代理前缀直接拼在原链接前。
  const candidates = [...DOWNLOAD_PROXIES.map(prefix => `${prefix}${rawUrl}`), rawUrl]
  // 按包名区分临时文件，避免默认包与指定包名的安装包互相覆盖。
  const savePath = temporaryDirectoryPath + `/${name}${appIdSuffix}.apk`

  if (downloadJobId) stopDownload(downloadJobId)

  // 并发探测各源，按可用性、历史稳定度、延迟排序；探测全失败时退回预设顺序。
  const probed = await Promise.all(candidates.map(probe))
  const ranked = probed.some(item => item.ok)
    ? probed.slice().sort((a, b) => {
      if (a.ok !== b.ok) return a.ok ? -1 : 1
      const sa = stability(a.url)
      const sb = stability(b.url)
      if (sa !== sb) return sb - sa
      return a.latency - b.latency
    }).map(item => item.url)
    : candidates

  let lastError
  for (const url of ranked) {
    try {
      const { jobId, promise } = downloadFile(url, savePath, {
        progressInterval: 500,
        connectionTimeout: 20000,
        readTimeout: 30000,
        begin({ contentLength }) {
          onDownload(contentLength, 0)
        },
        progress({ contentLength, bytesWritten }) {
          onDownload(contentLength, bytesWritten)
        },
      })
      downloadJobId = jobId
      const result = await promise
      downloadJobId = null
      // RNFS 收到 404/500 也会 resolve，必须手动检查状态码，避免把错误页当成 APK。
      if (result.statusCode !== 200 && result.statusCode !== 206) {
        recordResult(url, false)
        lastError = new Error(`download failed: HTTP ${result.statusCode}`)
        continue
      }
      recordResult(url, true)
      apkSavePath = savePath
      return updateApp()
    } catch (err) {
      recordResult(url, false)
      lastError = err
      downloadJobId = null
    }
  }
  throw lastError || new Error('download failed')
}

export const updateApp = async() => {
  if (!apkSavePath) throw new Error('apk Save Path is null')
  await installApk(apkSavePath)
}
