// Build only the unprivileged provider core. The receiver/service keeps the
// official payload and its compile-time DLL/binary allowlist unchanged.
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { patchEngine } from './patch-engine.mjs'
import { downloadVerified } from './download-verified.mjs'

export function prepareWindowsProvider({ root, cache, source, sourceRevision, target, digest }) {
  if (process.platform !== 'win32')
    throw new Error('The patched Windows provider must be built on Windows with MSVC and Qt 6.8.3.')
  const recipe = [
    'scripts/patch-engine.mjs',
    'scripts/prepare-engine-windows.mjs',
    'resources/vendor/deskflow/primary-entry.h',
    'resources/vendor/deskflow/primary-route.h',
    'resources/vendor/deskflow/windows-motion.h',
  ]
  const patchSha256 = createHash('sha256')
    .update(Buffer.concat(recipe.map((name) => readFileSync(join(root, name)))))
    .digest('hex')
  const run = (tool, args, options = {}) => {
    console.log(`[Windows provider] ${tool} ${args.join(' ')}`)
    execFileSync(tool, args, { stdio: 'inherit', timeout: 20 * 60 * 1000, ...options })
  }
  const query = (key) =>
    execFileSync('qmake', ['-query', key], { encoding: 'utf8', timeout: 30_000 }).trim()
  if (query('QT_VERSION') !== '6.8.3') throw new Error('Pinned Windows provider requires Qt 6.8.3')
  const qt = query('QT_INSTALL_PREFIX')
  const vcpkg = process.env.VCPKG_INSTALLATION_ROOT || process.env.VCPKG_ROOT
  if (!vcpkg || !existsSync(join(vcpkg, 'scripts/buildsystems/vcpkg.cmake')))
    throw new Error('VCPKG_INSTALLATION_ROOT must point to the Windows vcpkg installation')
  // CMake generates the upstream manifest with its pinned vcpkg baseline;
  // x64-windows-static-md supplies static OpenSSL with the Qt/MSVC runtime.
  // CMake tracks changed sources and dependencies itself. Reuse an existing
  // build directory when only the packaging recipe changed, so an archive-tool
  // fix does not rebuild OpenSSL and every C++ translation unit.
  const buildName = `windows-provider-${patchSha256.slice(0, 16)}`
  const previousBuild = readdirSync(cache).find(
    (name) =>
      /^windows-provider-[0-9a-f]{16}$/.test(name) &&
      existsSync(join(cache, name, `deskflow-${sourceRevision}`)) &&
      existsSync(join(cache, name, 'build/CMakeCache.txt')),
  )
  const buildRoot = join(
    cache,
    existsSync(join(cache, buildName)) ? buildName : previousBuild || buildName,
  )
  mkdirSync(buildRoot, { recursive: true })
  const directory = join(buildRoot, `deskflow-${sourceRevision}`)
  rmSync(directory, { recursive: true, force: true })
  run('tar', ['-xzf', source, '-C', buildRoot])
  patchEngine(directory, root)
  const build = join(buildRoot, 'build')
  run('cmake', [
    '-S',
    directory,
    '-B',
    build,
    '-G',
    'Ninja',
    '-DCMAKE_BUILD_TYPE=Release',
    '-DCMAKE_CXX_FLAGS=/DNOMINMAX',
    '-DBUILD_TESTS=OFF',
    '-DBUILD_INSTALLER=OFF',
    '-DVCPKG_QT=OFF',
    '-DVCPKG_TARGET_TRIPLET=x64-windows-static-md',
    `-DCMAKE_TOOLCHAIN_FILE=${join(vcpkg, 'scripts/buildsystems/vcpkg.cmake')}`,
    `-DCMAKE_PREFIX_PATH=${qt}`,
  ])
  run('cmake', ['--build', build, '--target', 'deskflow-core', '--parallel', '4'])
  const provider = join(target, 'runtime/provider')
  mkdirSync(provider, { recursive: true })
  for (const file of readdirSync(join(build, 'bin'))) {
    if (file === 'deskflow-core.exe' || file.endsWith('.dll'))
      copyFileSync(join(build, 'bin', file), join(provider, file))
  }
  const binary = join(provider, 'deskflow-core.exe')
  run(join(qt, 'bin/windeployqt.exe'), [
    '--release',
    '--no-translations',
    '--compiler-runtime',
    binary,
  ])
  const version = execFileSync(binary, ['--version'], { encoding: 'utf8', timeout: 30_000 })
  if (!version.includes('1.27.0')) throw new Error(`Unexpected provider version: ${version}`)
  const patches = join(target, 'ddc-patches')
  mkdirSync(patches, { recursive: true })
  for (const file of recipe) copyFileSync(join(root, file), join(patches, file.split('/').pop()))
  copyFileSync(join(root, 'scripts/download-verified.mjs'), join(patches, 'download-verified.mjs'))
  const qtSource = downloadVerified({
    cache,
    name: 'qtbase-everywhere-src-6.8.3.tar.xz',
    url: 'https://download.qt.io/archive/qt/6.8/6.8.3/submodules/qtbase-everywhere-src-6.8.3.tar.xz',
    sha256: '56001b905601bb9023d399f3ba780d7fa940f3e4861e496a7c490331f49e0b80',
  })
  copyFileSync(qtSource, join(target, 'qtbase-everywhere-src-6.8.3.tar.xz'))
  // The Windows system tar can hang while reading this XZ archive. Python's
  // standard-library reader is also available with the Qt build environment.
  run(
    'python',
    [
      '-c',
      'import sys, tarfile\n' +
        "prefix = 'qtbase-everywhere-src-6.8.3/LICENSES'\n" +
        "with tarfile.open(sys.argv[1], 'r:xz') as archive:\n" +
        '    members = [m for m in archive if m.name == prefix or m.name.startswith(prefix + "/")]\n' +
        '    if not members: raise RuntimeError("Qt licenses missing from source archive")\n' +
        '    archive.extractall(sys.argv[2], members=members, filter="data")\n',
      qtSource,
      buildRoot,
    ],
    { timeout: 120_000 },
  )
  cpSync(
    join(buildRoot, 'qtbase-everywhere-src-6.8.3/LICENSES'),
    join(target, 'licenses/provider-qt'),
    { recursive: true },
  )
  // Include the exact vcpkg manifest/port recipe and downloaded OpenSSL source.
  cpSync(join(directory, 'vcpkg.json'), join(patches, 'vcpkg.json'))
  // vcpkg's binary cache can supply the library without retaining its download.
  // Fetch the exact source independently, verified against the pinned port.
  const status = readFileSync(join(build, 'vcpkg_installed/vcpkg/status'), 'utf8')
  const opensslPackage = status
    .split(/\r?\n\r?\n/)
    .find((entry) => /^Package: openssl\r?$/m.test(entry))
  if (!opensslPackage || !/^Version: 3\.4\.1\r?$/m.test(opensslPackage))
    throw new Error('Update the pinned OpenSSL source for the installed vcpkg version')
  const opensslSource = downloadVerified({
    cache,
    name: 'openssl-openssl-3.4.1.tar.gz',
    url: 'https://codeload.github.com/openssl/openssl/tar.gz/refs/tags/openssl-3.4.1',
    sha256: 'd4b22527a645acf76b53e44487a8db687c6eed621d7246891d025e38ba8c9651',
  })
  copyFileSync(opensslSource, join(target, 'openssl-openssl-3.4.1.tar.gz'))
  const installed = join(build, 'vcpkg_installed/x64-windows-static-md/share/openssl')
  if (existsSync(installed))
    cpSync(installed, join(target, 'licenses/provider-openssl'), { recursive: true })
  console.log('[Windows provider] Binary, DLLs, sources and licenses prepared')
  return {
    providerBinary: 'runtime/provider/deskflow-core.exe',
    providerSha256: digest(binary),
    pointerRouting: 1,
    patchSha256,
    providerQtVersion: '6.8.3',
    providerRecipe: recipe.map((name) => [name, digest(resolve(root, name))]),
  }
}
