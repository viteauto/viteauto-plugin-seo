import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { seo } from '../dist/index.js'

const DEFAULT_HTML =
  '<!doctype html><html lang="zh-CN"><head><title>首页</title></head><body>hi</body></html>'

/** 在系统临时目录创建含 dist/ 的独立工作区 */
export async function createFixture(pages = { 'index.html': DEFAULT_HTML }) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'viteauto-plugin-seo-'))
  for (const [rel, html] of Object.entries(pages)) {
    const target = path.join(root, 'dist', ...rel.split('/'))
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, html, 'utf-8')
  }
  return root
}

/** 模拟 Vite 的 configResolved + closeBundle，默认静默输出 */
export async function runSeo(root, options = {}, config = {}) {
  const plugin = seo({ siteUrl: 'https://example.com', quiet: true, ...options })
  plugin.configResolved({ root, base: '/', build: { outDir: 'dist' }, ...config })
  await plugin.closeBundle()
  return plugin
}

/** 读取 dist 下的文件 */
export function readDist(root, rel) {
  return readFile(path.join(root, 'dist', ...rel.split('/')), 'utf-8')
}

/** 判断 dist 下的文件是否存在 */
export async function existsInDist(root, rel) {
  try {
    await readDist(root, rel)
    return true
  } catch {
    return false
  }
}

export function cleanup(root) {
  return rm(root, { recursive: true, force: true })
}
