# 更新日志

本项目遵循语义化版本，版本号与 `package.json` 保持一致。

## 0.1.4

文档

- README「贡献者」只保留超链接名称：`[科技酱](https://github.com/techjiang)`

## 0.1.3

文档

- README「贡献者」改为名称超链接写法（`[科技酱 (TechSauce)](https://github.com/techjiang)`），不再拆成「维护者 / 贡献者」两行

## 0.1.2

修复

- 未配置 `keywords` 且页面也没有该标签时，不再插入空的 `<meta name="keywords" content="">`
- 页面自己手写的 `<meta name="robots" content="noindex">` 现在同样会从 sitemap 排除（此前只识别配置里的 `metaRobots`）
- 输出目录没有任何 HTML 时给出明确警告并跳过生成，不再静默产出空 sitemap
- sitemap / robots / 报告写入失败的错误信息补上具体文件路径

其它

- 从包根导出 `RobotsGroupOptions`，配置 robots 分组时可导入类型
- README 精简为首屏「介绍 + 30 秒用法」，完整配置与行为说明迁到 `docs/configuration.md`、`docs/behavior.md`

## 0.1.1

修复

- 分片数量减少（页面数下降）或从分片切回单文件时，上次构建遗留的 `sitemap-N.xml` 不再残留，构建时自动清理；只匹配 `<sitemap 名>-数字.xml`，不会误删其它 XML 文件
- JSON 报告新增 `staleShardsRemoved` 字段，便于确认清理结果

其它

- `package.json` 补充作者邮箱与 `contributors` 字段，贡献者归因到 [@techjiang](https://github.com/techjiang)

## 0.1.0

首个公开版本。

- 在 `closeBundle` 阶段扫描 `dist/` 下的 HTML，生成 `sitemap.xml` 与 `robots.txt`
- sitemap 支持 `lastmod`（date / datetime）、`changefreq`、`priority`，超过 `maxUrlsPerSitemap` 自动拆分为索引 + 分片
- robots.txt 支持默认组、按爬虫分组规则、`Crawl-delay`，自动附 `Sitemap:` 行
- 注入 `description`、`robots`、`keywords`、`canonical`、`hreflang` / `x-default`、name / property 型自定义 meta、JSON-LD
- `perRoute` / `perRouteRules`（正则）按页覆盖；`exclude`、`excludeFromSitemap`、`excludeFromMeta` 三个独立排除维度
- 函数式配置、`dryRun` 预览、`reportFile` JSON 报告、`concurrency` 并发处理
- ESM + CJS 双格式输出，配置类型从包根导出；31 项自动化测试含真实 `vite build` 集成测试
