// ==Plugin==
// id: didiaokanqiu
// name: 低调看球
// version: 1.0.0
// updatedAt: 2026-12-23
// author: lingshu-user
// description: 低调看球直播导航：按日期汇总 NBA、足球等赛事，提供开赛时间、直播状态与多条第三方直播信号入口。
// sourceUrl: http://www.didiaokanqiu.net/
// categories: video
// tags: 体育,NBA,足球,直播
// languages: zh-Hans
// contentRating: safe
// minRuntimeVersion: 1.7.0
// ==EndPlugin==

/**
 * 低调看球（www.didiaokanqiu.net）灵枢插件。
 *
 * 站点是传统服务端渲染页面：首页按日期分组列出比赛（/live/{id}.html），
 * 详情页给出联赛、开赛时间与若干第三方 iframe 播放信号。站点本身不托管视频流，
 * 因此详情里以「信号链接」形式给出播放入口，能识别出直链时才走 fetchPlayUrl。
 */

const BASE_URL = 'http://www.didiaokanqiu.net'
const SOURCE_NAME = '低调看球'
const PAGE_SIZE = 50
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

// ===== 基础工具 =====

function cleanText(value) {
  return String(value == null ? '' : value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function isHttpUrl(value) {
  const s = String(value || '').toLowerCase()
  return s.startsWith('http://') || s.startsWith('https://')
}

function absoluteUrl(href) {
  const value = cleanText(href)
  if (!value) return ''
  if (isHttpUrl(value)) return value
  if (value.startsWith('//')) return `https:${value}`
  if (value.startsWith('/')) return `${BASE_URL}${value}`
  return `${BASE_URL}/${value}`
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function decodeEntities(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&#38;/g, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
}

function parseCategory(category) {
  const raw = String(category || '').trim()
  if (!raw) return {}
  const params = {}
  raw.split('&').forEach((pair) => {
    if (!pair) return
    const idx = pair.indexOf('=')
    if (idx <= 0) return
    let key = pair.slice(0, idx)
    let value = pair.slice(idx + 1)
    try {
      key = decodeURIComponent(key)
    } catch (e) { /* 保留原文 */ }
    try {
      value = decodeURIComponent(value)
    } catch (e) { /* 保留原文 */ }
    params[key] = value
  })
  return params
}

async function httpGet(url) {
  const res = await $lib.http.get(url, {
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      Referer: `${BASE_URL}/`,
      'User-Agent': USER_AGENT,
    },
    timeout: 20000,
    rejectUnauthorized: false,
  })
  if (res.status >= 400) {
    throw new Error(`${SOURCE_NAME}：GET ${url} 失败（HTTP ${res.status}）`)
  }
  return String(res.body || '')
}

// ===== 列表解析 =====

function parseTeams(block) {
  const names = []
  const re = /class="list-team-name"[^>]*>([\s\S]*?)<\/p>/g
  let m
  while ((m = re.exec(block))) {
    const name = cleanText(m[1])
    if (name) names.push(name)
  }
  return names
}

function parseListPage(html) {
  const groups = []
  const groupRe = /<div class="list">([\s\S]*?)<\/div>\s*(?=<div class="list">|<div class="qrcode"|<footer|$)/g
  let gm
  while ((gm = groupRe.exec(html))) {
    const body = gm[1]
    const dateMatch = body.match(/class="list-title"[^>]*>([\s\S]*?)<\/p>/)
    const date = dateMatch ? cleanText(dateMatch[1]) : ''
    const items = []
    const itemRe = /<a\s+href="(\/live\/\d+\.html)"[^>]*class="list-con"[^>]*>([\s\S]*?)<\/a>/g
    let im
    while ((im = itemRe.exec(body))) {
      const href = absoluteUrl(im[1])
      const block = im[2]
      const teams = parseTeams(block)
      if (!teams.length) continue
      const leagueMatch = block.match(/class="list-info-league"[^>]*>([\s\S]*?)<\/p>/)
      const timeMatch = block.match(/class="list-info-time"[^>]*>([\s\S]*?)<\/p>/)
      const league = leagueMatch ? cleanText(leagueMatch[1]) : ''
      const timeText = timeMatch ? cleanText(timeMatch[1]) : ''
      const logoMatch = block.match(/class="list-team-image"[^>]*src="([^"]+)"/)
      const title = teams.length >= 2 ? `${teams[0]} vs ${teams[1]}` : teams[0]
      const summaryParts = []
      if (league) summaryParts.push(league)
      if (timeText) summaryParts.push(timeText)
      const isLive = /直播中|进行中|LIVE/i.test(timeText)
      const item = {
        id: im[1].replace(/[^0-9]/g, ''),
        title,
        summary: summaryParts.join(' · '),
        url: href,
        metadata: {
          teams,
          league,
          timeText,
          date,
          isLive,
        },
      }
      if (logoMatch) item.coverUrl = absoluteUrl(logoMatch[1])
      const badges = {}
      if (isLive) badges.topLeft = '直播中'
      else if (timeText) badges.topLeft = timeText
      if (league) badges.bottomLeft = league
      if (Object.keys(badges).length) item.badges = badges
      items.push(item)
    }
    if (items.length) groups.push({ date, items })
  }
  return groups
}

function allItems(groups) {
  const out = []
  groups.forEach((group) => {
    group.items.forEach((item) => out.push(item))
  })
  return out
}

// ===== 详情解析 =====

function parseDetail(html, url) {
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/)
  const pageTitle = titleMatch ? cleanText(titleMatch[1]) : ''
  const teams = []
  const teamRe = /class="match-team-name"[^>]*>([\s\S]*?)<\/p>/g
  let tm
  while ((tm = teamRe.exec(html))) {
    const name = cleanText(tm[1])
    if (name) teams.push(name)
  }
  const leagueMatch = html.match(/class="match-info-league"[^>]*>([\s\S]*?)<\/p>/)
  const timeMatch = html.match(/class="match-info-time"[^>]*>([\s\S]*?)<\/p>/)
  const league = leagueMatch ? cleanText(leagueMatch[1]) : ''
  const timeText = timeMatch ? cleanText(timeMatch[1]) : ''

  // 信号：详情页 .liveshow 下的 a.toLive，href 与 data-url 二选一
  const signals = []
  const seen = {}
  const sigRe = /<a\b([^>]*class="[^"]*toLive[^"]*"[^>]*)>([\s\S]*?)<\/a>/g
  let sm
  while ((sm = sigRe.exec(html))) {
    const attrs = sm[1]
    const label = cleanText(sm[2])
    if (!/^信号\d+$/.test(label)) continue
    const dataUrl = attrs.match(/data-url="([^"]+)"/)
    const href = attrs.match(/href="([^"]+)"/)
    const raw = decodeEntities((dataUrl && dataUrl[1]) || (href && href[1]) || '')
    if (!isHttpUrl(raw) || seen[raw]) continue
    seen[raw] = true
    signals.push({ name: label, url: raw })
  }

  const iframeMatch = html.match(/<div class="match-iframe">[\s\S]*?<iframe[^>]*src="([^"]+)"/)
  const iframeUrl = iframeMatch ? decodeEntities(iframeMatch[1]) : ''
  if (iframeUrl && isHttpUrl(iframeUrl) && !seen[iframeUrl]) {
    seen[iframeUrl] = true
    signals.unshift({ name: '默认信号', url: iframeUrl })
  }

  const firstTeam = teams[0] || ''
  const secondTeam = teams[1] || ''
  const title =
    teams.length >= 2 ? `${firstTeam} vs ${secondTeam}` : pageTitle.replace(/【|】/g, '').trim() || firstTeam

  return { title, teams, league, timeText, signals, iframeUrl, url }
}

// ===== 插件导出 =====

module.exports = {
  id: 'didiaokanqiu',
  name: '低调看球',

  async fetchList(entry) {
    const page = Number(entry && entry.page) || 1
    const pagination = { strategy: 'page', hasMore: false, page, pageSize: PAGE_SIZE }
    if (page > 1) return { items: [], pagination }

    const html = await httpGet(`${BASE_URL}/`)
    const groups = parseListPage(html)
    const params = parseCategory(entry && entry.category)
    let items = allItems(groups)
    if (params.date) items = items.filter((item) => item.metadata.date === params.date)
    if (params.status === 'live') items = items.filter((item) => item.metadata.isLive)
    return { items, pagination }
  },

  async search(entry) {
    const query = cleanText(entry && entry.query)
    const page = Number(entry && entry.page) || 1
    const pagination = { strategy: 'page', hasMore: false, page, pageSize: PAGE_SIZE }
    if (!query || page > 1) return { items: [], pagination }

    const html = await httpGet(`${BASE_URL}/`)
    const lower = query.toLowerCase()
    const items = allItems(parseListPage(html)).filter((item) => {
      const hay = `${item.title} ${item.summary} ${item.metadata.league}`.toLowerCase()
      return hay.indexOf(lower) >= 0
    })
    return { items, pagination }
  },

  async getExplore(entry) {
    void entry
    const html = await httpGet(`${BASE_URL}/`)
    const groups = parseListPage(html)
    const sections = []
    groups.forEach((group, index) => {
      if (!group.items.length) return
      sections.push({
        groupName: group.date ? `${group.date} 赛程` : `赛程${index + 1}`,
        style: index === 0 ? 'hero' : 'rail',
        items: group.items,
      })
    })
    const live = allItems(groups).filter((item) => item.metadata.isLive)
    if (live.length) {
      sections.unshift({ groupName: '正在直播', style: 'hero', items: live })
    }
    return sections
  },

  async getListings() {
    const statusFilter = {
      name: '状态',
      key: 'status',
      type: 'select',
      items: [
        { id: 'all', name: '全部' },
        { id: 'live', name: '直播中' },
      ],
    }
    return [
      { name: '推荐', kind: 'explore', url: 'home', origin: `${BASE_URL}/` },
      { name: '全部赛程', channel: 'browse', category: '', filters: [statusFilter] },
      { name: '直播中', channel: 'browse', category: 'status=live', filters: [statusFilter] },
    ]
  },

  async fetchDetail(entry) {
    const url = String((entry && entry.url) || '')
    if (!url) throw new Error(`${SOURCE_NAME}：缺少比赛详情页地址`)
    const html = await httpGet(url)
    const data = parseDetail(html, url)
    const poster =
      (entry && entry.origin && entry.origin.value && entry.origin.value.coverUrl) || ''

    const blocks = []
    const infoGroups = []
    if (data.league) infoGroups.push({ name: '联赛', content: [{ name: data.league, url: `${BASE_URL}/` }] })
    if (data.teams.length) {
      infoGroups.push({
        name: '对阵',
        content: [{ name: data.teams.join(' vs '), url }],
      })
    }
    if (data.timeText) infoGroups.push({ name: '时间', content: [{ name: data.timeText, url }] })
    if (infoGroups.length) blocks.push({ type: 'tagGroups', title: '比赛信息', groups: infoGroups })

    if (data.signals.length) {
      blocks.push({ type: 'divider' })
      blocks.push({ type: 'text', title: '直播信号', content: '以下信号由第三方提供，点击在浏览器中打开。' })
      data.signals.forEach((signal, index) => {
        blocks.push({ type: 'link', content: signal.name || `信号${index + 1}`, url: signal.url })
      })
    } else {
      blocks.push({ type: 'text', title: '直播信号', content: '该场比赛暂未提供可用信号，请稍后再来查看。' })
    }

    blocks.push({ type: 'divider' })
    blocks.push({
      type: 'text',
      title: '说明',
      content: '低调看球是直播导航站，信号由第三方播放页提供，清晰度与稳定性取决于对应线路。',
    })

    return {
      title: data.title || '比赛详情',
      sourceName: SOURCE_NAME,
      sourceUrl: url,
      coverUrl: poster || undefined,
      blocks,
      metadata: {
        teams: data.teams,
        league: data.league,
        timeText: data.timeText,
        iframeUrl: data.iframeUrl,
        signals: data.signals,
      },
    }
  },

  async fetchPlayUrl(entry) {
    const url = String((entry && entry.url) || '')
    const origin = entry && entry.origin
    const meta = (origin && origin.value && origin.value.metadata) || {}
    const candidates = []

    if (meta.iframeUrl) candidates.push(String(meta.iframeUrl))
    if (Array.isArray(meta.signals)) meta.signals.forEach((s) => s && s.url && candidates.push(String(s.url)))
    if (url) candidates.push(url)

    for (let i = 0; i < candidates.length; i += 1) {
      const candidate = candidates[i]
      // 第三方播放页可能通过 id1/id2 携带直链
      const direct = candidate.match(/[?&]id1?=([^&]+)/)
      if (direct) {
        let value = direct[1]
        try {
          value = decodeURIComponent(value)
        } catch (e) { /* 保留原文 */ }
        if (/^https?:\/\//i.test(value) && /\.(m3u8|mp4)(\?|$)/i.test(value)) {
          return { url: value, platform: SOURCE_NAME }
        }
      }
      if (/\.(m3u8|mp4)(\?|$)/i.test(candidate)) {
        return { url: candidate, platform: SOURCE_NAME }
      }
    }

    throw new Error(`${SOURCE_NAME}：该场比赛为第三方网页信号，暂不支持应用内直链播放，请在详情页点击信号用浏览器观看`)
  },
}
