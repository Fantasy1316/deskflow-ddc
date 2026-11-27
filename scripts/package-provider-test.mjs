import { cpSync, readFileSync, mkdirSync, writeFileSync, readdirSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const context=JSON.parse(readFileSync('TEST_BUILD_CONTEXT.json'))
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const out='test-packages';mkdirSync(out,{recursive:true})
const name=`Deskflow-DDC-${context.version}-provider-test-windows-x64-portable`
const stage=join('src-tauri/target',name);mkdirSync(stage,{recursive:true})
copyFileSync('src-tauri/target/release/deskflow-ddc.exe',join(stage,'Deskflow DDC Test.exe'))
cpSync('src-tauri/resources',join(stage,'resources'),{recursive:true})
const registry=join(process.env.CARGO_HOME || join(process.env.USERPROFILE,'.cargo'),'registry/src')
let loader
for(const folder of readdirSync(registry)){
 const p=join(registry,folder,'webview2-com-sys-0.39.1/x64/WebView2Loader.dll')
 try {readFileSync(p);loader=p;break}catch{}
}
if(!loader)throw new Error('WebView2Loader.dll not found')
copyFileSync(loader,join(stage,'WebView2Loader.dll'))
for(const [name,expected] of Object.entries(JSON.parse(readFileSync('resources/windows-app-hashes.json'))))if(hash(join(stage,name))!==expected)throw new Error(`Bad loader hash: ${name}`)
const m=JSON.parse(readFileSync(join(stage,'resources/deskflow/manifest.json')))
if(m.pointerRouting!==1 || !m.providerBinary || !m.providerRecipe)throw new Error('Patched Windows provider missing')
if(hash(join(stage,'resources/deskflow/runtime.tar.gz'))!==m.archiveSha256)throw new Error('Runtime archive digest mismatch')
for(const [file,digest] of m.providerRecipe)if(hash(file)!==digest)throw new Error(`Recipe mismatch: ${file}`)
writeFileSync(join(stage,'BUILD_INFO.json'),JSON.stringify({...context,ciCommit:process.env.GITHUB_SHA,ciRun:process.env.GITHUB_RUN_ID,engine:m},null,2)+'\n')
writeFileSync(join(stage,'使用说明.txt'),'Deskflow DDC 0.3.3 测试版：包含重新编译的 Windows 主控引擎及光标诊断日志。\n两端停止共享并退出旧版后使用本测试包；沿用原配置和配对。\n完整解压后运行 Deskflow DDC Test.exe，保留 resources 和 WebView2Loader.dll。\n如使用锁屏控制，请停止共享后更新服务再开始共享。\n重点测试 Windows 左侧屏幕缓慢跨到右侧 Mac，以及快速、斜向、连续往返和不同分辨率/缩放。\n复现后立即导出两端诊断日志并记下时间。\n')
const archive=join(out,name+'.zip')
execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`Compress-Archive -LiteralPath '${stage.replaceAll("'","''")}' -DestinationPath '${archive.replaceAll("'","''")}' -CompressionLevel Optimal`],{stdio:'inherit'})
for(const file of readdirSync('src-tauri/target/release/bundle/nsis'))if(file.endsWith('.exe'))copyFileSync(join('src-tauri/target/release/bundle/nsis',file),join(out,`Deskflow-DDC-${context.version}-provider-test-windows-x64-setup.exe`))
const result={...context,ciCommit:process.env.GITHUB_SHA,ciRun:process.env.GITHUB_RUN_ID,engine:m,appSha256:hash(join(stage,'Deskflow DDC Test.exe')),archives:Object.fromEntries(readdirSync(out).filter(n=>n.endsWith('.zip')||n.endsWith('.exe')).map(n=>[n,{sha256:hash(join(out,n))}]))}
writeFileSync(join(out,'windows-build-manifest.json'),JSON.stringify(result,null,2)+'\n')
writeFileSync(join(out,'SHA256SUMS'),Object.entries(result.archives).map(([n,m])=>`${m.sha256}  ${n}\n`).join(''))
console.log(JSON.stringify(result,null,2))
