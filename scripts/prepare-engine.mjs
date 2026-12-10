import { prepareMacCore } from './prepare-engine-macos.mjs'
import { prepareWindowsCore } from './prepare-engine-windows.mjs'
import { prepareLinux } from './prepare-engine-linux.mjs'
import { downloadVerified } from './download-verified.mjs'
import { macArchitecture, verifyMacArchitecture } from './macos-architecture.mjs'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
function argument(name, fallback) {
  const at = process.argv.indexOf(name)
  return at < 0 ? fallback : process.argv[at + 1]
}
const platform = argument('--platform', process.platform)
const requestedArch = argument('--arch', process.arch)
const arch = platform === 'darwin' ? macArchitecture(requestedArch).arch : requestedArch
if (
  !(
    (platform === 'darwin' && ['arm64', 'x64'].includes(arch)) ||
    (platform === 'win32' && arch === 'x64') ||
    (platform === 'linux' && ['x64', 'arm64'].includes(arch))
  )
) {
  throw new Error('Supported engine targets: macOS arm64/x64, Windows x64, Ubuntu x64/arm64.')
}
const cache = resolve(argument('--cache', join(root, '.engine-cache')))
const destination = resolve(argument('--dest', join(root, 'src-tauri/resources')))
mkdirSync(cache, { recursive: true })
mkdirSync(destination, { recursive: true })
const version = '1.27.0'
const sourceRevision = '081f6478e654a112168879e67a41ce7d7e4ae3af'
const assets = {
  'darwin-arm64': {
    name: `deskflow-${version}-macos-arm64.dmg`,
    sha256: 'dd21e79e566314394214906d3338c505d337af536fc580c022ee3fadffad0c97',
  },
  'darwin-x64': {
    name: `deskflow-${version}-macos-x86_64.dmg`,
    sha256: '8aca3c77a1b16b9a3d6b8a380e5e38a0e6abf6d241bb32dcf3cf8b67abbff5d8',
  },
  win32: {
    name: `deskflow-${version}-win-x64-portable.zip`,
    sha256: '8d19004cc3625623489d96580c1b58fd13ee78185689907fd4478595f93fab9a',
  },
}
const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
function download(name, url, expected) {
  return downloadVerified({ cache, name, url, sha256: expected })
}
const source = download(
  `deskflow-${version}-source.tar.gz`,
  `https://codeload.github.com/deskflow/deskflow/tar.gz/${sourceRevision}`,
  'd2a7b6686deda74095f5a8fe88826d4cdd5554f5e0a5362eec3e654098aa4191',
)
if (platform === 'linux') {
  if (arch !== process.arch)
    throw new Error('Linux engine must be built on the target architecture')
  prepareLinux({ root, cache, destination, source, sourceRevision, version, digest, download })
  process.exit(0)
}
const asset = assets[platform === 'darwin' ? `darwin-${arch}` : platform]
const officialWinFallback = process.argv.includes('--official-win-fallback')
const archive =
  platform === 'darwin' || (platform === 'win32' && !officialWinFallback)
    ? null
    : download(
        asset.name,
        `https://github.com/deskflow/deskflow/releases/download/v${version}/${asset.name}`,
        asset.sha256,
      )
const staging = mkdtempSync(join(tmpdir(), 'ddc-engine-'))
const target = join(destination, 'deskflow')
try {
  mkdirSync(join(staging, 'content'))
  rmSync(target, { recursive: true, force: true })
  mkdirSync(target)
  let patched = null
  if (platform === 'darwin') {
    if (process.platform !== 'darwin')
      throw new Error('macOS engine preparation requires a macOS build host')
    patched = prepareMacCore({ root, cache, source, sourceRevision, target, arch })
    const nativeFiles = verifyMacArchitecture(join(target, 'Deskflow.app'), arch)
    console.log(`Verified ${nativeFiles} native engine files for macOS/${arch}`)
  } else if (!officialWinFallback) {
    if (process.platform !== 'win32')
      throw new Error(
        'Windows engine preparation requires a Windows build host (pass --official-win-fallback only for unpatched cross-packaging tests)',
      )
    patched = prepareWindowsCore({ root, cache, source, sourceRevision, target, arch })
  } else {
    if (process.platform === 'win32') {
      const script = join(staging, 'extract.ps1')
      writeFileSync(
        script,
        // Avoid loading a PowerShell 7 Archive module from Windows PowerShell
        // 5.1: its three-argument overload is absent from .NET Framework.
        'param([string]$Archive, [string]$Destination)\n$ErrorActionPreference="Stop"\nAdd-Type -AssemblyName System.IO.Compression.FileSystem\n[System.IO.Compression.ZipFile]::ExtractToDirectory($Archive, $Destination)\n',
      )
      execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-File',
          script,
          '-Archive',
          archive,
          '-Destination',
          join(staging, 'content'),
        ],
        { stdio: 'inherit', windowsHide: true },
      )
    } else execFileSync('unzip', ['-q', archive, '-d', join(staging, 'content')])
    cpSync(join(staging, 'content'), join(target, 'runtime'), { recursive: true })
  }
  function findBinary(directory, prefix = '') {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const relative = join(prefix, entry.name)
      if (
        entry.isFile() &&
        entry.name === (platform === 'darwin' ? 'deskflow-core' : 'deskflow-core.exe')
      )
        return relative.replaceAll('\\', '/')
      if (entry.isDirectory()) {
        const found = findBinary(join(directory, entry.name), relative)
        if (found) return found
      }
    }
  }
  const binary = findBinary(target)
  if (!binary) throw new Error('Official distribution contains no deskflow-core')
  const binarySha256 = digest(join(target, binary))
  const runtimeFolder = platform === 'darwin' ? 'Deskflow.app' : 'runtime'
  const runtimeArchive = join(target, 'runtime.tar.gz')
  // One archive preserves Qt framework symlinks through Tauri resource copying.
  execFileSync('tar', ['-czf', runtimeArchive, '-C', target, runtimeFolder], {
    // BSD tar otherwise writes AppleDouble ._* entries. Rust tar extracts
    // those as real files, invalidating the signed Qt framework resource seal.
    env: { ...process.env, COPYFILE_DISABLE: '1' },
  })
  const archiveSha256 = digest(runtimeArchive)
  rmSync(join(target, runtimeFolder), { recursive: true, force: true })
  mkdirSync(join(target, 'licenses'), { recursive: true })
  cpSync(source, join(target, `deskflow-${version}-source.tar.gz`))
  execFileSync('tar', ['-xzf', source, '-C', staging])
  const sourceDir = join(staging, `deskflow-${sourceRevision}`)
  cpSync(join(sourceDir, 'LICENSES'), join(target, 'licenses'), { recursive: true })
  cpSync(join(sourceDir, 'LICENSE'), join(target, 'licenses/DESKFLOW-LICENSE'))
  writeFileSync(
    join(target, 'manifest.json'),
    JSON.stringify(
      {
        version,
        platform,
        arch,
        binary,
        sha256: binarySha256,
        archiveSha256,
        sourceRevision,
        sourceSha256: digest(source),
        upstreamArchiveSha256: patched ? digest(source) : asset.sha256,
        ...(patched
          ? {
              patchSha256: patched.patchSha256,
              qtVersion: patched.qtVersion,
              ...(patched.opensslVersion ? { opensslVersion: patched.opensslVersion } : {}),
            }
          : {}),
      },
      null,
      2,
    ) + '\n',
  )
  mkdirSync(join(destination, 'native'), { recursive: true })
  if (platform === 'darwin') {
    const nativeBin = join(destination, 'native/bin')
    rmSync(nativeBin, { recursive: true, force: true })
    execFileSync(
      process.execPath,
      [join(root, 'scripts/build-native.mjs'), '--arch', arch, '--dest', nativeBin],
      {
        cwd: root,
        stdio: 'inherit',
      },
    )
  } else cpSync(join(root, 'native/windows/monitor.ps1'), join(destination, 'native/monitor.ps1'))
  cpSync(join(root, 'resources/vendor/m1ddc/LICENSE'), join(destination, 'native/M1DDC-LICENSE'))
  cpSync(join(root, 'resources/vendor/m1ddc'), join(destination, 'vendor/m1ddc'), {
    recursive: true,
  })
  cpSync(join(root, 'resources/vendor/intel-ddc'), join(destination, 'vendor/intel-ddc'), {
    recursive: true,
  })
  cpSync(join(root, 'resources/JS-NOTICES.txt'), join(destination, 'JS-NOTICES.txt'))
  cpSync(join(root, 'THIRD_PARTY_NOTICES.md'), join(destination, 'THIRD_PARTY_NOTICES.md'))
  cpSync(join(root, 'LICENSE'), join(destination, 'LICENSE'))
  console.log(`Prepared verified Deskflow ${version} for ${platform}/${arch}: ${target}`)
} finally {
  rmSync(staging, { recursive: true, force: true })
}
