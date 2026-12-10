# 行为与产物

> 这里说明插件在构建期实际做了什么、产物长什么样，以及各种优先级规则。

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

## 行为说明

- 三种排除范围互相独立：`exclude` 既不进 sitemap 也不注入标签；`excludeFromSitemap` 只影响 sitemap；`excludeFromMeta` 只影响 meta 注入。
- `metaRobots` 含 `noindex` 的页面默认不进 sitemap（页面 meta 仍会注入），`skipNoindexInSitemap: false` 可关闭；页面自己手写的 `<meta name="robots" content="noindex">` 同样会被识别。
- `perRoute` 按声明顺序合并，随后 `perRouteRules` 按数组顺序覆盖；因此可以先写通配、再写精确或正则规则。
- `perRoute.title` 会更新 `<title>`；未配置时保持原样。
- `perRoute.description` 是强制值，会覆盖页面已有 description；全局 `description` / `keywords` / `metaRobots` 只在页面缺少对应标签时补充。
- 没有任何来源的 `keywords`（未配置且页面没写）不会插入空标签；`description` 缺省时用 `<title>` 文本兜底。
- 页面已有 `<link rel="canonical">` 不会被覆盖；`canonical: false` 可关闭注入。
- `customMeta`（name 型）、`customMetaProperty`（property 型）与 `perRoute.customMeta` 是显式配置，会覆盖同名标签；JSON-LD 脚本按标记重建，不会重复。
- `robots.groups` 按配置顺序追加为独立规则组，顶层配置始终是默认组。
- `siteUrl` 仅接受 http/https；协议缺失时补 `https://`，query/hash 会被忽略，非法协议会跳过生成并给出错误。
- HTML 被改写后会重新读取文件修改时间，`lastmod` 始终对应最终产物。
- `stat` 失败、HTML 解析失败、单页写入失败都只输出警告并继续，不中断构建；sitemap 与 robots 写入互相独立。
- `dryRun: true` 在任何写入之前返回，既不改写 HTML，也不生成 sitemap / robots。
- 分片数量减少或从分片切回单文件时，构建会自动清理上次遗留的 `sitemap-N.xml`（只匹配同名 `-数字.xml`，不动其它文件）。
- Vite dev 模式不执行（`apply: 'build'`），只在生产构建后运行。

