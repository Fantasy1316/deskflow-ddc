import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i]
    if (key.startsWith('--')) {
      args[key.slice(2)] = argv[i + 1]
      i++
    }
  }
  return args
}

function walkFiles(dir) {
  const results = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) results.push(...walkFiles(full))
    else results.push(full)
  }
  return results
}

const args = parseArgs(process.argv.slice(2))
const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'))
const version = (args.version || pkg.version).replace(/^v/, '')
const tag = args.tag || `v${version}`
const artifactsDir = resolve(args['artifacts-dir'] || 'artifacts')
const outPath = resolve(args.out || 'latest.json')
const repo = args.repo || 'Fantasy1316/deskflow-ddc'
const baseUrl = `https://github.com/${repo}/releases/download/${tag}`

if (!existsSync(artifactsDir)) {
  console.error(`Artifacts directory not found: ${artifactsDir}`)
  process.exit(1)
}

const files = walkFiles(artifactsDir)
const platforms = {}

function register(platformKey, matcher) {
  const artifact = files.find((file) => matcher(basename(file)))
  if (!artifact) return
  const sigPath = `${artifact}.sig`
  if (!existsSync(sigPath)) {
    console.warn(`Signature missing for ${basename(artifact)}, skipping ${platformKey}`)
    return
  }
  const signature = readFileSync(sigPath, 'utf8').trim()
  if (!signature) return
  platforms[platformKey] = {
    signature,
    url: `${baseUrl}/${encodeURIComponent(basename(artifact))}`,
  }
}

register('darwin-aarch64', (name) => name === 'Deskflow-DDC-macos-arm64.app.tar.gz')
register('darwin-x86_64', (name) => name === 'Deskflow-DDC-macos-x86_64.app.tar.gz')
register('windows-x86_64', (name) => /x64-setup\.exe$/i.test(name))

if (Object.keys(platforms).length === 0) {
  console.log('No signed updater artifacts found; skipping latest.json generation.')
  process.exit(0)
}

const manifest = {
  version,
  notes: args.notes || `Deskflow DDC v${version}`,
  pub_date: new Date().toISOString(),
  platforms,
}

writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
console.log(`Generated ${outPath} with platforms: ${Object.keys(platforms).join(', ')}`)
