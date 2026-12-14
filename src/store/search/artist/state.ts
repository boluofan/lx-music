import music from '@/utils/musicSdk'

/** 歌手搜索结果项 */
export interface ArtistInfo {
  id: string
  name: string
  picUrl: string
  alias: string[]
  albumSize: number
  source: LX.OnlineSource
}

export interface SearchListInfo {
  page: number
  limit: number
  total: number
  list: ArtistInfo[]
  key: string | null
}

interface ListInfos extends Partial<Record<LX.OnlineSource, SearchListInfo>> {
  all: SearchListInfo
}

export type Source = LX.OnlineSource | 'all'

export interface InitState {
  searchText: string
  source: Source
  sources: Source[]
  listInfos: ListInfos
  maxPages: Partial<Record<Source, number>>
}

const state: InitState = {
  searchText: '',
  source: 'wy',
  sources: [],
  listInfos: {
    all: {
      page: 1,
      limit: 20,
      total: 0,
      list: [],
      key: null,
    },
  },
  maxPages: {},
}

export const maxPages: Partial<Record<LX.OnlineSource, number>> = {}
for (const source of music.sources) {
  const sdk = music[source.id as LX.OnlineSource] as any
  if (!sdk?.extendSearch?.searchSinger) continue
  state.sources.push(source.id as LX.OnlineSource)
  state.listInfos[source.id as LX.OnlineSource] = {
    page: 1,
    limit: 20,
    total: 0,
    list: [],
    key: null,
  }
  maxPages[source.id as LX.OnlineSource] = 0
}
state.sources.push('all')

export default state
