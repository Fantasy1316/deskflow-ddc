import { execFileSync } from 'node:child_process'
import {
  cpSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { patchEngine } from './patch-engine.mjs'
import { downloadVerified } from './download-verified.mjs'

function findOpenSslRoot() {
  const candidates = [
    process.env.OPENSSL_ROOT_DIR,
    'C:\\Program Files\\OpenSSL',
    'C:\\Program Files\\OpenSSL-Win64',
    process.env.VCPKG_INSTALLED_DIR && join(process.env.VCPKG_INSTALLED_DIR, 'x64-windows-release'),
    process.env.VCPKG_INSTALLED_DIR && join(process.env.VCPKG_INSTALLED_DIR, 'x64-windows'),
    process.env.VCPKG_ROOT && join(process.env.VCPKG_ROOT, 'installed', 'x64-windows-release'),
    process.env.VCPKG_ROOT && join(process.env.VCPKG_ROOT, 'installed', 'x64-windows'),
  ].filter(Boolean)
  for (const dir of candidates) {
    if (existsSync(join(dir, 'include', 'openssl', 'ssl.h'))) return dir
  }
  return null
}

function copyMatchingDlls(sourceDir, destDir, pattern) {
  if (!sourceDir || !existsSync(sourceDir)) return 0
  let count = 0
  for (const entry of readdirSync(sourceDir, { withFileTypes: true })) {
    if (entry.isFile() && pattern.test(entry.name)) {
      copyFileSync(join(sourceDir, entry.name), join(destDir, entry.name))
      count += 1
    }
  }
  return count
}

function copyVcRuntimeDlls(destDir) {
  const names = [
    'vcruntime140.dll',
    'vcruntime140_1.dll',
    'msvcp140.dll',
    'msvcp140_1.dll',
    'msvcp140_2.dll',
    'msvcp140_atomic_wait.dll',
    'msvcp140_codecvt_ids.dll',
    'concrt140.dll',
  ]
  const searchDirs = []
  if (process.env.VCToolsRedistDir) {
    const x64Dir = join(process.env.VCToolsRedistDir, 'x64')
    if (existsSync(x64Dir)) {
      for (const entry of readdirSync(x64Dir, { withFileTypes: true })) {
        if (entry.isDirectory() && /^Microsoft\.VC\d+\.CRT$/i.test(entry.name)) {
          searchDirs.push(join(x64Dir, entry.name))
        }
      }
    }
  }
  const systemRoot = process.env.SystemRoot || 'C:\\Windows'
  searchDirs.push(join(systemRoot, 'System32'))
  const missing = []
  for (const name of names) {
    const source = searchDirs.map((dir) => join(dir, name)).find(existsSync)
    if (source) copyFileSync(source, join(destDir, name))
    else missing.push(name)
  }
  if (missing.length > 0) {
    throw new Error(`Missing MSVC runtime DLLs (${missing.join(', ')}) in ${searchDirs.join('; ')}`)
  }
}

function collectRuntimeHashes(rootDir, prefix = '', out = {}) {
  for (const entry of readdirSync(rootDir, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    const fullPath = join(rootDir, entry.name)
    if (entry.isDirectory()) {
      collectRuntimeHashes(fullPath, relative, out)
    } else if (entry.isFile()) {
      out[relative] = createHash('sha256').update(readFileSync(fullPath)).digest('hex')
    }
  }
  return out
}

function writeWindowsEngineHashes(root, runtimeDir) {
  const unsorted = collectRuntimeHashes(runtimeDir)
  const sorted = Object.fromEntries(
    Object.entries(unsorted).sort(([a], [b]) => a.localeCompare(b)),
  )
  writeFileSync(
    join(root, 'resources/windows-engine-hashes.json'),
    JSON.stringify(sorted, null, 2) + '\n',
  )
}

function collectBinaries(rootDir, out = []) {
  for (const entry of readdirSync(rootDir, { withFileTypes: true })) {
    const fullPath = join(rootDir, entry.name)
    if (entry.isDirectory()) collectBinaries(fullPath, out)
    else if (entry.isFile() && /\.(exe|dll)$/i.test(entry.name)) out.push(fullPath)
  }
  return out
}

function verifyWindowsRuntimeDependencies(runtimeDir) {
  const systemRoot = process.env.SystemRoot || 'C:\\Windows'
  const system32 = join(systemRoot, 'System32')
  const binaries = collectBinaries(runtimeDir)
  const stagedDlls = new Set(
    binaries
      .filter((file) => file.toLowerCase().endsWith('.dll'))
      .map((file) => file.split(/[\\/]/).pop().toLowerCase()),
  )
  const mustBeBundled = /^(vcruntime|msvcp|concrt|vcomp|qt6|libssl|libcrypto|icu|pcre2|zlib|zstd|brotli)/i
  const unresolved = []
  for (const binary of binaries) {
    const output = execFileSync('dumpbin', ['/nologo', '/dependents', binary], {
      encoding: 'utf8',
    })
    for (const line of output.split(/\r?\n/)) {
      const match = line.match(/^\s+([A-Za-z0-9._-]+\.dll)\s*$/)
      if (!match) continue
      const dll = match[1].toLowerCase()
      if (stagedDlls.has(dll)) continue
      if (mustBeBundled.test(dll)) {
        unresolved.push(`${binary.split(/[\\/]/).pop()} -> ${dll} (must be bundled in runtime)`)
        continue
      }
      if (dll.startsWith('api-ms-win-') || dll.startsWith('ext-ms-')) continue
      if (!existsSync(join(system32, dll))) {
        unresolved.push(`${binary.split(/[\\/]/).pop()} -> ${dll} (missing from runtime & System32)`)
      }
    }
  }
  if (unresolved.length > 0) {
    throw new Error(`Unresolved Windows runtime DLL dependencies:\n${unresolved.join('\n')}`)
  }
}

export function prepareWindowsCore({ root, cache, source, sourceRevision, target, arch }) {
  const files = [
    'scripts/patch-engine.mjs',
    'scripts/prepare-engine-windows.mjs',
    'resources/vendor/deskflow/primary-entry.h',
    'resources/vendor/deskflow/primary-route.h',
    'resources/vendor/deskflow/receiver-route.h',
  ]
  const patchSha256 = createHash('sha256')
    .update(Buffer.concat(files.map((name) => readFileSync(join(root, name)))))
    .digest('hex')
  const buildRoot = join(cache, `win-core-${arch}-${patchSha256.slice(0, 16)}`)
  mkdirSync(buildRoot, { recursive: true })
  const run = (tool, args, options = {}) =>
    execFileSync(tool, args, { stdio: 'inherit', ...options })
  const download = (name, url, sha256) => downloadVerified({ cache, name, url, sha256 })

  const qtVersion = execFileSync('qmake', ['-query', 'QT_VERSION'], { encoding: 'utf8' }).trim()
  if (qtVersion !== '6.8.3')
    throw new Error(`Pinned Windows core requires Qt 6.8.3, found ${qtVersion}`)
  const qtPrefix = execFileSync('qmake', ['-query', 'QT_INSTALL_PREFIX'], {
    encoding: 'utf8',
  }).trim()
  const qtBins = execFileSync('qmake', ['-query', 'QT_INSTALL_BINS'], {
    encoding: 'utf8',
  }).trim()

  const directory = join(buildRoot, `deskflow-${sourceRevision}`)
  rmSync(directory, { recursive: true, force: true })
  run('tar', ['-xzf', source, '-C', buildRoot])
  patchEngine(directory, root)

  const build = join(buildRoot, 'build')
  const opensslRoot = findOpenSslRoot()
  const cmakeArgs = [
    '-S',
    directory,
    '-B',
    build,
    '-G',
    'Ninja',
    '-DCMAKE_BUILD_TYPE=Release',
    '-DBUILD_TESTS=OFF',
    '-DBUILD_INSTALLER=OFF',
    `-DCMAKE_PREFIX_PATH=${qtPrefix}`,
  ]
  if (opensslRoot) cmakeArgs.push(`-DOPENSSL_ROOT_DIR=${opensslRoot}`)
  run('cmake', cmakeArgs)
  run('cmake', ['--build', build, '--target', 'deskflow-core', '--parallel', '4'])

  const builtBinary = [
    join(build, 'bin', 'deskflow-core.exe'),
    join(build, 'bin', 'Release', 'deskflow-core.exe'),
  ].find(existsSync)
  if (!builtBinary) throw new Error('Patched Windows build did not produce deskflow-core.exe')

  const runtime = join(target, 'runtime')
  rmSync(runtime, { recursive: true, force: true })
  mkdirSync(runtime, { recursive: true })
  const stagedBinary = join(runtime, 'deskflow-core.exe')
  copyFileSync(builtBinary, stagedBinary)

  run(join(qtBins, 'windeployqt.exe'), [
    '--release',
    '--no-translations',
    '--no-opengl-sw',
    '--no-system-d3d-compiler',
    '--no-compiler-runtime',
    stagedBinary,
  ])

  let sslCopied = 0
  if (opensslRoot) {
    sslCopied += copyMatchingDlls(join(opensslRoot, 'bin'), runtime, /^lib(ssl|crypto)-3.*\.dll$/i)
  }
  if (sslCopied === 0) {
    sslCopied += copyMatchingDlls(join(build, 'bin'), runtime, /^lib(ssl|crypto)-3.*\.dll$/i)
  }
  if (sslCopied < 2) {
    throw new Error(
      `Expected OpenSSL 3 runtime DLLs (libssl/libcrypto) in ${opensslRoot || build}, copied ${sslCopied}`,
    )
  }
  copyVcRuntimeDlls(runtime)

  // Verify every non-OS DLL (including all MSVC CRT, Qt 6, and OpenSSL 3 DLLs)
  // is staged inside runtime/ rather than accidentally satisfied by CI System32.
  verifyWindowsRuntimeDependencies(runtime)

  // Deskflow on Windows only resolves tls/ relative to --settings when
  // <exeDir>/settings/Deskflow.conf exists (portable mode); otherwise it falls
  // back to C:\ProgramData\Deskflow\tls and rejects every peer fingerprint.
  mkdirSync(join(runtime, 'settings'), { recursive: true })
  writeFileSync(join(runtime, 'settings', 'Deskflow.conf'), '')

  const systemRoot = process.env.SystemRoot || 'C:\\Windows'
  const versionOutput = execFileSync(stagedBinary, ['--version'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${runtime};${join(systemRoot, 'System32')}`,
      QT_PLUGIN_PATH: '',
    },
  })
  if (!versionOutput.includes('1.27.0')) throw new Error(`Unexpected core: ${versionOutput}`)

  // Pin every staged runtime file so the elevated Windows service installer
  // verifies and copies the exact patched Qt 6.8.3 / OpenSSL 3 runtime.
  writeWindowsEngineHashes(root, runtime)

  mkdirSync(join(target, 'ddc-patches'), { recursive: true })
  for (const file of files)
    copyFileSync(join(root, file), join(target, 'ddc-patches', file.split('/').pop()))
  for (const name of ['download-verified.mjs'])
    copyFileSync(join(root, 'scripts', name), join(target, 'ddc-patches', name))
  const qtSource = download(
    'qtbase-everywhere-src-6.8.3.tar.xz',
    'https://download.qt.io/archive/qt/6.8/6.8.3/submodules/qtbase-everywhere-src-6.8.3.tar.xz',
    '56001b905601bb9023d399f3ba780d7fa940f3e4861e496a7c490331f49e0b80',
  )
  run('tar', ['-xJf', qtSource, '-C', buildRoot, 'qtbase-everywhere-src-6.8.3/LICENSES'])
  cpSync(join(buildRoot, 'qtbase-everywhere-src-6.8.3/LICENSES'), join(target, 'licenses/qtbase'), {
    recursive: true,
  })
  writeFileSync(
    join(target, 'ddc-patches/README.txt'),
    'Modified Deskflow core: Windows post-leave phantom warp delta suppression, unchanged-option reload suppression, transport diagnostics.\n' +
      'Build recipe and all changed headers/scripts are included here. License texts are in ../licenses/.\n' +
      'Corresponding upstream source archives (verified by SHA-256):\n' +
      `- Deskflow 1.27.0 (${sourceRevision}): https://codeload.github.com/deskflow/deskflow/tar.gz/${sourceRevision} (sha256: d2a7b6686deda74095f5a8fe88826d4cdd5554f5e0a5362eec3e654098aa4191)\n` +
      '- Qt 6.8.3 qtbase: https://download.qt.io/archive/qt/6.8/6.8.3/submodules/qtbase-everywhere-src-6.8.3.tar.xz (sha256: 56001b905601bb9023d399f3ba780d7fa940f3e4861e496a7c490331f49e0b80)\n' +
      'Reproduce from the project source on Windows with MSVC, CMake, Ninja, OpenSSL 3, Qt 6.8.3 and pnpm prepare:engine.\n' +
      'Qt is dynamically linked; its libraries may be replaced in the private engine cache.\n',
  )
  return {
    patchSha256,
    sourceDirectory: directory,
    qtVersion,
  }
}
