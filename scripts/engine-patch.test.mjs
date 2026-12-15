import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync, spawnSync } from 'node:child_process'
import { patchEngine } from './patch-engine.mjs'

const hasQmake = spawnSync('qmake', ['-v'], { stdio: 'ignore' }).status === 0

// Test the actual patched sendOptions body against a small native fixture;
// no network, display, physical input or installed application is used.
function patchedFixture(run) {
  const root = resolve(import.meta.dirname, '..')
  const dir = mkdtempSync(join(tmpdir(), 'ddc-core-test-'))
  try {
    const bundled = join(root, 'src-tauri/resources/deskflow/deskflow-1.27.0-source.tar.gz')
    const archive = existsSync(bundled)
      ? bundled
      : join(root, '.engine-cache/deskflow-1.27.0-source.tar.gz')
    execFileSync('tar', ['-xzf', process.env.DESKFLOW_DDC_SOURCE_ARCHIVE || archive, '-C', dir])
    const source = join(dir, 'deskflow-081f6478e654a112168879e67a41ce7d7e4ae3af')
    patchEngine(source, root)
    run({ root, dir, source })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function cppMethod(text, signature) {
  const start = text.indexOf(signature)
  assert.ok(start >= 0, `Missing method: ${signature}`)
  const opening = text.indexOf('{', start)
  let depth = 1
  for (let at = opening + 1; at < text.length; ++at) {
    if (text[at] === '{') ++depth
    if (text[at] === '}' && --depth === 0) return text.slice(start, at + 1)
  }
  throw new Error(`Unterminated method: ${signature}`)
}

test('layout reloads preserve option timers; changed options and new clients still receive them', () => {
  patchedFixture(({ root, dir, source }) => {
    const server = readFileSync(join(source, 'src/lib/server/Server.cpp'), 'utf8')
    const body = server.slice(
      server.indexOf('void Server::sendOptions('),
      server.indexOf('void Server::processOptions()'),
    )
    const harness = `
#include <cassert>
#include <cstdint>
#include <map>
#include <string>
#include <vector>
using OptionsList = std::vector<uint32_t>;
struct Config { using ScreenOptions = std::map<uint32_t, uint32_t>;
  ScreenOptions local, global;
  const ScreenOptions *getOptions(const std::string &name) const { return name.empty() ? &global : &local; }
};
struct BaseClientProxy { int resets=0, sets=0; OptionsList received;
  void resetOptions() { ++resets; }
  void setOptions(const OptionsList &v) { ++sets; received=v; }
};
struct Server { Config *m_config; mutable std::map<BaseClientProxy *, OptionsList> m_ddcSentOptions;
  std::string getName(BaseClientProxy *) const { return "peer"; }
  void sendOptions(BaseClientProxy *) const;
};
${body}
int main() {
  Config config; config.local[1]=10; config.global[2]=3000;
  Server server{&config,{}}; BaseClientProxy first, second;
  server.sendOptions(&first);
  for (int i=0; i<10000; ++i) server.sendOptions(&first);
  assert(first.resets==1 && first.sets==1);
  config.global[2]=4000; server.sendOptions(&first);
  assert(first.resets==2 && first.sets==2 && first.received.back()==4000);
  config.local.clear(); config.global.clear(); server.sendOptions(&first);
  assert(first.resets==3 && first.received.empty());
  server.sendOptions(&second); assert(second.resets==1);
  server.m_ddcSentOptions.erase(&first); server.sendOptions(&first);
  assert(first.resets==4); // reconnect even if the allocator reuses a pointer
}
`
    writeFileSync(join(dir, 'options.cpp'), harness)
    execFileSync('clang++', [
      '-std=c++20',
      '-Wall',
      '-Wextra',
      '-Werror',
      join(dir, 'options.cpp'),
      '-o',
      join(dir, 'options'),
    ])
    execFileSync(join(dir, 'options'))
    assert.match(server, /m_ddcSentOptions\.erase\(client\);\s+m_clients\.erase/)
    const mac = readFileSync(join(source, 'src/lib/platform/OSXComputer.mm'), 'utf8')
    for (const method of ['enter', 'leave']) {
      const body = mac.slice(mac.indexOf(`void OSXComputer::${method}()`))
      assert.match(body, /if \(m_isPrimary && m_eventTapRunLoop/)
    }
    const disable = mac.slice(
      mac.indexOf('void OSXComputer::disable()'),
      mac.indexOf('void OSXComputer::enter()'),
    )
    assert.ok(disable.indexOf('m_eventTapThread.join()') < disable.indexOf('showCursor()'))
    assert.throws(() => patchEngine(source, root), /patch context changed/)
  })
})

test('receiver geometry stays consistent across entry, movement, route changes and stale packets', () => {
  patchedFixture(({ dir, source }) => {
    const mac = readFileSync(join(source, 'src/lib/platform/OSXComputer.mm'), 'utf8')
    const shape =
      cppMethod(mac, 'void OSXComputer::getShape(') +
      cppMethod(mac, 'void OSXComputer::refreshDdcReceiverShape(')
    const cursor = cppMethod(mac, 'void OSXComputer::getCursorPos(')
    const move = cppMethod(mac, 'void OSXComputer::fakeMouseMove(')
    const harness = `
#include <algorithm>
#include <array>
#include <cassert>
#include <cstdint>
#define LOG_INFO(...) ((void)0)
struct CGPoint { double x, y; };
using CGEventRef = void *;
static CGPoint actual{3271,660};
CGEventRef CGEventCreate(void *) { return nullptr; }
CGPoint CGEventGetLocation(CGEventRef) { return actual; }
void CFRelease(CGEventRef) {}
enum class EventTypes { ComputerShapeChanged };
static std::array<int32_t,4> route{0,0,1352,878};
std::array<int32_t,4> ddcReceiverShape(int,int,int,int) { return route; }
struct OSXComputer {
 bool m_isPrimary=false, m_isOnComputer=true;
 mutable bool m_cursorPosValid=false;
 int m_x=0,m_y=0,m_w=3272,m_h=1160,notices=0;
 mutable int m_xCursor=0,m_yCursor=0;
 std::array<int32_t,4> m_ddcReceiverShape{};
 void getShape(int32_t&,int32_t&,int32_t&,int32_t&) const;
 void refreshDdcReceiverShape(bool);
 void getCursorPos(int32_t&,int32_t&) const;
 void fakeMouseMove(int32_t,int32_t);
 void postMouseEvent(CGPoint &p) { actual=p; }
 void sendEvent(EventTypes) { ++notices; }
};
${shape}
${cursor}
${move}
int main() {
 OSXComputer receiver; receiver.refreshDdcReceiverShape(false);
 int x,y,w,h; receiver.getShape(x,y,w,h);
 assert(x==0 && y==0 && w==1352 && h==878);
 // Provider maps into the advertised shape, then continues in that space.
 receiver.fakeMouseMove(x+w-1,660); assert(actual.x==1351);
 for (int i=1;i<300;++i) { receiver.fakeMouseMove(x+w-1-i,660); assert(actual.x==1351-i); }
 receiver.fakeMouseMove(3271,1100); assert(actual.x==1351 && actual.y==877);
 // Switching the shared picture back expands the same native protocol shape.
 route={0,0,3272,1160}; receiver.refreshDdcReceiverShape(true);
 receiver.getShape(x,y,w,h); assert(w==3272 && receiver.notices==1);
 receiver.fakeMouseMove(3000,800); assert(actual.x==3000);
 // Restricting a live stream clamps old packets while info/ACK is in flight.
 route={-1352,-100,1352,878}; receiver.refreshDdcReceiverShape(true);
 assert(actual.x==-1 && receiver.notices==2);
 receiver.fakeMouseMove(3271,1100); assert(actual.x==-1 && actual.y==777);
 receiver.refreshDdcReceiverShape(true); assert(receiver.notices==2);
 // Provider geometry and ordinary physical cursor behavior remain unchanged.
 OSXComputer primary; primary.m_isPrimary=true;
 primary.refreshDdcReceiverShape(true); primary.getShape(x,y,w,h);
 assert(w==3272 && primary.notices==0);
}
`
    writeFileSync(join(dir, 'receiver.cpp'), harness)
    execFileSync('clang++', [
      '-std=c++20',
      '-Wall',
      '-Wextra',
      '-Werror',
      join(dir, 'receiver.cpp'),
      '-o',
      join(dir, 'receiver'),
    ])
    execFileSync(join(dir, 'receiver'))
  })
})

test('local hardware restores the receiver cursor without letting injected moves reveal it', () => {
  patchedFixture(({ dir, source }) => {
    const mac = readFileSync(join(source, 'src/lib/platform/OSXComputer.mm'), 'utf8')
    const callback = cppMethod(mac, 'CGEventRef\nOSXComputer::handleCGInputEventSecondary(')
    const show = cppMethod(mac, 'void OSXComputer::showCursor()')
    const hide = cppMethod(mac, 'void OSXComputer::hideCursor()')
    const harness = `
#include <cassert>
#include <cstdint>
#include <mutex>
#define LOG_DEBUG(...) ((void)0)
#define LOG_ERR(...) ((void)0)
#define LOG_INFO(...) ((void)0)
using CGEventType=int; using CGEventRef=int64_t*; using CGEventTapProxy=void*;
using CFStringRef=void*; using CGError=int;
enum { kCGEventMouseMoved=1,kCGEventLeftMouseDragged=2,kCGEventRightMouseDragged=3,
 kCGEventOtherMouseDragged=4,kCGEventLeftMouseDown=5,kCGEventRightMouseDown=6,
 kCGEventOtherMouseDown=7,kCGEventScrollWheel=8,kCGEventTapDisabledByTimeout=9,
 kCGEventSourceUnixProcessID=10,kCFStringEncodingMacRoman=0,kCGErrorSuccess=0 };
void *kCFBooleanTrue=nullptr;
CFStringRef CFStringCreateWithCString(void*,const char*,int){return nullptr;}
int _CGSDefaultConnection(){return 0;}
void CGSSetConnectionProperty(int,int,CFStringRef,void*){}
void CFRelease(CFStringRef){}
int shown=0,hidden=0;
CGError CGDisplayShowCursor(int){++shown;return 0;}
CGError CGDisplayHideCursor(int){++hidden;return 0;}
void CGAssociateMouseAndMouseCursorPosition(bool){}
void CGEventTapEnable(void*,bool){}
int64_t CGEventGetIntegerValueField(CGEventRef e,int){return *e;}
struct OSXComputer {
 bool m_isPrimary=false,m_cursorHidden=false; int m_displayID=1; void *m_eventTapPort=nullptr;
 std::mutex m_ddcCursorMutex;
 void showCursor(); void hideCursor(); void logCursorVisibility(){}
 static CGEventRef handleCGInputEventSecondary(CGEventTapProxy,CGEventType,CGEventRef,void*);
};
${show}
${hide}
${callback}
int main() {
 OSXComputer receiver; int64_t hardware=0,engine=456,helper=789;
 receiver.hideCursor(); receiver.hideCursor(); assert(hidden==1);
 receiver.handleCGInputEventSecondary(nullptr,kCGEventMouseMoved,&engine,&receiver);
 receiver.handleCGInputEventSecondary(nullptr,kCGEventMouseMoved,&helper,&receiver);
 assert(shown==0 && receiver.m_cursorHidden);
 receiver.handleCGInputEventSecondary(nullptr,kCGEventMouseMoved,&hardware,&receiver);
 assert(shown==1 && !receiver.m_cursorHidden);
 for(int i=0;i<10000;++i) receiver.handleCGInputEventSecondary(nullptr,kCGEventMouseMoved,&hardware,&receiver);
 assert(shown==1);
 receiver.hideCursor(); assert(hidden==2);
 receiver.handleCGInputEventSecondary(nullptr,kCGEventLeftMouseDown,&hardware,&receiver);
 assert(shown==2);
 receiver.hideCursor(); receiver.showCursor(); receiver.showCursor();
 assert(hidden==3 && shown==3); // remote enter / local recovery / shutdown stay balanced
}
`
    writeFileSync(join(dir, 'cursor.cpp'), harness)
    execFileSync('clang++', [
      '-std=c++20',
      '-Wall',
      '-Wextra',
      '-Werror',
      join(dir, 'cursor.cpp'),
      '-o',
      join(dir, 'cursor'),
    ])
    execFileSync(join(dir, 'cursor'))
  })
})

test(
  'receiver route rejects stale displays, invalid geometry and disabled configuration',
  { skip: process.platform !== 'darwin' || !hasQmake },
  () => {
    patchedFixture(({ root, dir }) => {
      const qt = execFileSync('qmake', ['-query', 'QT_INSTALL_PREFIX'], { encoding: 'utf8' }).trim()
      const harness = `
#include <QCoreApplication>
#include <QTemporaryDir>
#include <cassert>
#include "receiver-route.h"
static CGRect screen = CGRectMake(0,0,1352,878);
extern "C" boolean_t CGDisplayIsActive(CGDirectDisplayID display) { return display == 1; }
extern "C" CGRect CGDisplayBounds(CGDirectDisplayID) { return screen; }
int main(int argc, char **argv) {
 QCoreApplication app(argc,argv); QTemporaryDir dir;
 const auto path = dir.filePath("route.json");
 qputenv("DESKFLOW_DDC_RECEIVER_ROUTE", path.toUtf8());
 const std::array<int32_t,4> full{0,0,3272,1160}, visible{0,0,1352,878};
 auto shape=[&] { return ddcReceiverShape(0,0,3272,1160); };
 auto write=[&](const QByteArray &bytes) { QFile file(path); assert(file.open(QIODevice::WriteOnly)); file.write(bytes); };
 assert(shape()==full);
 auto config=QJsonObject{{"schema",1},{"enabled",true},{"displayId","1"},
   {"bounds",QJsonObject{{"x",0},{"y",0},{"width",1352},{"height",878}}}};
 auto save=[&] { write(QJsonDocument(config).toJson()); };
 save(); assert(shape()==visible);
 config["enabled"]=false; save(); assert(shape()==full);
 config["enabled"]=true; config["displayId"]="2"; save(); assert(shape()==full);
 config["displayId"]="invalid"; save(); assert(shape()==full);
 config["displayId"]="1"; config["schema"]=2; save(); assert(shape()==full);
 config["schema"]=1; save(); screen.origin.x=100; assert(shape()==full);
 screen.origin.x=0; screen.size.width=4000; assert(shape()==full);
 screen.size.width=1352; assert(shape()==visible);
 write("{bad json"); assert(shape()==full);
 write(QByteArray(4096,'x')); assert(shape()==full);
 screen=CGRectMake(-1352,-100,1352,878);
 config["bounds"]=QJsonObject{{"x",-1352},{"y",-100},{"width",1352},{"height",878}};
 save();
 const std::array<int32_t,4> negative{-1352,-100,1352,878};
 assert(ddcReceiverShape(-1352,-100,3272,1160)==negative);
 qunsetenv("DESKFLOW_DDC_RECEIVER_ROUTE"); assert(shape()==full);
}
`
      writeFileSync(join(dir, 'route.cpp'), harness)
      execFileSync('clang++', [
        '-std=c++20',
        '-Wall',
        '-Wextra',
        '-Werror',
        `-I${join(root, 'resources/vendor/deskflow')}`,
        `-I${join(qt, 'lib/QtCore.framework/Headers')}`,
        `-F${join(qt, 'lib')}`,
        '-framework',
        'QtCore',
        `-Wl,-rpath,${join(qt, 'lib')}`,
        join(dir, 'route.cpp'),
        '-o',
        join(dir, 'route'),
      ])
      execFileSync(join(dir, 'route'))
    })
  },
)

test('windows primary drops post-leave phantom warp deltas while preserving normal motion', () => {
  patchedFixture(({ dir, source }) => {
    const win = readFileSync(join(source, 'src/lib/platform/MSWindowsComputer.cpp'), 'utf8')
    const winHeader = readFileSync(join(source, 'src/lib/platform/MSWindowsComputer.h'), 'utf8')
    assert.match(winHeader, /uint64_t m_ddcLeaveUntil = 0;/)
    const onMouseMove = cppMethod(win, 'bool MSWindowsComputer::onMouseMove(')
    const harness = `
#include <cassert>
#include <cstdint>
#include <utility>
#include <vector>
#define LOG_VERBOSE(...) ((void)0)
#define LOG_DEBUG(...) ((void)0)
#define LOG_INFO(...) (++dropped)
static int dropped = 0;
static uint64_t nowMs = 1000;
static uint64_t GetTickCount64() { return nowMs; }
enum class EventTypes { PrimaryComputerMotionOnPrimary, PrimaryComputerMotionOnSecondary };
struct MotionInfo {
  int32_t x, y;
  static MotionInfo *alloc(int32_t x, int32_t y) { return new MotionInfo{x, y}; }
};
struct MSWindowsComputer {
  bool m_isOnComputer = false;
  int32_t m_x = 0, m_y = 0, m_w = 7680, m_h = 2160;
  int32_t m_xCenter = 1920, m_yCenter = 1080;
  int32_t m_xCursor = 1920, m_yCursor = 1080;
  uint64_t m_ddcLeaveUntil = 0;
  std::vector<std::pair<int32_t, int32_t>> sent;
  bool ignore() const { return false; }
  void saveMousePosition(int32_t x, int32_t y) { m_xCursor = x; m_yCursor = y; }
  void warpCursorNoFlush(int32_t, int32_t) {}
  void sendEvent(EventTypes, void *data) {
    auto *info = static_cast<MotionInfo *>(data);
    sent.emplace_back(info->x, info->y);
    delete info;
  }
  bool onMouseMove(int32_t mx, int32_t my);
};
${onMouseMove}
int main() {
  MSWindowsComputer win;
  // Simulate leaving a dual-4K Windows primary (m_w=7680, m_xCenter=1920, m_yCenter=1080).
  win.m_isOnComputer = false;
  win.m_ddcLeaveUntil = nowMs + 150;
  win.saveMousePosition(1920, 1080);

  // Stale pre-warp event from edge (3840, 2000) -> delta (+1920, +920) bypasses bogusZone
  // on dual-4K (5760 > 1920) but must be dropped by the post-leave guard.
  win.onMouseMove(3840, 2000);
  assert(win.sent.empty() && dropped == 1);

  // Rebound event to center (1922, 1081) before PRE_WARP -> delta (-1918, -919) also dropped.
  win.onMouseMove(1922, 1081);
  assert(win.sent.empty() && dropped == 2);

  // Normal small motion during the 150ms window passes immediately.
  win.saveMousePosition(1920, 1080);
  win.onMouseMove(1928, 1085);
  assert(win.sent.size() == 1 && win.sent[0].first == 8 && win.sent[0].second == 5);

  // After the 150ms window expires, guard disarms.
  nowMs += 200;
  win.saveMousePosition(1920, 1080);
  win.onMouseMove(2400, 1080);
  assert(win.m_ddcLeaveUntil == 0 && win.sent.size() == 2 && win.sent[1].first == 480);
}
`
    writeFileSync(join(dir, 'win-primary.cpp'), harness)
    execFileSync('clang++', [
      '-std=c++20',
      '-Wall',
      '-Wextra',
      '-Werror',
      join(dir, 'win-primary.cpp'),
      '-o',
      join(dir, 'win-primary'),
    ])
    execFileSync(join(dir, 'win-primary'))
  })
})
