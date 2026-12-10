# viteauto-plugin-seo

[![CI](https://github.com/viteauto/viteauto-plugin-seo/actions/workflows/ci.yml/badge.svg)](https://github.com/viteauto/viteauto-plugin-seo/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/viteauto-plugin-seo.svg)](https://www.npmjs.com/package/viteauto-plugin-seo)
[![npm scoped](https://img.shields.io/npm/v/@viteauto/plugin-seo.svg?label=npm%20%40viteauto)](https://www.npmjs.com/package/@viteauto/plugin-seo)
[![license](https://img.shields.io/npm/l/viteauto-plugin-seo.svg)](https://github.com/viteauto/viteauto-plugin-seo/blob/main/LICENSE)

在 **Vite 构建完成**（`closeBundle`）后，自动扫描 `dist/` 中的 HTML，生成 `sitemap.xml` 与 `robots.txt`，并把 SEO meta / link 标签写回每个页面。

> 本项目由 **ViteAuto** 组织维护，是 ViteAuto 生态中的第二个插件。
> 插件导出函数名为 `seo`，同时提供默认导出，兼容 `import seo from ...` 与 `import { seo } from ...`。

## 特性

- **唯一必填项 `siteUrl`**，其余全部有合理默认值
- `sitemap.xml`：收录全部页面绝对 URL，`lastmod` 取 HTML 文件修改时间，可选 `changefreq` / `priority`；超过阈值自动拆分为索引 + 分片
- `robots.txt`：默认 `User-agent: *` + `Allow: /`，自动附上 `Sitemap:` 地址，支持按爬虫分组规则与 `Crawl-delay`
- 自动向每个页面 `<head>` 注入 `description`、`robots`、`keywords` meta，以及 `canonical`、`hreflang` link；可追加 name / property 型自定义 meta
- `exclude` 完全排除路由；`excludeFromSitemap` / `excludeFromMeta` 可分别只排除 sitemap 或只排除 meta 注入
- `perRoute` 为不同路由单独设置 `title`、`description`、`metaRobots`、changefreq / priority、自定义 meta 与 JSON-LD
- `noindex` 页面默认不进 sitemap；`perRouteRules` 支持用正则匹配路由
- 可选 JSON-LD 结构化数据（内置 WebPage schema 或完全自定义），支持页面级覆盖
- 自动识别 Vite `base` 子路径部署，URL 不会丢掉 `/docs/` 之类的前缀
- sitemap / robots 输出文件名、`lastmod` 格式可自定义，`dryRun` 可只预览不写文件
- 页面并发处理（`concurrency`），大站点构建更快
- 支持函数式配置（按 Vite `mode` / `command` 返回配置），可选 JSON 构建报告
- 重复构建幂等：不会重复插入标签，也不会覆盖用户手写的 meta / canonical
- ESM + CJS 双格式输出，TypeScript 类型完整（配置类型可从包根导入）

## 安装

```bash
npm i -D viteauto-plugin-seo
# 等价别名（同一份代码）：
# npm i -D @viteauto/plugin-seo
# npm i -D plugin-seo
```

三个包名同步发布同一版本，内容完全一致，选任意一个都可以，混用会装出重复副本，建议只保留一个。

## 最小用法（零配置，除 siteUrl 外）

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import { seo } from 'viteauto-plugin-seo'

export default defineConfig({
  plugins: [
    seo({
      siteUrl: 'https://example.com', // 必填
    }),
  ],
})
```

执行 `npm run build` 后：

- `dist/sitemap.xml`、`dist/robots.txt` 自动生成
- 每个 HTML 的 `<head>` 中出现（已有标签则更新，不重复插入）：

```html
<title>页面原有标题</title>
<meta name="description" content="页面已有 description，或 title 文本兜底">
<meta name="robots" content="index,follow">
<meta name="keywords" content="">
<link rel="canonical" href="https://example.com/about">
```

> 优先级：`perRoute` 强制值 > 页面已有 meta > 全局默认值 > 兜底值。未配置全局 `description` 且页面也没写时，用 `<title>` 文本兜底；`keywords` 没有值时写入空值占位。页面已有 `<meta name="robots">` 或 `<link rel="canonical">`（如手动 `noindex`）会被保留，不会被默认值覆盖。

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

## 生成物示例

`dist/sitemap.xml`（URL 按字典序排列，`lastmod` 使用文件修改时间的 UTC 日期；`changefreq` / `priority` 仅在配置后输出）：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://example.com/</loc>
    <lastmod>2026-12-10</lastmod>
    <changefreq>monthly</changefreq>
    <priority>1</priority>
  </url>
  <url>
    <loc>https://example.com/about</loc>
    <lastmod>2026-12-10</lastmod>
  </url>
</urlset>
```

`dist/robots.txt`（默认）：

```
User-agent: *
Allow: /

Sitemap: https://example.com/sitemap.xml
```

## 路由映射规则

| 构建文件 | 默认路由（`prettyUrls: true`） | `prettyUrls: false` |
| --- | --- | --- |
| `dist/index.html` | `/` | `/` |
| `dist/about.html` | `/about` | `/about.html` |
| `dist/blog/index.html` | `/blog/` | `/blog/index.html` |
| `dist/blog/hello.html` | `/blog/hello` | `/blog/hello.html` |

glob 匹配示例：

- `/_404` 精确匹配 404 页面
- `/draft/**` 匹配 `/draft/` 及其下所有层级
- `/blog/*` 只匹配 `/blog/` 下的一层路由
- 也可直接传正则，如 `/^\/internal\//`

## 多语言（hreflang）

`hreflang` 的键是语言/地区代码，值是该语言的站点根 URL。插件会把当前页面的路由（含 Vite `base`）拼到对应站点根上，为每个页面生成：

```html
<link rel="alternate" hreflang="en" href="https://en.example.com/docs/about">
<link rel="alternate" hreflang="zh-CN" href="https://www.example.com/docs/about">
<link rel="alternate" hreflang="x-default" href="https://www.example.com/docs/about">
```

配置 `xDefault` 指向已有的语言代码才会输出 `x-default`。重复构建时这些链接会按配置重建，不会累积。

## JSON-LD 与自定义 meta

`jsonLd: true` 会为每个页面输出内置 `WebPage` 结构化数据，字段取最终标题、description 与页面绝对 URL：

```html
<script type="application/ld+json" data-viteauto-seo="jsonld">
{"@context":"https://schema.org","@type":"WebPage","name":"关于我们","description":"...","url":"https://example.com/about"}
</script>
```

也可传任意对象完全自定义，例如 `jsonLd: { '@context': 'https://schema.org', '@type': 'Organization', name: '科技酱' }`。该脚本带标记，重复构建会替换而不是累积，内容中的 `<` 会被转义以避免破坏脚本标签。

`customMeta` 用键作为 `name` 注入额外 meta：`{ author: '科技酱', 'theme-color': '#fff' }` 生成 `<meta name="author" content="科技酱">` 等。`perRoute.customMeta` 会覆盖全局同名项；二者都是显式配置，因此会覆盖页面已有的同名标签。`perRoute.jsonLd` 可让单个页面使用不同的结构化数据（例如文章页用 `Article`）。

## sitemap 分片

配置 `maxUrlsPerSitemap: 50000` 后，超过阈值的站点会生成：

```
dist/sitemap.xml       # sitemapindex 索引
dist/sitemap-1.xml     # 第 1 片
dist/sitemap-2.xml     # 第 2 片
...
```

分片按 URL 字典序切分，每片的 `lastmod` 取片内最新文件时间；robots.txt 的 `Sitemap:` 仍指向索引文件。若 `sitemapPath` 含子目录（如 `seo/sitemap.xml`），分片会写在同目录下。

## JSON 构建报告

配置 `reportFile: 'reports/seo.json'` 后，构建结束会在 `dist/reports/seo.json` 写入：

```json
{
  "generatedAt": "2026-12-10T13:00:00.000Z",
  "siteUrl": "https://example.com",
  "basePath": "/docs",
  "htmlFiles": 12,
  "pages": 10,
  "sitemapUrls": 8,
  "excluded": 2,
  "excludedFromSitemap": 2,
  "excludedFromMeta": 0,
  "injected": 10,
  "failed": 0,
  "sitemap": "sitemap.xml",
  "robots": "robots.txt",
  "sitemapShards": 0,
  "canonical": true,
  "hreflangLanguages": 2,
  "durationMs": 152
}
```

`dryRun` 模式不写报告。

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

## 行为说明

- 三种排除范围互相独立：`exclude` 既不进 sitemap 也不注入标签；`excludeFromSitemap` 只影响 sitemap；`excludeFromMeta` 只影响 meta 注入。
- `metaRobots` 含 `noindex` 的页面默认不进 sitemap（页面 meta 仍会注入），`skipNoindexInSitemap: false` 可关闭。
- `perRoute` 按声明顺序合并，随后 `perRouteRules` 按数组顺序覆盖；因此可以先写通配、再写精确或正则规则。
- `perRoute.title` 会更新 `<title>`；未配置时保持原样。
- `perRoute.description` 是强制值，会覆盖页面已有 description；全局 `description` / `keywords` / `metaRobots` 只在页面缺少对应标签时补充。
- 页面已有 `<link rel="canonical">` 不会被覆盖；`canonical: false` 可关闭注入。
- `customMeta`（name 型）、`customMetaProperty`（property 型）与 `perRoute.customMeta` 是显式配置，会覆盖同名标签；JSON-LD 脚本按标记重建，不会重复。
- `robots.groups` 按配置顺序追加为独立规则组，顶层配置始终是默认组。
- `siteUrl` 仅接受 http/https；协议缺失时补 `https://`，query/hash 会被忽略，非法协议会跳过生成并给出错误。
- HTML 被改写后会重新读取文件修改时间，`lastmod` 始终对应最终产物。
- `stat` 失败、HTML 解析失败、单页写入失败都只输出警告并继续，不中断构建；sitemap 与 robots 写入互相独立。
- `dryRun: true` 在任何写入之前返回，既不改写 HTML，也不生成 sitemap / robots。
- 分片数量减少或从分片切回单文件时，构建会自动清理上次遗留的 `sitemap-N.xml`（只匹配同名 `-数字.xml`，不动其它文件）。
- Vite dev 模式不执行（`apply: 'build'`），只在生产构建后运行。

## 开发

```bash
npm install
npm run build       # tsup 打包到 dist/（ESM + CJS + d.ts）
npm run typecheck   # tsc --noEmit
npm test            # 自动 build 后运行 node:test 集成测试
```

## 贡献者

- 维护者：[科技酱 (TechSauce)](https://www.asoe.cn) · techsauce@tech.asoe.cn
- 贡献者：[@techjiang](https://github.com/techjiang) · techsauce@tech.asoe.cn

问题反馈与合并请求请提交到 [Issues](https://github.com/viteauto/viteauto-plugin-seo/issues)，变更记录见 [CHANGELOG.md](https://github.com/viteauto/viteauto-plugin-seo/blob/main/CHANGELOG.md)。

## 许可证

MIT © 科技酱 (TechSauce)
