# viteauto-plugin-seo

[![CI](https://github.com/viteauto/viteauto-plugin-seo/actions/workflows/ci.yml/badge.svg)](https://github.com/viteauto/viteauto-plugin-seo/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/viteauto-plugin-seo.svg)](https://www.npmjs.com/package/viteauto-plugin-seo)
[![npm scoped](https://img.shields.io/npm/v/@viteauto/plugin-seo.svg?label=npm%20%40viteauto)](https://www.npmjs.com/package/@viteauto/plugin-seo)
[![license](https://img.shields.io/npm/l/viteauto-plugin-seo.svg)](https://github.com/viteauto/viteauto-plugin-seo/blob/main/LICENSE)

Vite 构建完成（`closeBundle`）后自动扫描 `dist/` 里的 HTML，生成 `sitemap.xml` 与 `robots.txt`，并把 `description`、`robots`、`canonical`、`hreflang`、JSON-LD 写回每个页面的 `<head>`。

唯一必填项是 `siteUrl`，其余全部有默认值；重复构建幂等，不会重复插入标签，也不会覆盖你手写的 meta / canonical。

## 安装

```bash
npm i -D viteauto-plugin-seo
```

## 30 秒用法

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

- `dist/sitemap.xml`、`dist/robots.txt` 自动生成，`robots.txt` 末尾附上 `Sitemap:` 绝对地址
- 每个 HTML 的 `<head>` 补齐 `description`（缺省时用 `<title>` 文本兜底）、`robots`、`canonical`，已有同名标签保持原样

```html
<meta name="description" content="页面已有 description，或 title 文本兜底">
<meta name="robots" content="index,follow">
<link rel="canonical" href="https://example.com/about">
```

自动识别 Vite `base`（如 `/docs/`），URL 不会丢前缀；`dev` 模式不执行，只在生产构建后运行。

## 文档

| 文档 | 内容 |
| --- | --- |
| [完整配置参考](https://github.com/viteauto/viteauto-plugin-seo/blob/main/docs/configuration.md) | 完整配置表、完整示例、按环境配置、类型导入 |
| [行为与产物](https://github.com/viteauto/viteauto-plugin-seo/blob/main/docs/behavior.md) | 产物示例、路由映射规则、多语言、JSON-LD、分片、JSON 报告、行为与优先级 |
| [更新日志](https://github.com/viteauto/viteauto-plugin-seo/blob/main/CHANGELOG.md) | 版本变更记录 |

常用能力速览：`perRoute` / `perRouteRules`（支持正则）按页覆盖、`exclude` / `excludeFromSitemap` / `excludeFromMeta` 三种排除、`robots.groups` 分组规则、`maxUrlsPerSitemap` 分片、`reportFile` JSON 报告、`dryRun` 预览。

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

问题反馈与合并请求请提交到 [Issues](https://github.com/viteauto/viteauto-plugin-seo/issues)。

## 许可证

MIT © 科技酱 (TechSauce)
