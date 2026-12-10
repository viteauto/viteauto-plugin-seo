import type { RobotsGroupOptions, SeoPage } from './types'
import { escapeXml, formatLastmod, normalizePriority, toArray } from './utils'

/** 生成单个 <url> 节点，可选字段仅在配置后输出 */
function renderUrl(page: SeoPage, format: 'date' | 'datetime'): string {
  const lines = [
    `    <loc>${escapeXml(page.url)}</loc>`,
    `    <lastmod>${formatLastmod(page.lastmod, format)}</lastmod>`,
  ]
  if (page.changefreq) lines.push(`    <changefreq>${escapeXml(page.changefreq)}</changefreq>`)
  const priority = normalizePriority(page.priority)
  if (priority !== null) lines.push(`    <priority>${priority}</priority>`)
  return `  <url>\n${lines.join('\n')}\n  </url>`
}

/** 生成 sitemap.xml：URL 按字典序输出，lastmod 取 HTML 文件修改时间 */
export function buildSitemap(pages: SeoPage[], format: 'date' | 'datetime' = 'date'): string {
  const urls = pages
    .slice()
    .sort((a, b) => a.url.localeCompare(b.url))
    .map((page) => renderUrl(page, format))
    .join('\n')
  const body = urls ? `\n${urls}\n` : '\n'
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>\n`
}

/** sitemap 索引中的一条分片记录 */
export interface SitemapIndexEntry {
  url: string
  lastmod: Date
}

/** 生成 sitemap 索引；分片过多时搜索引擎只需抓取索引文件 */
export function buildSitemapIndex(
  entries: SitemapIndexEntry[],
  format: 'date' | 'datetime' = 'date',
): string {
  const body = entries
    .map(
      (entry) =>
        `  <sitemap>\n    <loc>${escapeXml(entry.url)}</loc>\n    <lastmod>${formatLastmod(entry.lastmod, format)}</lastmod>\n  </sitemap>`,
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>\n`
}

/** 生成 robots.txt：默认 User-agent: * / Allow: /，并在末尾附上 sitemap 地址 */
export function buildRobotsTxt(
  userAgent: string[],
  allow: string[],
  disallow: string[],
  groups: RobotsGroupOptions[],
  crawlDelay: number | null,
  sitemapUrl: string | null,
  extra: string[],
  withSitemap: boolean,
): string {
  // 空 User-agent 会让 robots.txt 失效，回退为通配符
  const agents = userAgent.length > 0 ? userAgent : ['*']
  const group = [
    ...agents.map((ua) => `User-agent: ${ua}`),
    ...allow.map((rule) => `Allow: ${rule}`),
    ...disallow.map((rule) => `Disallow: ${rule}`),
    ...(crawlDelay !== null ? [`Crawl-delay: ${crawlDelay}`] : []),
  ].join('\n')
  const blocks: string[] = [group]
  for (const item of groups) {
    const lines = [
      ...toArray(item.userAgent).map((ua) => `User-agent: ${ua}`),
      ...toArray(item.allow).map((rule) => `Allow: ${rule}`),
      ...toArray(item.disallow).map((rule) => `Disallow: ${rule}`),
      ...(typeof item.crawlDelay === 'number' ? [`Crawl-delay: ${item.crawlDelay}`] : []),
    ]
    if (lines.length > 0) blocks.push(lines.join('\n'))
  }
  if (extra.length > 0) blocks.push(extra.join('\n'))
  if (withSitemap && sitemapUrl) blocks.push(`Sitemap: ${sitemapUrl}`)
  return `${blocks.join('\n\n')}\n`
}
