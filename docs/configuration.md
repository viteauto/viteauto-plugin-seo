# 完整配置参考

> 安装：`npm i -D viteauto-plugin-seo`。`@viteauto/plugin-seo`、`plugin-seo` 是同一份代码的别名，选一个即可。
> 只有 `siteUrl` 必填，其余都有默认值。

## 完整示例

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import { seo, defineSeoOptions } from 'viteauto-plugin-seo'

const seoOptions = defineSeoOptions({
  siteUrl: 'https://www.example.com',
  description: '默认站点描述，用于没有单独描述的页面',
  keywords: ['Vite', 'SEO', '静态站点'],
  metaRobots: 'index,follow',

  // canonical 默认开启；页面已有 canonical 时保留原值
  canonical: true,
  // 多语言：每个页面都会输出对应的 hreflang 链接，并沿用 Vite base
  hreflang: {
    'en': 'https://en.example.com',
    'zh-CN': 'https://www.example.com',
  },
  xDefault: 'zh-CN', // 额外输出 hreflang="x-default"

  // JSON-LD：true 用内置 WebPage schema，也可传自定义对象；默认 false
  jsonLd: true,
  // 额外 meta，键为 name；perRoute 可再覆盖同名项
  customMeta: { author: '科技酱', 'theme-color': '#ffffff' },

  // 从 sitemap 和 meta 注入中排除这些路由
  exclude: ['/_404', '/draft/**', /^\/internal\//],
  // 只从 sitemap 排除：页面仍会注入 meta
  excludeFromSitemap: ['/thanks/**'],
  skipNoindexInSitemap: true, // noindex 页面默认不进 sitemap

  // 按路由覆盖 title / description / metaRobots / changefreq / priority
  // 支持 glob，后匹配规则覆盖先匹配规则
  perRoute: {
    '/': { title: '首页 - 示例站', description: '欢迎来到示例站首页', priority: 1 },
    '/about': {
      title: '关于我们 - 示例站',
      description: '了解我们的团队与故事',
      customMeta: { author: '关于页作者' },
    },
    '/blog/**': { description: '示例站技术博客', changefreq: 'weekly' },
    '/blog/hello-world': {
      title: '第一篇文章',
      description: '这是第一篇文章的专属描述',
      priority: 0.8,
      jsonLd: { '@type': 'Article', headline: '第一篇文章' },
    },
    '/private/**': { metaRobots: 'noindex,nofollow' },
  },
  // 数组规则可用正则，按声明顺序覆盖上面的 perRoute
  perRouteRules: [
    { match: /^\/preview\/\d+$/, title: '预览页', metaRobots: 'noindex' },
  ],

  // sitemap 全局默认值（页面未指定时生效）；不配置则不输出这两个字段
  changefreq: 'monthly',
  priority: 0.5,

  sitemapPath: 'sitemap.xml', // 可改为 'seo/sitemap.xml'
  robotsPath: 'robots.txt',
  maxUrlsPerSitemap: 50000, // 超过后自动生成 sitemap-1.xml... 与索引

  // robots.txt 自定义规则
  robots: {
    userAgent: '*',
    allow: ['/'],
    disallow: ['/admin/', '/private/'],
    // 按爬虫追加独立规则组
    groups: [{ userAgent: 'GPTBot', disallow: ['/paid/'] }],
    sitemap: true,
    extra: ['Crawl-delay: 1'],
  },

  prettyUrls: true, // 默认 true：/about.html -> /about；false 则保留 .html
  dryRun: false,    // true 时只预览，不写任何文件
  quiet: false,     // true 时只输出警告与错误
})

export default defineConfig({
  base: '/docs/', // 可选：插件会自动拼到所有 URL 上
  plugins: [seo(seoOptions)],
})
```

上面的配置在 `base: '/docs/'` 下生成的 URL 形如：

```
https://www.example.com/docs/
https://www.example.com/docs/about
https://www.example.com/docs/blog/hello-world
https://www.example.com/docs/sitemap.xml
https://en.example.com/docs/blog/hello-world   ← hreflang="en"
```

## 按环境配置

`seo()` 既可以传配置对象，也可以传一个函数，函数会在 Vite 的 `config` 阶段根据环境求值：

```ts
import { defineConfig } from 'vite'
import { seo } from 'viteauto-plugin-seo'

export default defineConfig({
  plugins: [
    seo(({ mode, command }) => ({
      siteUrl: mode === 'production' ? 'https://example.com' : 'https://staging.example.com',
      metaRobots: mode === 'production' ? 'index,follow' : 'noindex,nofollow',
      quiet: command !== 'build',
    })),
  ],
})
```

## 配置项

只有 `siteUrl` 必填，其他全部可选。

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `siteUrl` | `string` | **必填** | 站点域名，如 `https://example.com`；未写协议时自动补 `https://`。自动叠加 Vite `base` |
| `outDir` | `string` | vite `build.outDir` | 覆盖构建输出目录（相对项目根目录或绝对路径） |
| `description` | `string` | `''` | 全站默认 description，仅当页面未写 description 时生效；`perRoute` 优先级更高 |
| `keywords` | `string \| string[]` | `''` | 全站默认 keywords，仅当页面未写 keywords 时生效；数组以 `, ` 连接 |
| `metaRobots` | `string` | `'index,follow'` | 页面没有 `<meta name="robots">` 时注入的内容 |
| `canonical` | `boolean` | `true` | 是否补充 `<link rel="canonical">`；页面已有 canonical 时保留原值 |
| `hreflang` | `Record<string, string>` | `{}` | 语言代码 → 该语言站点根 URL，如 `{ en: 'https://en.example.com' }` |
| `xDefault` | `string` | `''` | `hreflang` 中的某个语言代码，额外输出一条 `hreflang="x-default"` |
| `jsonLd` | `boolean \| Record<string, unknown>` | `false` | `true` 用内置 WebPage schema，也可传自定义 JSON-LD 对象 |
| `customMeta` | `Record<string, string>` | `{}` | 额外注入的 name 型 meta；显式配置，会覆盖同名标签 |
| `customMetaProperty` | `Record<string, string>` | `{}` | 额外注入的 property 型 meta（如 `og:title`）；会覆盖同名标签 |
| `robots` | `RobotsOptions` | 见下 | robots.txt 规则 |
| `exclude` | `string \| RegExp \| (string \| RegExp)[]` | `[]` | 排除的路由：既不进 sitemap 也不注入标签；字符串支持 glob |
| `excludeFromSitemap` | `string \| RegExp \| (string \| RegExp)[]` | `[]` | 只从 sitemap 排除，页面仍注入 meta |
| `excludeFromMeta` | `string \| RegExp \| (string \| RegExp)[]` | `[]` | 只从 meta 注入排除，页面仍进 sitemap |
| `skipNoindexInSitemap` | `boolean` | `true` | metaRobots 含 `noindex` 的页面是否不进 sitemap |
| `perRoute` | `Record<string, SeoRouteOptions>` | `{}` | 按路由覆盖字段；键支持路由字符串或 glob |
| `perRouteRules` | `PerRouteRule[]` | `[]` | 数组形式的路由规则，`match` 支持正则，按声明顺序覆盖 `perRoute` |
| `prettyUrls` | `boolean` | `true` | `about.html` 是否映射为 `/about`；`false` 时保留 `.html` 后缀 |
| `changefreq` | `string` | `''` | sitemap 的 `<changefreq>` 默认值，留空则不输出该字段 |
| `priority` | `number` | — | sitemap 的 `<priority>` 默认值（0-1，保留一位小数），不配置则不输出 |
| `sitemap` | `boolean` | `true` | 是否生成 sitemap；关闭后 robots.txt 也不会写入 `Sitemap:` 行 |
| `sitemapPath` | `string` | `'sitemap.xml'` | sitemap 输出路径，相对 `outDir`，可含子目录 |
| `maxUrlsPerSitemap` | `number` | `0` | 每个分片最多 URL 数；`0` 表示不分片，超过后生成索引 + `sitemap-N.xml` |
| `robotsTxt` | `boolean` | `true` | 是否生成 robots.txt |
| `robotsPath` | `string` | `'robots.txt'` | robots 输出路径，相对 `outDir`，可含子目录 |
| `lastmodFormat` | `'date' \| 'datetime'` | `'date'` | sitemap `lastmod` 输出 `YYYY-MM-DD` 或完整 UTC 时间 |
| `concurrency` | `number` | `4` | 页面处理并发数，大站点可调大 |
| `reportFile` | `string` | — | 构建报告 JSON 的输出路径（相对 `outDir`），可含子目录；默认不输出 |
| `dryRun` | `boolean` | `false` | 只打印页面 → URL 映射，不写任何文件 |
| `quiet` | `boolean` | `false` | 静默模式，只输出警告与错误（CI 友好） |

`perRoute` / `perRouteRules` 子项：`title`、`description`、`metaRobots`、`changefreq`、`priority`、`customMeta`、`jsonLd`，均为可选（`perRouteRules` 另需 `match`）。

`robots` 子项：

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `userAgent` | `string \| string[]` | `'*'` | 写入一行或多行 `User-agent:`；传空数组回退为 `'*'` |
| `allow` | `string \| string[]` | `['/']` | `Allow:` 规则，默认允许全部抓取 |
| `disallow` | `string \| string[]` | `[]` | `Disallow:` 规则 |
| `crawlDelay` | `number` | — | 默认组的 `Crawl-delay`（秒），不配置则不输出 |
| `groups` | `RobotsGroupOptions[]` | `[]` | 追加独立规则组（如针对 GPTBot），顶层配置仍作为默认组；组内也可设 `crawlDelay` |
| `sitemap` | `boolean` | `true` | 是否在末尾写入 `Sitemap:` 行；未生成 sitemap 时自动省略 |
| `extra` | `string[]` | `[]` | 原样追加的自定义行，如 `Crawl-delay: 1` |

## 类型导入

配置类型可从包根直接导入：

```ts
import {
  seo,
  defineSeoOptions,
  type SeoOptions,
  type SeoOptionsInput,
  type SeoRouteOptions,
} from 'viteauto-plugin-seo'
```

