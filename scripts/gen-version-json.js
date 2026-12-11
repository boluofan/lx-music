// 生成应用内检测更新读取的版本信息文件
//
// 输入（环境变量）：
//   VERSION       版本号字符串，仅用于显示，如 1.9.4
//   VERSION_CODE  版本码整数，用于判定是否有更新，如 82
//   TAG           Release tag，用于拼接 APK 下载链接，如 v1.9.4-online
//   DESC          本次更新说明（已去除 MD5 等发布附加内容）
//   OLD_JSON      线上已有的版本信息 JSON 字符串，用于保留历史记录
//   OUTPUT        输出文件路径，由调用方指定
//
// 版本信息随 Release 一起发布为资产（releases/latest/download/version.json），
// 应用优先从该地址读取；同时回写 online 分支的同名文件作为镜像回退。

const fs = require('fs')

const version = process.env.VERSION
const versionCode = Number(process.env.VERSION_CODE)
const tag = process.env.TAG
const desc = (process.env.DESC || '').trim()
const output = process.env.OUTPUT

if (!version || !Number.isInteger(versionCode) || versionCode <= 0 || !tag || !output) {
  console.error('缺少必要参数：VERSION / VERSION_CODE / TAG / OUTPUT')
  process.exit(1)
}

let old
try {
  old = JSON.parse(process.env.OLD_JSON || '{}')
} catch (err) {
  console.error('解析 OLD_JSON 失败：' + err.message)
  process.exit(1)
}

const history = Array.isArray(old.history) ? old.history : []
// 当前版本作为新条目置顶；按版本号去重，兼容旧格式（无 versionCode）的同版本条目，
// 避免格式升级或重复发布时同一版本堆叠多条。
const entry = { version, versionCode, tag, desc }
const next = {
  version,
  versionCode,
  tag,
  desc,
  history: [entry, ...history.filter(item => item.version !== version)],
}

fs.writeFileSync(output, JSON.stringify(next) + '\n')
console.log(`已生成 ${output}：version=${version} versionCode=${versionCode} tag=${tag}`)
