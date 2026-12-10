import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { ConfigEnv, Plugin, ResolvedConfig } from 'vite'
import type { AlternateLink } from './html'
import type { ResolvedSeoOptions, SeoOptions, SeoPage } from './types'
import { applySeoMeta, readMetaRobots } from './html'
import { buildRobotsTxt, buildSitemap, buildSitemapIndex } from './generators'
import {
  buildAbsoluteUrl,
  findHtmlFiles,
  getBasePath,
  htmlFileToRoute,
  includesNoindex,
  matchesRoute,
  normalizePriority,
  normalizeSiteUrl,
  posixRel,
  resolveRouteOptions,
  runWithConcurrency,
  toArray,
} from './utils'

const PLUGIN_NAME = 'viteauto-plugin-seo'

/* ---------------- 终端着色（无依赖） ---------------- */
const c = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  gray: '\x1b[90m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
}

function log(message: string, quiet?: boolean): void {
  if (!quiet) console.log(`${c.cyan}[${PLUGIN_NAME}]${c.reset} ${message}`)
}

function logWarn(message: string): void {
  console.warn(`${c.yellow}[${PLUGIN_NAME}][警告]${c.reset} ${message}`)
}

function logError(message: string): void {
  console.error(`${c.red}[${PLUGIN_NAME}][错误]${c.reset} ${message}`)
}

/** 合并用户配置与默认值：除 siteUrl 外全部零配置可用 */
export function resolveOptions(user: SeoOptions): ResolvedSeoOptions {
  const robots = user.robots ?? {}
  return {
    siteUrl: normalizeSiteUrl(user.siteUrl),
    outDir: user.outDir ?? null,
    description: user.description ?? '',
    keywords: toArray(user.keywords).join(', '),
    metaRobots: user.metaRobots ?? 'index,follow',
    canonical: user.canonical ?? true,
    hreflang: user.hreflang ?? {},
    xDefault: user.xDefault ?? '',
    jsonLd: user.jsonLd ?? false,
    customMeta: user.customMeta ?? {},
    customMetaProperty: user.customMetaProperty ?? {},
    robots: {
      userAgent: toArray(robots.userAgent ?? '*'),
      allow: toArray(robots.allow ?? '/'),
      disallow: toArray(robots.disallow ?? []),
      crawlDelay:
        typeof robots.crawlDelay === 'number' && Number.isFinite(robots.crawlDelay)
          ? robots.crawlDelay
          : null,
      groups: robots.groups ?? [],
      sitemap: robots.sitemap ?? true,
      extra: robots.extra ?? [],
    },
    exclude: toArray(user.exclude),
    excludeFromSitemap: toArray(user.excludeFromSitemap),
    excludeFromMeta: toArray(user.excludeFromMeta),
    skipNoindexInSitemap: user.skipNoindexInSitemap ?? true,
    perRoute: user.perRoute ?? {},
    perRouteRules: user.perRouteRules ?? [],
    prettyUrls: user.prettyUrls ?? true,
    changefreq: user.changefreq ?? '',
    priority: normalizePriority(user.priority),
    sitemap: user.sitemap ?? true,
    sitemapPath: user.sitemapPath ?? 'sitemap.xml',
    maxUrlsPerSitemap: Math.max(0, Math.floor(user.maxUrlsPerSitemap ?? 0)) || 0,
    robotsTxt: user.robotsTxt ?? true,
    robotsPath: user.robotsPath ?? 'robots.txt',
    lastmodFormat: user.lastmodFormat ?? 'date',
    concurrency: user.concurrency ?? 4,
    reportFile: user.reportFile ?? '',
    dryRun: user.dryRun ?? false,
    quiet: user.quiet ?? false,
  }
}

/** 根据 Vite 环境（mode / command）动态返回配置 */
export type SeoOptionsFactory = (env: ConfigEnv) => SeoOptions

/** seo() 接受静态配置对象或配置工厂函数 */
export type SeoOptionsInput = SeoOptions | SeoOptionsFactory

/**
 * ViteAuto SEO 插件。
 * 在 closeBundle 阶段扫描 dist 下的 HTML，生成 sitemap.xml / robots.txt，
 * 并把 description、robots、keywords、canonical、hreflang 写回每个页面。
 */
export function seo(input: SeoOptionsInput): Plugin {
  // 工厂形式在 config 钩子中按 mode 重新求值；此处先用空配置占位
  let options = resolveOptions(typeof input === 'function' ? { siteUrl: '' } : input)
  let viteConfig: ResolvedConfig | undefined

  return {
    name: PLUGIN_NAME,
    enforce: 'post',
    apply: 'build',

    config(_config, env) {
      if (typeof input === 'function') options = resolveOptions(input(env))
    },

    configResolved(resolved) {
      viteConfig = resolved
    },

    async closeBundle() {
      const config = viteConfig
      if (!config) return

      if (!options.siteUrl) {
        logError('siteUrl 缺失或无效（仅支持 http/https），已跳过 SEO 文件生成。示例：seo({ siteUrl: "https://example.com" })')
        return
      }

      const startedAt = Date.now()
      const root = config.root || process.cwd()
      const outDir = path.resolve(root, options.outDir ?? config.build?.outDir ?? 'dist')
      const basePath = getBasePath(config.base)
      // 自定义文件名可能带子目录，写入前需要建目录；URL 一律使用 POSIX 分隔符
      const sitemapRel = (options.sitemapPath.replace(/^\/+/, '') || 'sitemap.xml').split('\\').join('/')
      const robotsRel = (options.robotsPath.replace(/^\/+/, '') || 'robots.txt').split('\\').join('/')
      const sitemapUrl = buildAbsoluteUrl(options.siteUrl, basePath, `/${sitemapRel}`)

      // 1. 扫描并筛选页面
      const htmlFiles = await findHtmlFiles(outDir)
      if (htmlFiles.length === 0) {
        logWarn(
          `在输出目录中未找到任何 HTML 文件，已跳过 SEO 生成：${outDir}（请确认 build.outDir 或 outDir 配置是否正确）`,
        )
        return
      }
      const pages: SeoPage[] = []
      let excluded = 0
      for (const file of htmlFiles) {
        const fileRel = posixRel(outDir, file)
        const route = htmlFileToRoute(fileRel, options.prettyUrls)
        if (options.exclude.some((matcher) => matchesRoute(route, matcher))) {
          excluded++
          continue
        }
        let mtime: Date
        try {
          mtime = (await stat(file)).mtime
        } catch (error) {
          logWarn(`读取文件时间失败（${fileRel}）：${error instanceof Error ? error.message : String(error)}`)
          continue
        }
        const routeOptions = resolveRouteOptions(route, options.perRoute, options.perRouteRules)
        pages.push({
          file,
          fileRel,
          route,
          url: buildAbsoluteUrl(options.siteUrl, basePath, route),
          lastmod: mtime,
          changefreq: routeOptions.changefreq ?? options.changefreq,
          priority: routeOptions.priority ?? options.priority ?? undefined,
        })
      }

      // sitemap 的排除范围比 meta 注入更窄：只排除指定路由与 noindex 页面
      let sitemapPages = pages.filter((page) => {
        if (options.excludeFromSitemap.some((matcher) => matchesRoute(page.route, matcher))) {
          return false
        }
        if (!options.skipNoindexInSitemap) return true
        const routeOptions = resolveRouteOptions(page.route, options.perRoute, options.perRouteRules)
        return !includesNoindex(routeOptions.metaRobots ?? options.metaRobots)
      })
      // meta 注入的排除范围同样独立：被排除的页面仍可留在 sitemap 中
      const metaPages = pages.filter(
        (page) => !options.excludeFromMeta.some((matcher) => matchesRoute(page.route, matcher)),
      )

      if (options.dryRun) {
        log(`${c.bold}dryRun 模式：仅预览，不写入任何文件${c.reset}`, options.quiet)
        if (!options.quiet) {
          for (const page of pages) {
            console.log(
              `  ${c.gray}·${c.reset} ${page.fileRel} ${c.gray}->${c.reset} ${c.green}${page.url}${c.reset}`,
            )
          }
          console.log(
            `  计划写入：${options.sitemap ? sitemapRel : '（跳过 sitemap）'}、${options.robotsTxt ? robotsRel : '（跳过 robots）'}；计划处理 ${pages.length} 个页面`,
          )
        }
        return
      }

      // 2. 回写每个页面的 SEO meta；单页失败不影响整体构建
      let injected = 0
      let failed = 0
      // 页面自己手写的 noindex 同样不该进 sitemap，注入后按最终内容判定
      const noindexFiles = new Set<string>()
      await runWithConcurrency(metaPages, options.concurrency, async (page) => {
        try {
          const html = await readFile(page.file, 'utf-8')
          const routeOptions = resolveRouteOptions(page.route, options.perRoute, options.perRouteRules)
          // hreflang 的站点根来自配置；与当前站点共用 Vite base 子路径
          const alternates: AlternateLink[] = Object.entries(options.hreflang).map(
            ([lang, localeSiteUrl]) => ({
              hreflang: lang,
              href: buildAbsoluteUrl(normalizeSiteUrl(localeSiteUrl), basePath, page.route),
            }),
          )
          if (options.xDefault && options.hreflang[options.xDefault]) {
            const href = buildAbsoluteUrl(
              normalizeSiteUrl(options.hreflang[options.xDefault]),
              basePath,
              page.route,
            )
            if (!alternates.some((item) => item.hreflang === 'x-default')) {
              alternates.push({ hreflang: 'x-default', href })
            }
          }
          const next = applySeoMeta(html, {
            title: routeOptions.title,
            // 只有 perRoute 是强制值；页面已有标签优先于全局默认值
            description: routeOptions.description,
            robots: routeOptions.metaRobots,
            fallbacks: {
              description: options.description,
              keywords: options.keywords,
              robots: options.metaRobots,
            },
            canonical: options.canonical ? page.url : null,
            alternates,
            // perRoute 的具体标签覆盖全局同名标签
            customMeta: { ...options.customMeta, ...routeOptions.customMeta },
            customMetaProperty: options.customMetaProperty,
            jsonLd: routeOptions.jsonLd ?? options.jsonLd,
            jsonLdUrl: page.url,
          })
          if (next !== html) {
            await writeFile(page.file, next, 'utf-8')
            injected++
            // 内容变化后文件 mtime 已更新，同步给 sitemap，避免 lastmod 落后一次构建
            try {
              page.lastmod = (await stat(page.file)).mtime
            } catch {
              /* 保留扫描时的时间即可 */
            }
          }
          if (options.skipNoindexInSitemap && includesNoindex(readMetaRobots(next))) {
            noindexFiles.add(page.fileRel)
          }
        } catch (error) {
          logWarn(
            `页面 meta 注入失败（${page.fileRel}）：${error instanceof Error ? error.message : String(error)}`,
          )
          failed++
        }
      })

      // 3. 生成 sitemap 与 robots；两者独立处理，单个失败不影响另一个
      // 注入阶段发现的页面级 noindex 在这里补一次过滤
      if (options.skipNoindexInSitemap && noindexFiles.size > 0) {
        sitemapPages = sitemapPages.filter((page) => !noindexFiles.has(page.fileRel))
      }
      const writeOutput = async (relPath: string, content: string): Promise<void> => {
        const target = path.join(outDir, ...relPath.split('/'))
        await mkdir(path.dirname(target), { recursive: true })
        await writeFile(target, content, 'utf-8')
      }
      let staleShards = 0

      if (options.sitemap) {
        try {
          const limit = options.maxUrlsPerSitemap
          const dir = path.posix.dirname(sitemapRel)
          const base = path.posix.basename(sitemapRel).replace(/\.xml$/i, '') || 'sitemap'
          const shardDir = path.join(outDir, ...(dir === '.' ? [] : dir.split('/')))
          if (limit > 0 && sitemapPages.length > limit) {
            // 超过阈值：按 URL 排序切片，sitemap.xml 改为索引文件
            const sorted = sitemapPages.slice().sort((a, b) => a.url.localeCompare(b.url))
            const entries: Array<{ url: string; lastmod: Date }> = []
            const keep = new Set<string>()
            for (let i = 0, offset = 0; offset < sorted.length; i++, offset += limit) {
              const chunk = sorted.slice(offset, offset + limit)
              const rel = `${dir === '.' ? '' : `${dir}/`}${base}-${i + 1}.xml`
              await writeOutput(rel, buildSitemap(chunk, options.lastmodFormat))
              keep.add(path.posix.basename(rel))
              entries.push({
                url: buildAbsoluteUrl(options.siteUrl, basePath, `/${rel}`),
                lastmod: chunk.reduce(
                  (latest, page) => (page.lastmod > latest ? page.lastmod : latest),
                  chunk[0].lastmod,
                ),
              })
            }
            await writeOutput(sitemapRel, buildSitemapIndex(entries, options.lastmodFormat))
            staleShards += await removeStaleSitemapShards(shardDir, base, keep)
          } else {
            await writeOutput(sitemapRel, buildSitemap(sitemapPages, options.lastmodFormat))
            // 页面数回落后不再分片，上次构建遗留的分片会被索引文件抛弃，需清理掉
            staleShards += await removeStaleSitemapShards(shardDir, base, new Set())
          }
        } catch (error) {
          logError(
            `sitemap 写入失败（${sitemapRel}）：${error instanceof Error ? error.message : String(error)}`,
          )
        }
      }
      if (options.robotsTxt) {
        try {
          await writeOutput(
            robotsRel,
            buildRobotsTxt(
              options.robots.userAgent,
              options.robots.allow,
              options.robots.disallow,
              options.robots.groups,
              options.robots.crawlDelay,
              sitemapUrl,
              options.robots.extra,
              // 没有 sitemap 产物时不再宣称其存在
              options.sitemap && options.robots.sitemap,
            ),
          )
        } catch (error) {
          logError(
            `robots.txt 写入失败（${robotsRel}）：${error instanceof Error ? error.message : String(error)}`,
          )
        }
      }

      // 4. 可选的 JSON 报告，便于 CI 收集构建结果
      if (options.reportFile) {
        try {
          const report = {
            generatedAt: new Date().toISOString(),
            siteUrl: options.siteUrl,
            basePath,
            htmlFiles: htmlFiles.length,
            pages: pages.length,
            sitemapUrls: sitemapPages.length,
            excluded,
            excludedFromSitemap: pages.length - sitemapPages.length,
            excludedFromMeta: pages.length - metaPages.length,
            injected,
            failed,
            sitemap: options.sitemap ? sitemapRel : null,
            robots: options.robotsTxt ? robotsRel : null,
            sitemapShards:
              options.sitemap && options.maxUrlsPerSitemap > 0
                ? Math.ceil(sitemapPages.length / options.maxUrlsPerSitemap)
                : 0,
            staleShardsRemoved: staleShards,
            canonical: options.canonical,
            hreflangLanguages: Object.keys(options.hreflang).length,
            durationMs: Date.now() - startedAt,
          }
          await writeOutput(options.reportFile, `${JSON.stringify(report, null, 2)}\n`)
        } catch (error) {
          logError(
            `报告写入失败（${options.reportFile}）：${error instanceof Error ? error.message : String(error)}`,
          )
        }
      }

      if (!options.quiet) {
        log(`${c.bold}SEO 生成报告${c.reset}`)
        console.log(
          `  扫描 HTML：${htmlFiles.length}；排除：${excluded}；注入 meta：${injected}（跳过 ${pages.length - metaPages.length}）；失败：${failed}`,
        )
        console.log(
          `  sitemap URL 数：${options.sitemap ? sitemapPages.length : 0}（sitemap 排除 ${pages.length - sitemapPages.length}）`,
        )
        console.log(`  canonical：${options.canonical ? '开启' : '关闭'}；hreflang：${Object.keys(options.hreflang).length} 种语言`)
        console.log(`  输出目录：${c.green}${outDir}${c.reset}`)
        console.log(`  总耗时：${((Date.now() - startedAt) / 1000).toFixed(2)}s`)
      }
    },
  }
}

/**
 * 清理上次构建遗留、本次不再引用的 sitemap 分片（如 sitemap-3.xml）。
 * 只匹配 `<base>-<数字>.xml`，不会碰用户自己的其它 XML 文件。
 */
async function removeStaleSitemapShards(
  dir: string,
  base: string,
  keep: Set<string>,
): Promise<number> {
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    // 目录不存在说明本次也没写分片
    return 0
  }
  const pattern = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d+\\.xml$`, 'i')
  let removed = 0
  for (const name of names) {
    if (!pattern.test(name) || keep.has(name)) continue
    try {
      await unlink(path.join(dir, name))
      removed++
    } catch {
      // 删除失败不阻断构建，下次构建会再次尝试
    }
  }
  return removed
}

/** 类型辅助函数：在 vite.config.ts 中书写配置时获得完整提示 */
export function defineSeoOptions(options: SeoOptions): SeoOptions {
  return options
}

export type {
  PerRouteRule,
  ResolvedRobotsOptions,
  ResolvedSeoOptions,
  RobotsGroupOptions,
  RobotsOptions,
  RouteMatcher,
  SeoOptions,
  SeoPage,
  SeoRouteOptions,
} from './types'
export type { AlternateLink } from './html'

export default seo
