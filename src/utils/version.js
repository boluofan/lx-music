import { httpGet } from '@/utils/request'
import { name } from '../../package.json'
import { downloadFile, stopDownload, temporaryDirectoryPath } from '@/utils/fs'
import { getSupportedAbis, installApk } from '@/utils/nativeModules/utils'
import { APP_PROVIDER_NAME } from '@/config/constant'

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

const address = [
  [`https://api.github.com/repos/${UPDATE_OWNER}/${UPDATE_REPO}/releases/latest`, 'github'],
  [`https://raw.githubusercontent.com/${UPDATE_OWNER}/${UPDATE_REPO}/${UPDATE_BRANCH}/publish/version.json`, 'direct'],
  [`https://cdn.jsdelivr.net/gh/${UPDATE_OWNER}/${UPDATE_REPO}@${UPDATE_BRANCH}/publish/version.json`, 'direct'],
  [`https://fastly.jsdelivr.net/gh/${UPDATE_OWNER}/${UPDATE_REPO}@${UPDATE_BRANCH}/publish/version.json`, 'direct'],
  [`https://gcore.jsdelivr.net/gh/${UPDATE_OWNER}/${UPDATE_REPO}@${UPDATE_BRANCH}/publish/version.json`, 'direct'],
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
    return {
      ...info,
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
  const url = `https://github.com/${UPDATE_OWNER}/${UPDATE_REPO}/releases/download/${releaseTag}/${name}-v${version}-${abi}.apk`
  let savePath = temporaryDirectoryPath + '/lx-music-mobile.apk'

  if (downloadJobId) stopDownload(downloadJobId)

  const { jobId, promise } = downloadFile(url, savePath, {
    progressInterval: 500,
    connectionTimeout: 20000,
    readTimeout: 30000,
    begin({ statusCode, contentLength }) {
      onDownload(contentLength, 0)
      // switch (statusCode) {
      //   case 200:
      //   case 206:
      //     break
      //   default:
      //     onDownload(null, contentLength, 0)
      //     break
      // }
    },
    progress({ contentLength, bytesWritten }) {
      onDownload(contentLength, bytesWritten)
    },
  })
  downloadJobId = jobId
  return promise.then(() => {
    apkSavePath = savePath
    return updateApp()
  })
}

export const updateApp = async() => {
  if (!apkSavePath) throw new Error('apk Save Path is null')
  await installApk(apkSavePath, APP_PROVIDER_NAME)
}
