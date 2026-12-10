import assert from 'node:assert/strict'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { seo } from '../dist/index.js'
import { cleanup, createFixture, existsInDist, readDist, runSeo } from './helpers.mjs'

const require = createRequire(import.meta.url)
const roots = []

async function fixture(pages) {
  const root = await createFixture(pages)
  roots.push(root)
  return root
}

test.after(async () => {
  await Promise.all(roots.map(cleanup))
})

test('零配置：生成 sitemap/robots 并注入 description、robots、canonical', async () => {
  const root = await fixture()
  await runSeo(root)

  const sitemap = await readDist(root, 'sitemap.xml')
  const robots = await readDist(root, 'robots.txt')
  const html = await readDist(root, 'index.html')

  assert.match(sitemap, /<loc>https:\/\/example\.com\/<\/loc>/)
  assert.match(sitemap, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/)
  assert.equal(robots, 'User-agent: *\nAllow: /\n\nSitemap: https://example.com/sitemap.xml\n')
  assert.match(html, /<meta name="description" content="首页">/)
  assert.match(html, /<meta name="robots" content="index,follow">/)
  // 未配置 keywords 时不应插入空标签
  assert.doesNotMatch(html, /<meta name="keywords"/)
  assert.match(html, /<link rel="canonical" href="https:\/\/example\.com\/">/)
})

test('配置 keywords 后注入内容，页面手写 keywords 则保留', async () => {
  const root = await fixture({
    'index.html': '<!doctype html><html><head><title>首页</title></head></html>',
    'keep.html':
      '<!doctype html><html><head><title>保留</title><meta name="keywords" content="手写,词"></head></html>',
  })
  await runSeo(root, { keywords: ['a', 'b'] })

  assert.match(await readDist(root, 'index.html'), /<meta name="keywords" content="a, b">/)
  assert.match(await readDist(root, 'keep.html'), /<meta name="keywords" content="手写,词">/)
})

test('Vite base 与 prettyUrls:false 一起决定页面 URL', async () => {
  const root = await fixture({
    'about.html': '<!doctype html><html><head><title>关于</title></head><body>about</body></html>',
  })
  await runSeo(root, { prettyUrls: false }, { base: '/docs/' })

  const sitemap = await readDist(root, 'sitemap.xml')
  const html = await readDist(root, 'about.html')
  assert.match(sitemap, /<loc>https:\/\/example\.com\/docs\/about\.html<\/loc>/)
  assert.match(html, /<link rel="canonical" href="https:\/\/example\.com\/docs\/about\.html">/)
})

test('exclude 支持精确路由与 glob，排除页不进 sitemap 也不注入标签', async () => {
  const root = await fixture({
    'index.html': '<!doctype html><html><head><title>首页</title></head></html>',
    '_404.html': '<!doctype html><html><head><title>404</title></head></html>',
    'draft/secret.html': '<!doctype html><html><head><title>草稿</title></head></html>',
  })
  await runSeo(root, { exclude: ['/_404', '/draft/**'] })

  const sitemap = await readDist(root, 'sitemap.xml')
  assert.doesNotMatch(sitemap, /_404/)
  assert.doesNotMatch(sitemap, /draft/)
  for (const file of ['_404.html', 'draft/secret.html']) {
    const html = await readDist(root, file)
    assert.doesNotMatch(html, /name="robots"/)
    assert.doesNotMatch(html, /rel="canonical"/)
  }
})

test('perRoute 与全局 changefreq/priority 的合并与覆盖', async () => {
  const root = await fixture({
    'index.html': '<!doctype html><html><head><title>首页</title></head></html>',
    'blog/index.html': '<!doctype html><html><head><title>博客</title></head></html>',
    'blog/hello.html': '<!doctype html><html><head><title>文章</title></head></html>',
  })
  await runSeo(root, {
    changefreq: 'monthly',
    priority: 0.5,
    perRoute: {
      '/': { title: '首页 - 测试', priority: 1 },
      '/blog/**': { changefreq: 'weekly', description: '博客描述' },
      '/blog/hello': { priority: 0.8 },
    },
  })

  const sitemap = await readDist(root, 'sitemap.xml')
  assert.match(sitemap, /<changefreq>monthly<\/changefreq>/)
  assert.match(sitemap, /<changefreq>weekly<\/changefreq>/)
  assert.match(sitemap, /<priority>1<\/priority>/)
  assert.match(sitemap, /<priority>0\.8<\/priority>/)
  assert.match(sitemap, /<priority>0\.5<\/priority>/)

  const index = await readDist(root, 'index.html')
  const blogIndex = await readDist(root, 'blog/index.html')
  assert.match(index, /<title>首页 - 测试<\/title>/)
  assert.match(blogIndex, /content="博客描述"/)
})

test('自定义 sitemap/robots 路径与 robots 规则', async () => {
  const root = await fixture()
  await runSeo(root, {
    sitemapPath: 'seo/sitemap.xml',
    robotsPath: 'seo/robots.txt',
    robots: {
      userAgent: ['*', 'Googlebot'],
      allow: ['/'],
      disallow: ['/private/'],
      extra: ['Crawl-delay: 1'],
    },
  })

  assert.ok(await existsInDist(root, 'seo/sitemap.xml'))
  const robots = await readDist(root, 'seo/robots.txt')
  assert.match(robots, /User-agent: \*\nUser-agent: Googlebot\nAllow: \/\nDisallow: \/private\//)
  assert.match(robots, /Crawl-delay: 1/)
  assert.match(robots, /Sitemap: https:\/\/example\.com\/seo\/sitemap\.xml/)
})

test('关闭 sitemap 时 robots.txt 不再引用 sitemap', async () => {
  const root = await fixture()
  await runSeo(root, { sitemap: false })

  assert.ok(!(await existsInDist(root, 'sitemap.xml')))
  const robots = await readDist(root, 'robots.txt')
  assert.doesNotMatch(robots, /Sitemap:/)
})

test('hreflang 与 x-default 正确生成，用户 canonical 保留且重复构建不累积', async () => {
  const root = await fixture({
    'index.html': '<!doctype html><html><head><title>首页</title></head></html>',
    'about.html':
      '<!doctype html><html><head><title>关于</title><link rel="canonical" href="https://user.example/canonical"></head></html>',
  })
  const options = {
    hreflang: { en: 'https://en.example.com', 'zh-CN': 'https://example.com' },
    xDefault: 'zh-CN',
  }
  await runSeo(root, options)
  await runSeo(root, options)

  const index = await readDist(root, 'index.html')
  assert.match(index, /hreflang="en" href="https:\/\/en\.example\.com\/"/)
  assert.match(index, /hreflang="zh-CN" href="https:\/\/example\.com\/"/)
  assert.match(index, /hreflang="x-default" href="https:\/\/example\.com\/"/)
  assert.equal((index.match(/rel="canonical"/g) || []).length, 1)
  assert.equal((index.match(/rel="alternate"/g) || []).length, 3)

  const about = await readDist(root, 'about.html')
  assert.match(about, /href="https:\/\/user\.example\/canonical"/)
})

test('dryRun 不改写 HTML，也不生成 sitemap 与 robots', async () => {
  const root = await fixture()
  const before = await readDist(root, 'index.html')
  await runSeo(root, { dryRun: true, sitemapPath: 'seo/sitemap.xml', robotsPath: 'seo/robots.txt' })

  assert.equal(await readDist(root, 'index.html'), before)
  assert.ok(!(await existsInDist(root, 'sitemap.xml')))
  assert.ok(!(await existsInDist(root, 'robots.txt')))
  assert.ok(!(await existsInDist(root, 'seo/sitemap.xml')))
})

test('空 userAgent 回退 *、priority 越界钳制、canonical 可关闭', async () => {
  const root = await fixture()
  await runSeo(root, { canonical: false, priority: 2, robots: { userAgent: [] } })

  const robots = await readDist(root, 'robots.txt')
  const sitemap = await readDist(root, 'sitemap.xml')
  const html = await readDist(root, 'index.html')
  assert.match(robots, /User-agent: \*/)
  assert.match(sitemap, /<priority>1<\/priority>/)
  assert.doesNotMatch(html, /rel="canonical"/)
})

test('URL 中的特殊字符在 sitemap 中转义', async () => {
  const root = await fixture({
    'a&b.html': '<!doctype html><html><head><title>A/B</title></head></html>',
  })
  await runSeo(root)
  const sitemap = await readDist(root, 'sitemap.xml')
  assert.match(sitemap, /<loc>https:\/\/example\.com\/a&amp;b<\/loc>/)
})

test('ESM 与 CJS 均导出 seo 及默认导出', async () => {
  const esm = await import('../dist/index.js')
  const cjs = require('../dist/index.cjs')
  assert.equal(typeof esm.seo, 'function')
  assert.equal(typeof esm.default, 'function')
  assert.equal(typeof cjs.seo, 'function')
  assert.equal(typeof cjs.default, 'function')
})

test('jsonLd:true 注入内置 WebPage schema，重复构建不累积', async () => {
  const root = await fixture()
  const options = { jsonLd: true, description: '测试描述' }
  await runSeo(root, options)
  await runSeo(root, options)

  const html = await readDist(root, 'index.html')
  const scripts = [
    ...html.matchAll(/<script[^>]*data-viteauto-seo="jsonld"[^>]*>([\s\S]*?)<\/script>/g),
  ]
  assert.equal(scripts.length, 1)
  const data = JSON.parse(scripts[0][1])
  assert.equal(data['@type'], 'WebPage')
  assert.equal(data.name, '首页')
  assert.equal(data.description, '测试描述')
  assert.equal(data.url, 'https://example.com/')
})

test('jsonLd 支持完全自定义对象', async () => {
  const root = await fixture()
  await runSeo(root, {
    jsonLd: { '@context': 'https://schema.org', '@type': 'Organization', name: '科技酱' },
  })
  const html = await readDist(root, 'index.html')
  assert.match(html, /"@type":"Organization"/)
  assert.match(html, /"name":"科技酱"/)
})

test('customMeta 全局生效，perRoute 覆盖同名项', async () => {
  const root = await fixture({
    'index.html': '<!doctype html><html><head><title>首页</title></head></html>',
    'about.html': '<!doctype html><html><head><title>关于</title></head></html>',
  })
  await runSeo(root, {
    customMeta: { author: '全站作者', 'theme-color': '#fff' },
    perRoute: { '/': { customMeta: { author: '首页作者' } } },
  })

  const index = await readDist(root, 'index.html')
  const about = await readDist(root, 'about.html')
  assert.match(index, /<meta name="author" content="首页作者">/)
  assert.match(index, /<meta name="theme-color" content="#fff">/)
  assert.match(about, /<meta name="author" content="全站作者">/)
})

test('lastmodFormat:datetime 输出完整 UTC 时间', async () => {
  const root = await fixture()
  await runSeo(root, { lastmodFormat: 'datetime' })
  const sitemap = await readDist(root, 'sitemap.xml')
  assert.match(sitemap, /<lastmod>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z<\/lastmod>/)
})

test('concurrency 并发处理不影响结果完整性', async () => {
  const pages = Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [
      `p${i}.html`,
      `<!doctype html><html><head><title>P${i}</title></head></html>`,
    ]),
  )
  const root = await fixture(pages)
  await runSeo(root, { concurrency: 3 })

  const sitemap = await readDist(root, 'sitemap.xml')
  for (let i = 0; i < 12; i++) {
    assert.ok(sitemap.includes(`<loc>https://example.com/p${i}</loc>`))
  }
  assert.match(await readDist(root, 'p11.html'), /name="robots"/)
})

test('robots.groups 追加按爬虫分组的独立规则', async () => {
  const root = await fixture()
  await runSeo(root, {
    robots: {
      userAgent: '*',
      allow: ['/'],
      groups: [{ userAgent: 'GPTBot', disallow: ['/paid/'] }],
    },
  })
  const robots = await readDist(root, 'robots.txt')
  assert.match(robots, /User-agent: \*\nAllow: \//)
  assert.match(robots, /User-agent: GPTBot\nDisallow: \/paid\//)
})

test('perRoute.jsonLd 覆盖全局结构化数据', async () => {
  const root = await fixture({
    'index.html': '<!doctype html><html><head><title>首页</title></head></html>',
    'article.html': '<!doctype html><html><head><title>文章</title></head></html>',
  })
  await runSeo(root, {
    jsonLd: true,
    perRoute: { '/article': { jsonLd: { '@type': 'Article', headline: '测试文章' } } },
  })

  const index = await readDist(root, 'index.html')
  const article = await readDist(root, 'article.html')
  assert.match(index, /"@type":"WebPage"/)
  assert.match(article, /"@type":"Article"/)
  assert.match(article, /"headline":"测试文章"/)
  assert.doesNotMatch(article, /"@type":"WebPage"/)
})

test('maxUrlsPerSitemap 生成索引与分片', async () => {
  const pages = Object.fromEntries(
    Array.from({ length: 5 }, (_, i) => [
      `p${i}.html`,
      `<!doctype html><html><head><title>P${i}</title></head></html>`,
    ]),
  )
  const root = await fixture(pages)
  await runSeo(root, { maxUrlsPerSitemap: 2 })

  const index = await readDist(root, 'sitemap.xml')
  assert.match(index, /<sitemapindex /)
  for (let i = 1; i <= 3; i++) {
    assert.match(index, new RegExp(`<loc>https://example.com/sitemap-${i}.xml</loc>`))
  }
  assert.equal((await readDist(root, 'sitemap-1.xml').then((s) => s.match(/<url>/g) || [])).length, 2)
  assert.equal((await readDist(root, 'sitemap-3.xml').then((s) => s.match(/<url>/g) || [])).length, 1)
  assert.match(await readDist(root, 'robots.txt'), /Sitemap: https:\/\/example\.com\/sitemap\.xml/)
})

test('页面减少后遗留的 sitemap 分片会被清理', async () => {
  const pages = Object.fromEntries(
    Array.from({ length: 5 }, (_, i) => [
      `p${i}.html`,
      `<!doctype html><html><head><title>P${i}</title></head></html>`,
    ]),
  )
  const root = await fixture(pages)
  await runSeo(root, { maxUrlsPerSitemap: 2 })
  assert.ok(await existsInDist(root, 'sitemap-3.xml'))

  // 删掉两页后分片只剩 2 个，第 3 个必须被清掉
  await rm(path.join(root, 'dist', 'p3.html'))
  await rm(path.join(root, 'dist', 'p4.html'))
  await runSeo(root, { maxUrlsPerSitemap: 2 })

  assert.equal(await existsInDist(root, 'sitemap-3.xml'), false)
  assert.ok(await existsInDist(root, 'sitemap-2.xml'))
  const index = await readDist(root, 'sitemap.xml')
  assert.doesNotMatch(index, /sitemap-3\.xml/)
})

test('切回单文件时全部分片被清理，且不影响用户自建 XML', async () => {
  const pages = Object.fromEntries(
    Array.from({ length: 4 }, (_, i) => [
      `p${i}.html`,
      `<!doctype html><html><head><title>P${i}</title></head></html>`,
    ]),
  )
  const root = await fixture(pages)
  await runSeo(root, { maxUrlsPerSitemap: 2 })
  assert.ok(await existsInDist(root, 'sitemap-2.xml'))

  // 用户自己的 feed.xml 不该被误删
  await writeFile(path.join(root, 'dist', 'feed.xml'), '<rss/>', 'utf-8')
  await runSeo(root, { maxUrlsPerSitemap: 0 })

  assert.equal(await existsInDist(root, 'sitemap-1.xml'), false)
  assert.equal(await existsInDist(root, 'sitemap-2.xml'), false)
  assert.match(await readDist(root, 'sitemap.xml'), /<urlset /)
  assert.match(await readDist(root, 'feed.xml'), /<rss\/>/)
})

test('报告记录已清理的分片数量', async () => {
  const pages = Object.fromEntries(
    Array.from({ length: 6 }, (_, i) => [
      `p${i}.html`,
      `<!doctype html><html><head><title>P${i}</title></head></html>`,
    ]),
  )
  const root = await fixture(pages)
  await runSeo(root, { maxUrlsPerSitemap: 2, reportFile: 'seo.json' })
  await rm(path.join(root, 'dist', 'p4.html'))
  await rm(path.join(root, 'dist', 'p5.html'))
  await runSeo(root, { maxUrlsPerSitemap: 2, reportFile: 'seo.json' })

  const report = JSON.parse(await readDist(root, 'seo.json'))
  assert.equal(report.staleShardsRemoved, 1)
})

test('类型声明从包根导出', async () => {
  const dts = await readFile(new URL('../dist/index.d.ts', import.meta.url), 'utf-8')
  for (const name of [
    'SeoOptions',
    'SeoRouteOptions',
    'RobotsOptions',
    'RobotsGroupOptions',
    'PerRouteRule',
    'SeoOptionsFactory',
    'SeoOptionsInput',
    'SeoPage',
  ]) {
    assert.ok(dts.includes(name), `缺少类型导出：${name}`)
  }
})

test('siteUrl 只接受 http/https 并忽略 query/hash', async () => {
  const invalid = await fixture()
  await runSeo(invalid, { siteUrl: 'javascript:alert(1)' })
  assert.ok(!(await existsInDist(invalid, 'sitemap.xml')))

  const valid = await fixture()
  await runSeo(valid, { siteUrl: 'https://example.com/path/?utm=1#top' })
  assert.match(
    await readDist(valid, 'sitemap.xml'),
    /<loc>https:\/\/example\.com\/path\/<\/loc>/,
  )
})

test('perRoute.metaRobots 生效且 noindex 页面默认不进 sitemap', async () => {
  const root = await fixture({
    'index.html': '<!doctype html><html><head><title>首页</title></head></html>',
    'private.html': '<!doctype html><html><head><title>私密</title></head></html>',
  })
  await runSeo(root, {
    perRoute: { '/private': { metaRobots: 'noindex,nofollow' } },
  })

  const sitemap = await readDist(root, 'sitemap.xml')
  assert.doesNotMatch(sitemap, /\/private/)
  const html = await readDist(root, 'private.html')
  assert.match(html, /<meta name="robots" content="noindex,nofollow">/)
})

test('skipNoindexInSitemap:false 保留 noindex 页面', async () => {
  const root = await fixture({
    'private.html': '<!doctype html><html><head><title>私密</title></head></html>',
  })
  await runSeo(root, {
    skipNoindexInSitemap: false,
    metaRobots: 'noindex',
  })
  assert.match(await readDist(root, 'sitemap.xml'), /<loc>https:\/\/example\.com\/private<\/loc>/)
})

test('页面自己手写 noindex 时同样不进 sitemap', async () => {
  const root = await fixture({
    'index.html': '<!doctype html><html><head><title>首页</title></head></html>',
    'secret.html':
      '<!doctype html><html><head><title>私密</title><meta name="robots" content="noindex"></head></html>',
  })
  await runSeo(root)

  assert.doesNotMatch(await readDist(root, 'sitemap.xml'), /\/secret/)
  assert.match(await readDist(root, 'secret.html'), /content="noindex"/)
})

test('输出目录没有 HTML 时给出警告且不报错', async () => {
  const root = await createFixture({})
  roots.push(root)

  const warns = []
  const original = console.warn
  console.warn = (message) => warns.push(String(message))
  try {
    await runSeo(root)
  } finally {
    console.warn = original
  }

  assert.ok(warns.some((message) => message.includes('未找到任何 HTML 文件')))
  assert.equal(await existsInDist(root, 'sitemap.xml'), false)
})

test('excludeFromSitemap 只影响 sitemap，页面仍注入 meta', async () => {
  const root = await fixture({
    'thanks.html': '<!doctype html><html><head><title>致谢</title></head></html>',
  })
  await runSeo(root, { excludeFromSitemap: ['/thanks'] })

  assert.doesNotMatch(await readDist(root, 'sitemap.xml'), /\/thanks/)
  assert.match(await readDist(root, 'thanks.html'), /name="robots"/)
})

test('perRouteRules 用正则匹配并覆盖 perRoute', async () => {
  const root = await fixture({
    'preview/1.html': '<!doctype html><html><head><title>原标题</title></head></html>',
  })
  await runSeo(root, {
    perRoute: { '/preview/**': { title: '通配标题' } },
    perRouteRules: [
      { match: /^\/preview\/\d+$/, title: '正则标题', metaRobots: 'noindex' },
    ],
  })

  const html = await readDist(root, 'preview/1.html')
  assert.match(html, /<title>正则标题<\/title>/)
  assert.match(html, /<meta name="robots" content="noindex">/)
  assert.doesNotMatch(await readDist(root, 'sitemap.xml'), /\/preview\/1/)
})

test('函数式配置按 Vite mode 生成不同 siteUrl', async () => {
  const root = await fixture()
  const plugin = seo((env) => ({
    siteUrl: env.mode === 'production' ? 'https://prod.example' : 'https://dev.example',
    metaRobots: env.mode === 'production' ? 'index,follow' : 'noindex,nofollow',
    quiet: true,
  }))
  plugin.config({}, { mode: 'production', command: 'build', isSsrBuild: false, isPreview: false })
  plugin.configResolved({ root, base: '/', build: { outDir: 'dist' } })
  await plugin.closeBundle()

  assert.match(await readDist(root, 'sitemap.xml'), /<loc>https:\/\/prod\.example\/<\/loc>/)
  assert.match(await readDist(root, 'index.html'), /<meta name="robots" content="index,follow">/)
})

test('reportFile 输出 JSON 构建报告', async () => {
  const root = await fixture({
    'index.html': '<!doctype html><html><head><title>首页</title></head></html>',
    'draft.html': '<!doctype html><html><head><title>草稿</title></head></html>',
  })
  const options = {
    exclude: ['/draft'],
    reportFile: 'reports/seo.json',
    hreflang: { en: 'https://en.example.com' },
  }
  await runSeo(root, options)

  const report = JSON.parse(await readDist(root, 'reports/seo.json'))
  assert.equal(report.siteUrl, 'https://example.com')
  assert.equal(report.htmlFiles, 2)
  assert.equal(report.pages, 1)
  assert.equal(report.sitemapUrls, 1)
  assert.equal(report.excluded, 1)
  assert.equal(report.injected, 1)
  assert.equal(report.failed, 0)
  assert.equal(report.sitemap, 'sitemap.xml')
  assert.equal(report.robots, 'robots.txt')
  assert.equal(report.hreflangLanguages, 1)
  assert.equal(typeof report.durationMs, 'number')
})

test('customMetaProperty 注入 property 型 meta', async () => {
  const root = await fixture({
    'index.html':
      '<!doctype html><html><head><title>首页</title><meta property="og:title" content="旧标题"></head></html>',
  })
  await runSeo(root, {
    customMetaProperty: { 'og:title': '新标题', 'og:type': 'website' },
  })
  const html = await readDist(root, 'index.html')
  assert.match(html, /<meta property="og:title" content="新标题">/)
  assert.match(html, /<meta property="og:type" content="website">/)
  assert.doesNotMatch(html, /旧标题/)
})

test('excludeFromMeta 只排除 meta 注入，页面仍进 sitemap', async () => {
  const root = await fixture({
    'keep.html': '<!doctype html><html><head><title>保留</title></head></html>',
    'raw.html': '<!doctype html><html><head><title>原始</title></head></html>',
  })
  await runSeo(root, { excludeFromMeta: ['/raw'] })

  assert.match(await readDist(root, 'sitemap.xml'), /<loc>https:\/\/example\.com\/raw<\/loc>/)
  assert.match(await readDist(root, 'keep.html'), /name="robots"/)
  const raw = await readDist(root, 'raw.html')
  assert.doesNotMatch(raw, /name="robots"/)
  assert.doesNotMatch(raw, /rel="canonical"/)
})

test('robots 顶层与分组均支持 crawlDelay', async () => {
  const root = await fixture()
  await runSeo(root, {
    robots: {
      userAgent: '*',
      allow: ['/'],
      crawlDelay: 2,
      groups: [{ userAgent: 'GPTBot', disallow: ['/paid/'], crawlDelay: 10 }],
    },
  })
  const robots = await readDist(root, 'robots.txt')
  assert.match(robots, /Allow: \/\nCrawl-delay: 2/)
  assert.match(robots, /User-agent: GPTBot\nDisallow: \/paid\/\nCrawl-delay: 10/)
})
