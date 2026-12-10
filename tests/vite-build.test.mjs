import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pluginUrl = new URL('../dist/index.js', import.meta.url).href
const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js')

test(
  '真实 vite build 触发 closeBundle 并生成 SEO 产物',
  { timeout: 120000 },
  async () => {
    const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'viteauto-seo-vite-'))
    try {
      await mkdir(path.join(projectRoot, 'src'), { recursive: true })
      await writeFile(
        path.join(projectRoot, 'index.html'),
        '<!doctype html><html lang="zh-CN"><head><title>Vite 集成</title></head><body><h1>Hi</h1></body></html>',
        'utf-8',
      )
      await writeFile(
        path.join(projectRoot, 'vite.config.mjs'),
        [
          `import { seo } from '${pluginUrl}'`,
          'export default {',
          "  plugins: [seo({ siteUrl: 'https://vite.example', changefreq: 'weekly', reportFile: 'reports/seo.json' })],",
          "  build: { outDir: 'dist' },",
          '}',
          '',
        ].join('\n'),
        'utf-8',
      )

      const result = spawnSync(process.execPath, [viteBin, 'build'], {
        cwd: projectRoot,
        encoding: 'utf-8',
        timeout: 90000,
      })
      assert.equal(result.status, 0, `vite build 失败：${result.stderr || result.stdout}`)

      const readDist = (rel) => readFile(path.join(projectRoot, 'dist', rel), 'utf-8')
      const html = await readDist('index.html')
      const sitemap = await readDist('sitemap.xml')
      const robots = await readDist('robots.txt')
      const report = JSON.parse(await readDist('reports/seo.json'))

      assert.match(html, /<meta name="description" content="Vite 集成">/)
      assert.match(html, /<meta name="robots" content="index,follow">/)
      assert.match(html, /<link rel="canonical" href="https:\/\/vite.example\/">/)
      assert.match(sitemap, /<loc>https:\/\/vite.example\/<\/loc>/)
      assert.match(sitemap, /<changefreq>weekly<\/changefreq>/)
      assert.match(robots, /Sitemap: https:\/\/vite.example\/sitemap\.xml/)
      assert.equal(report.siteUrl, 'https://vite.example')
      assert.equal(report.injected, 1)
    } finally {
      await rm(projectRoot, { recursive: true, force: true })
    }
  },
)
