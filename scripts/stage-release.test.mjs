import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { extractChangelogSection, stageRelease } from './stage-release.mjs'

test('extractChangelogSection extracts matching release section only', () => {
  const md = `# 更新记录\n\n## 0.6.0\n\n- Feature A\n- Feature B\n\n## 0.5.1\n\n- Old fix\n`
  assert.equal(extractChangelogSection(md, '0.6.0'), '- Feature A\n- Feature B')
  assert.equal(extractChangelogSection(md, '0.5.1'), '- Old fix')
  assert.equal(extractChangelogSection(md, '0.9.9'), '')
})

test('stageRelease normalizes filenames, generates aligned latest.json and SHA256SUMS', () => {
  const root = mkdtempSync(join(tmpdir(), 'deskflow-stage-release-'))
  try {
    const artifacts = join(root, 'artifacts')
    const out = join(root, 'publish')
    const notesOut = join(root, 'notes.md')
    const changelog = join(root, 'CHANGELOG.md')
    writeFileSync(changelog, '# 更新记录\n\n## 0.6.0\n\n- Edge drop\n', 'utf8')

    mkdirSync(join(artifacts, 'deskflow-ddc-macos-arm64'), { recursive: true })
    mkdirSync(join(artifacts, 'deskflow-ddc-macos-x86_64'), { recursive: true })
    mkdirSync(join(artifacts, 'deskflow-ddc-windows-x64/nsis'), { recursive: true })
    mkdirSync(join(artifacts, 'deskflow-ddc-ubuntu-x64'), { recursive: true })
    mkdirSync(join(artifacts, 'deskflow-ddc-ubuntu-arm64'), { recursive: true })

    writeFileSync(join(artifacts, 'deskflow-ddc-macos-arm64/Deskflow-DDC-macos-arm64.zip'), 'arm-zip')
    writeFileSync(
      join(artifacts, 'deskflow-ddc-macos-arm64/Deskflow-DDC-macos-arm64.app.tar.gz'),
      'arm-tar',
    )
    writeFileSync(
      join(artifacts, 'deskflow-ddc-macos-arm64/Deskflow-DDC-macos-arm64.app.tar.gz.sig'),
      'SIG_ARM',
    )
    writeFileSync(join(artifacts, 'deskflow-ddc-macos-x86_64/Deskflow-DDC-macos-x86_64.zip'), 'x64-zip')
    writeFileSync(
      join(artifacts, 'deskflow-ddc-macos-x86_64/Deskflow-DDC-macos-x86_64.app.tar.gz'),
      'x64-tar',
    )
    writeFileSync(
      join(artifacts, 'deskflow-ddc-macos-x86_64/Deskflow-DDC-macos-x86_64.app.tar.gz.sig'),
      'SIG_X64',
    )
    writeFileSync(
      join(artifacts, 'deskflow-ddc-windows-x64/nsis/Deskflow DDC_0.6.0_x64-setup.exe'),
      'win-exe',
    )
    writeFileSync(
      join(artifacts, 'deskflow-ddc-windows-x64/nsis/Deskflow DDC_0.6.0_x64-setup.exe.sig'),
      'SIG_WIN',
    )
    writeFileSync(join(artifacts, 'deskflow-ddc-ubuntu-x64/Deskflow DDC_0.6.0_amd64.deb'), 'deb-x64')
    writeFileSync(join(artifacts, 'deskflow-ddc-ubuntu-arm64/Deskflow DDC_0.6.0_arm64.deb'), 'deb-arm64')

    const staged = stageRelease({
      artifactsDir: artifacts,
      outDir: out,
      version: '0.6.0',
      changelogPath: changelog,
      notesOut,
    })

    assert.equal(staged.length, 12)
    assert.ok(staged.includes('Deskflow-DDC-0.6.0-windows-x64-setup.exe'))
    assert.ok(staged.includes('Deskflow-DDC-0.6.0-ubuntu24.04-x64-beta.deb'))
    assert.ok(staged.includes('latest.json'))
    assert.ok(staged.includes('SHA256SUMS'))

    const manifest = JSON.parse(readFileSync(join(out, 'latest.json'), 'utf8'))
    assert.equal(manifest.version, '0.6.0')
    assert.equal(
      manifest.platforms['windows-x86_64'].url,
      'https://github.com/Fantasy1316/deskflow-ddc/releases/download/v0.6.0/Deskflow-DDC-0.6.0-windows-x64-setup.exe',
    )
    assert.equal(manifest.platforms['darwin-aarch64'].signature, 'SIG_ARM')
    assert.equal(readFileSync(notesOut, 'utf8').trim(), '- Edge drop')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
