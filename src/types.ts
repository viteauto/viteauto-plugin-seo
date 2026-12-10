/** 路径匹配项：精确路由、glob（支持 * 与 **）或正则表达式 */
export type RouteMatcher = string | RegExp

/** 单个路由的 SEO 覆盖项 */
export interface SeoRouteOptions {
  /** 覆盖页面 <title> 文本 */
  title?: string
  /** 覆盖页面 <meta name="description"> 内容 */
  description?: string
  /** 覆盖该页面在 sitemap 中的 changefreq */
  changefreq?: string
  /** 覆盖该页面在 sitemap 中的 priority（0-1） */
  priority?: number
  /** 覆盖该页面的 <meta name="robots">；含 noindex 时默认不进 sitemap */
  metaRobots?: string
  /** 该路由额外注入的 meta，键为 name；会覆盖全局 customMeta 与页面已有同名标签 */
  customMeta?: Record<string, string>
  /** 覆盖全局 jsonLd：true 用内置 schema，或传该页专属对象 */
  jsonLd?: boolean | Record<string, unknown>
}

/** 数组形式的路由规则：match 支持正则，优先级高于 perRoute 对象 */
export interface PerRouteRule extends SeoRouteOptions {
  /** 匹配路由的字符串/glob 或正则表达式 */
  match: RouteMatcher
}

/** robots.txt 中按 User-agent 分组的额外规则 */
export interface RobotsGroupOptions {
  /** 该组的 User-agent，至少一个 */
  userAgent: string | string[]
  /** 该组的 Allow 规则 */
  allow?: string | string[]
  /** 该组的 Disallow 规则 */
  disallow?: string | string[]
  /** 该组的 Crawl-delay（秒） */
  crawlDelay?: number
}

/** robots.txt 配置 */
export interface RobotsOptions {
  /** User-agent，默认 '*'，支持数组写多个；传空数组时回退为 '*' */
  userAgent?: string | string[]
  /** Allow 规则，默认 ['/']（允许全部抓取） */
  allow?: string | string[]
  /** Disallow 规则，默认 [] */
  disallow?: string | string[]
  /** 默认组的 Crawl-delay（秒），不配置则不输出 */
  crawlDelay?: number
  /** 追加的独立规则组，如针对 GPTbot 单独 disallow */
  groups?: RobotsGroupOptions[]
  /** 是否在末尾写入 Sitemap 行，默认 true；sitemap 生成为 false 时自动省略 */
  sitemap?: boolean
  /** 原样追加到 robots.txt 的自定义行 */
  extra?: string[]
}

/** 插件配置：只有 siteUrl 必填，其余均有默认值 */
export interface SeoOptions {
  /** 站点域名（必填），如 https://example.com；未写协议时自动补 https:// */
  siteUrl: string
  /** 覆盖构建输出目录（相对项目根目录或绝对路径），默认取 vite 的 build.outDir */
  outDir?: string
  /** 全站默认 description，默认空字符串（此时保留页面已有的 description） */
  description?: string
  /** 全站 keywords，字符串或数组；默认空（此时保留页面已有的 keywords） */
  keywords?: string | string[]
  /** <meta name="robots"> 的内容，默认 'index,follow' */
  metaRobots?: string
  /** 是否补充 <link rel="canonical">，默认 true；页面已有 canonical 时保留原值 */
  canonical?: boolean
  /** 多语言映射：语言代码 -> 该语言的站点根 URL，如 { en: 'https://en.example.com' } */
  hreflang?: Record<string, string>
  /** x-default 指向 hreflang 中的哪个语言代码，默认不输出 x-default */
  xDefault?: string
  /** 注入 JSON-LD：true 使用内置 WebPage schema，也可传自定义对象；默认 false */
  jsonLd?: boolean | Record<string, unknown>
  /** 额外注入的 name 型 meta，键为 name；默认不注入 */
  customMeta?: Record<string, string>
  /** 额外注入的 property 型 meta，键为 property（如 og:title）；默认不注入 */
  customMetaProperty?: Record<string, string>
  /** robots.txt 规则 */
  robots?: RobotsOptions
  /** 排除的路由：这些页面既不进 sitemap，也不注入标签。支持 glob，如 ['/_404', '/draft/**'] */
  exclude?: RouteMatcher | RouteMatcher[]
  /** 只从 sitemap 排除的路由；页面仍会注入 meta，默认 [] */
  excludeFromSitemap?: RouteMatcher | RouteMatcher[]
  /** 只从 meta 注入排除的路由；页面仍会进 sitemap，默认 [] */
  excludeFromMeta?: RouteMatcher | RouteMatcher[]
  /** metaRobots 含 noindex 的页面是否从 sitemap 排除，默认 true */
  skipNoindexInSitemap?: boolean
  /** 按路由覆盖 SEO 字段，键为路由或 glob */
  perRoute?: Record<string, SeoRouteOptions>
  /** 数组形式的路由规则，match 支持正则；按声明顺序覆盖 perRoute */
  perRouteRules?: PerRouteRule[]
  /** .html 文件是否映射为无扩展名的干净 URL，默认 true */
  prettyUrls?: boolean
  /** sitemap 的 <changefreq> 默认值，默认不输出该字段 */
  changefreq?: string
  /** sitemap 的 <priority> 默认值（0-1），默认不输出该字段 */
  priority?: number
  /** 是否生成 sitemap，默认 true */
  sitemap?: boolean
  /** sitemap 输出路径（相对 outDir），默认 'sitemap.xml' */
  sitemapPath?: string
  /** 每个 sitemap 最多收录多少 URL；超过后生成 sitemap 索引与分片，默认 0（不分片） */
  maxUrlsPerSitemap?: number
  /** 是否生成 robots.txt，默认 true */
  robotsTxt?: boolean
  /** robots 输出路径（相对 outDir），默认 'robots.txt' */
  robotsPath?: string
  /** sitemap lastmod 格式：'date' 为 YYYY-MM-DD，'datetime' 为完整 UTC 时间；默认 'date' */
  lastmodFormat?: 'date' | 'datetime'
  /** 页面处理并发数，默认 4；大站点可适当调大 */
  concurrency?: number
  /** 构建报告 JSON 的输出路径（相对 outDir），默认不输出 */
  reportFile?: string
  /** 只打印将要处理的内容，不写任何文件，默认 false */
  dryRun?: boolean
  /** 静默模式：只输出警告与错误，默认 false */
  quiet?: boolean
}

/** 归一化后的 robots.txt 配置 */
export interface ResolvedRobotsOptions {
  userAgent: string[]
  allow: string[]
  disallow: string[]
  crawlDelay: number | null
  groups: RobotsGroupOptions[]
  sitemap: boolean
  extra: string[]
}

/** 归一化后的插件配置 */
export interface ResolvedSeoOptions {
  siteUrl: string
  outDir: string | null
  description: string
  keywords: string
  metaRobots: string
  canonical: boolean
  hreflang: Record<string, string>
  xDefault: string
  jsonLd: boolean | Record<string, unknown>
  customMeta: Record<string, string>
  customMetaProperty: Record<string, string>
  robots: ResolvedRobotsOptions
  exclude: RouteMatcher[]
  excludeFromSitemap: RouteMatcher[]
  excludeFromMeta: RouteMatcher[]
  skipNoindexInSitemap: boolean
  perRoute: Record<string, SeoRouteOptions>
  perRouteRules: PerRouteRule[]
  prettyUrls: boolean
  changefreq: string
  priority: number | null
  sitemap: boolean
  sitemapPath: string
  maxUrlsPerSitemap: number
  robotsTxt: boolean
  robotsPath: string
  lastmodFormat: 'date' | 'datetime'
  concurrency: number
  reportFile: string
  dryRun: boolean
  quiet: boolean
}

/** 一个参与 SEO 生成的 HTML 页面 */
export interface SeoPage {
  /** 源文件绝对路径 */
  file: string
  /** 相对 outDir 的 POSIX 路径，如 blog/index.html */
  fileRel: string
  /** 站点路由，如 /、/blog/、/about */
  route: string
  /** 完整绝对 URL */
  url: string
  /** 文件修改时间，用于 sitemap 的 lastmod */
  lastmod: Date
  /** 由全局配置与 perRoute 合并后的 changefreq */
  changefreq?: string
  /** 由全局配置与 perRoute 合并后的 priority */
  priority?: number
}
