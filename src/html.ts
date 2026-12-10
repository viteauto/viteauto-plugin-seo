import * as cheerio from 'cheerio'

/** 一条 hreflang 替代链接 */
export interface AlternateLink {
  hreflang: string
  href: string
}

/** 需要写入页面的 SEO 元数据 */
export interface SeoMetaInput {
  /** perRoute 指定的标题；不填则保留页面原有 <title> */
  title?: string
  /** perRoute 强制值；不填时保留页面已有标签，页面没有则用 fallbacks */
  description?: string | null
  keywords?: string | null
  robots?: string | null
  /** 全局默认值：仅在页面没有对应标签且没有 perRoute 强制值时使用 */
  fallbacks?: {
    description?: string
    keywords?: string
    robots?: string
  }
  /** 页面绝对 URL，用于补充 canonical；页面已有 canonical 时不覆盖 */
  canonical?: string | null
  /** 多语言替代链接 */
  alternates?: AlternateLink[]
  /** 额外注入的 meta，键为 name；显式配置，会覆盖已有同名标签 */
  customMeta?: Record<string, string>
  /** 额外注入的 meta，键为 property（如 og:title） */
  customMetaProperty?: Record<string, string>
  /** JSON-LD：true 用内置 WebPage schema（填入最终 title/description/url），或传自定义对象 */
  jsonLd?: boolean | Record<string, unknown>
  /** 内置 WebPage schema 使用的页面 URL */
  jsonLdUrl?: string
}

/**
 * 写入单个 meta 标签：
 * - forced 为空且页面已有同名标签 → 原样保留，不覆盖用户手写内容；
 * - forced 与 fallback 都为空且页面没有该标签 → 不插入空标签；
 * - 否则更新第一个标签并移除重复项，保证重复构建幂等。
 */
function setMeta(
  $: cheerio.CheerioAPI,
  attr: 'name' | 'property',
  key: string,
  forced: string | null | undefined,
  fallback: string,
): void {
  const head = $('head').first()
  const selector = `meta[${attr}="${key}"]`
  const existing = head.find(selector)
  const value = forced ?? fallback
  if ((forced === null || forced === undefined) && existing.length > 0) {
    existing.slice(1).remove()
    return
  }
  // 没有可写入的内容时不产生空 meta（如未配置 keywords）
  if (!value) {
    existing.remove()
    return
  }
  if (existing.length === 0) head.append(`<meta ${attr}="${key}">`)
  head.find(selector).first().attr('content', value)
  head.find(selector).slice(1).remove()
}

/** 确保文档存在 <head>，没有时补一个并放在 <html> 或文档开头 */
function ensureHead($: cheerio.CheerioAPI): void {
  if ($('head').length > 0) return
  const created = $('<head>')
  const html = $('html')
  if (html.length > 0) html.prepend(created)
  else $.root().prepend(created)
}

/** 补充 canonical；已有标签说明是用户手写的，保持不动 */
function setCanonical($: cheerio.CheerioAPI, href: string): void {
  const head = $('head').first()
  if (head.find('link[rel="canonical"]').length > 0) return
  head.append($('<link>').attr({ rel: 'canonical', href }))
}

/** 写入多语言链接：先移除本插件负责的语言，再按配置重建，保证重复构建不累积 */
function setAlternates($: cheerio.CheerioAPI, links: AlternateLink[]): void {
  if (links.length === 0) return
  const head = $('head').first()
  const managed = new Set(links.map((link) => link.hreflang))
  head.find('link[rel="alternate"]').each((_, element) => {
    if (managed.has($(element).attr('hreflang') ?? '')) $(element).remove()
  })
  for (const link of links) {
    head.append(
      $('<link>').attr({ rel: 'alternate', hreflang: link.hreflang, href: link.href }),
    )
  }
}

/** 写入 JSON-LD；带标记便于重复构建时替换而不是累积 */
function setJsonLd(
  $: cheerio.CheerioAPI,
  data: boolean | Record<string, unknown>,
  title: string,
  description: string,
  url: string,
): void {
  const head = $('head').first()
  head.find('script[type="application/ld+json"][data-viteauto-seo="jsonld"]').remove()
  const payload: Record<string, unknown> =
    typeof data === 'object' && data !== null
      ? data
      : {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: title,
          description,
          url,
        }
  // 防止内容中的 </script> 提前闭合标签
  const json = JSON.stringify(payload).replace(/</g, '\\u003c')
  head.append(
    $('<script>')
      .attr({ type: 'application/ld+json', 'data-viteauto-seo': 'jsonld' })
      .text(json),
  )
}

/** 读取最终 HTML 中 <meta name="robots"> 的 content，用于判断 noindex */
export function readMetaRobots(html: string): string {
  const tag = html.match(/<meta[^>]+name=["']robots["'][^>]*>/i)
  if (!tag) return ''
  const content = tag[0].match(/content=["']([^"']*)["']/i)
  return content ? content[1] : ''
}

/**
 * 向 HTML <head> 注入 title、description、robots、keywords、canonical、
 * hreflang、自定义 meta 与 JSON-LD。
 * cheerio 负责解析与序列化，属性内容由 cheerio 自动转义。
 */
export function applySeoMeta(html: string, input: SeoMetaInput): string {
  const $ = cheerio.load(html)
  ensureHead($)

  if (input.title !== undefined && input.title !== '') {
    const head = $('head').first()
    const titles = head.find('title')
    if (titles.length === 0) head.prepend('<title></title>')
    head.find('title').first().text(input.title)
    head.find('title').slice(1).remove()
  }

  // 既没有 perRoute 值、页面也没写 description 时，依次用全局默认值、标题文本兜底
  const titleFallback = $('head title').first().text().trim()
  const fallbacks = input.fallbacks ?? {}
  setMeta($, 'name', 'description', input.description, fallbacks.description || titleFallback)
  setMeta($, 'name', 'robots', input.robots, fallbacks.robots || 'index,follow')
  setMeta($, 'name', 'keywords', input.keywords, fallbacks.keywords || '')

  if (input.canonical) setCanonical($, input.canonical)
  if (input.alternates) setAlternates($, input.alternates)
  if (input.customMeta) {
    for (const [name, content] of Object.entries(input.customMeta)) {
      setMeta($, 'name', name, content, '')
    }
  }
  if (input.customMetaProperty) {
    for (const [property, content] of Object.entries(input.customMetaProperty)) {
      setMeta($, 'property', property, content, '')
    }
  }
  if (input.jsonLd) {
    const head = $('head').first()
    setJsonLd(
      $,
      input.jsonLd,
      head.find('title').first().text().trim(),
      head.find('meta[name="description"]').first().attr('content') ?? '',
      input.jsonLdUrl ?? '',
    )
  }

  return $.html()
}
