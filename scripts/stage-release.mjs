import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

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

function sha256(filePath) {
  const hash = createHash('sha256')
  hash.update(readFileSync(filePath))
  return hash.digest('hex')
}

export function extractChangelogSection(changelogText, version) {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const headingRegex = new RegExp(`^##\\s+v?${escaped}\\s*$`, 'm')
  const match = headingRegex.exec(changelogText)
  if (!match) return ''
  const afterHeading = changelogText.slice(match.index + match[0].length)
  const nextHeading = /^##\s+/m.exec(afterHeading)
  const body = (nextHeading ? afterHeading.slice(0, nextHeading.index) : afterHeading).trim()
  return body
}

export function stageRelease({
  artifactsDir,
  outDir,
  version,
  tag = `v${version}`,
  repo = 'Fantasy1316/deskflow-ddc',
  changelogPath = fileURLToPath(new URL('../CHANGELOG.md', import.meta.url)),
  notesOut,
  manifestScript = fileURLToPath(new URL('./generate-updater-manifest.mjs', import.meta.url)),
}) {
  const resolvedArtifacts = resolve(artifactsDir)
  const resolvedOut = resolve(outDir)
  if (!existsSync(resolvedArtifacts)) {
    throw new Error(`Artifacts directory not found: ${resolvedArtifacts}`)
  }

  rmSync(resolvedOut, { recursive: true, force: true })
  mkdirSync(resolvedOut, { recursive: true })

  const files = walkFiles(resolvedArtifacts)
  const findRequired = (label, matcher) => {
    const found = files.find((file) => matcher(file, basename(file)))
    if (!found) throw new Error(`Missing required release artifact: ${label}`)
    return found
  }
  const findOptional = (matcher) => files.find((file) => matcher(file, basename(file)))

  const mappings = [
    [
      findRequired('macos-arm64 zip', (_, name) => name === 'Deskflow-DDC-macos-arm64.zip'),
      `Deskflow-DDC-${version}-macos-arm64.zip`,
    ],
    [
      findRequired('macos-x86_64 zip', (_, name) => name === 'Deskflow-DDC-macos-x86_64.zip'),
      `Deskflow-DDC-${version}-macos-x86_64.zip`,
    ],
    [
      findRequired('windows-x64 setup exe', (_, name) => /x64-setup\.exe$/i.test(name)),
      `Deskflow-DDC-${version}-windows-x64-setup.exe`,
    ],
    [
      findRequired('ubuntu-x64 deb', (_, name) => /amd64\.deb$/i.test(name)),
      `Deskflow-DDC-${version}-ubuntu24.04-x64-beta.deb`,
    ],
    [
      findRequired('ubuntu-arm64 deb', (_, name) => /arm64\.deb$/i.test(name)),
      `Deskflow-DDC-${version}-ubuntu24.04-arm64-beta.deb`,
    ],
  ]

  const optionalMappings = [
    [
      findOptional((_, name) => /x64-setup\.exe\.sig$/i.test(name)),
      `Deskflow-DDC-${version}-windows-x64-setup.exe.sig`,
    ],
    [
      findOptional((_, name) => name === 'Deskflow-DDC-macos-arm64.app.tar.gz'),
      'Deskflow-DDC-macos-arm64.app.tar.gz',
    ],
    [
      findOptional((_, name) => name === 'Deskflow-DDC-macos-arm64.app.tar.gz.sig'),
      'Deskflow-DDC-macos-arm64.app.tar.gz.sig',
    ],
    [
      findOptional((_, name) => name === 'Deskflow-DDC-macos-x86_64.app.tar.gz'),
      'Deskflow-DDC-macos-x86_64.app.tar.gz',
    ],
    [
      findOptional((_, name) => name === 'Deskflow-DDC-macos-x86_64.app.tar.gz.sig'),
      'Deskflow-DDC-macos-x86_64.app.tar.gz.sig',
    ],
  ]

  for (const [src, destName] of [...mappings, ...optionalMappings]) {
    if (!src) continue
    copyFileSync(src, join(resolvedOut, destName))
  }

  // Generate latest.json against the normalized publish directory so URLs match uploaded filenames.
  execFileSync(
    process.execPath,
    [
      manifestScript,
      '--artifacts-dir',
      resolvedOut,
      '--out',
      join(resolvedOut, 'latest.json'),
      '--version',
      version,
      '--tag',
      tag,
      '--repo',
      repo,
    ],
    { stdio: 'inherit' },
  )

  const stagedNames = readdirSync(resolvedOut)
    .filter((name) => name !== 'SHA256SUMS')
    .sort((a, b) => a.localeCompare(b))
  const checksumLines = stagedNames.map((name) => `${sha256(join(resolvedOut, name))}  ${name}`)
  writeFileSync(join(resolvedOut, 'SHA256SUMS'), `${checksumLines.join('\n')}\n`, 'utf8')

  if (notesOut) {
    let notes = ''
    if (existsSync(changelogPath)) {
      notes = extractChangelogSection(readFileSync(changelogPath, 'utf8'), version)
    }
    writeFileSync(resolve(notesOut), notes ? `${notes}\n` : '', 'utf8')
  }

  return [...stagedNames, 'SHA256SUMS']
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2))
  const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'))
  const version = (args.version || pkg.version).replace(/^v/, '')
  const staged = stageRelease({
    artifactsDir: args['artifacts-dir'] || 'artifacts',
    outDir: args['out-dir'] || 'publish',
    version,
    tag: args.tag || `v${version}`,
    repo: args.repo || 'Fantasy1316/deskflow-ddc',
    notesOut: args['notes-out'],
  })
  console.log(`Staged ${staged.length} release files for v${version}:\n${staged.join('\n')}`)
}
