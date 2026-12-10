import { readdir } from 'node:fs/promises'
import path from 'node:path'
import type { PerRouteRule, RouteMatcher, SeoRouteOptions } from './types'

/** 把单值或数组统一成数组 */
export function toArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

/**
 * 站点域名归一化：缺省协议补 https://，去掉尾部斜杠与 query/hash；
 * 只接受 http/https，其他协议或无法解析的值返回空字符串。
 */
export function normalizeSiteUrl(siteUrl: string): string {
  const raw = (siteUrl ?? '').trim()
  if (!raw) return ''
  const withProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`
  try {
    const url = new URL(withProtocol)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
  } catch {
    return ''
  }
}

/** 取 Vite base 的路径部分：'/' -> ''，'/docs/' -> '/docs'，'./' -> '' */
export function getBasePath(base: unknown): string {
  if (typeof base !== 'string' || !base.startsWith('/')) return ''
  return base.replace(/\/+$/, '')
}

/**
 * 拼接绝对 URL。base 不带尾部斜杠，route 带前导斜杠；
 * 保留 route 的尾部斜杠，避免 /docs/ 被拼成 /docs。
 */
export function buildAbsoluteUrl(siteUrl: string, basePath: string, route: string): string {
  const origin = siteUrl.replace(/\/+$/, '')
  const pathname = `${basePath}/${route.replace(/^\/+/, '')}`.replace(/\/{2,}/g, '/')
  return `${origin}${pathname}`
}

/** 绝对路径转相对 outDir 的 POSIX 路径 */
export function posixRel(from: string, to: string): string {
  return path.relative(from, to).split(path.sep).join('/')
}

/**
 * HTML 文件路径 -> 站点路由。
 * index.html 映射到所在目录（带尾部斜杠）；其余文件默认去掉 .html 扩展名。
 */
export function htmlFileToRoute(fileRel: string, prettyUrls: boolean): string {
  let route = `/${fileRel.split(path.sep).join('/')}`
  if (/(^|\/)index\.html?$/i.test(route)) {
    route = route.replace(/index\.html?$/i, '')
  } else if (prettyUrls) {
    route = route.replace(/\.html?$/i, '')
  }
  route = route.replace(/\/{2,}/g, '/')
  return route || '/'
}

/** 把 glob 转成正则：* 匹配单段内任意字符，** 跨段匹配，? 匹配单字符 */
export function globToRegExp(glob: string): RegExp {
  let source = '^'
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i]
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        i++
        source += '.*'
      } else {
        source += '[^/]*'
      }
    } else if (ch === '?') {
      source += '[^/]'
    } else {
      source += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    }
  }
  return new RegExp(`${source}$`)
}

/** glob 编译结果缓存：页面较多时避免对每个页面重复编译同一条规则 */
const globCache = new Map<string, RegExp>()

function compileGlob(matcher: string): RegExp {
  const pattern = matcher.startsWith('/') ? matcher : `/${matcher}`
  let regex = globCache.get(pattern)
  if (!regex) {
    regex = globToRegExp(pattern)
    globCache.set(pattern, regex)
  }
  return regex
}

/** 判断一个路由是否匹配 matcher（同时尝试带/不带尾部斜杠两种形式） */
export function matchesRoute(route: string, matcher: RouteMatcher): boolean {
  const candidates = route === '/' ? ['/'] : [route, route.replace(/\/+$/, '')]
  if (matcher instanceof RegExp) {
    return candidates.some((candidate) => {
      matcher.lastIndex = 0
      return matcher.test(candidate)
    })
  }
  const regex = compileGlob(matcher)
  return candidates.some((candidate) => regex.test(candidate))
}

/**
 * 按声明顺序合并路由规则：先 perRoute 对象，再 perRouteRules 数组，后写的覆盖先写的。
 * 对象的键始终是字符串（glob），数组形式则可使用正则。
 */
export function resolveRouteOptions(
  route: string,
  perRoute: Record<string, SeoRouteOptions>,
  rules: PerRouteRule[] = [],
): SeoRouteOptions {
  const result: SeoRouteOptions = {}
  for (const [pattern, options] of Object.entries(perRoute)) {
    if (matchesRoute(route, pattern)) Object.assign(result, options)
  }
  for (const rule of rules) {
    if (matchesRoute(route, rule.match)) {
      const { match: _match, ...options } = rule
      Object.assign(result, options)
    }
  }
  return result
}

/** 判断 meta robots 是否包含 noindex（大小写不敏感） */
export function includesNoindex(value: string | undefined): boolean {
  return typeof value === 'string' && /noindex/i.test(value)
}

/** XML 文本转义，避免 URL 中的 & 破坏 sitemap 结构 */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** sitemap lastmod：'date' 输出 YYYY-MM-DD，'datetime' 输出完整 UTC 时间 */
export function formatLastmod(date: Date, format: 'date' | 'datetime' = 'date'): string {
  const iso = date.toISOString()
  return format === 'datetime' ? iso.replace(/\.\d{3}Z$/, 'Z') : iso.slice(0, 10)
}

/** priority 限定在 0-1 并保留一位小数；无效值返回 null（不输出该字段） */
export function normalizePriority(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.min(1, Math.max(0, Math.round(value * 10) / 10))
}

/** 递归收集目录下所有 .html / .htm 文件，返回绝对路径并按路径排序 */
export async function findHtmlFiles(dir: string): Promise<string[]> {
  const result: string[] = []
  const walk = async (current: string): Promise<void> => {
    let entries
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.isFile() && /\.html?$/i.test(entry.name)) result.push(full)
    }
  }
  await walk(dir)
  return result.sort()
}

/** 以固定并发数处理页面，避免大站点串行 IO 过慢，也防止一次并发打满 */
export async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  const size = Math.max(1, Math.min(Math.floor(limit) || 1, items.length || 1))
  let cursor = 0
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (cursor < items.length) {
        const item = items[cursor++]
        await worker(item)
      }
    }),
  )
}
