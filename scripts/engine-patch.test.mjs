import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { patchEngine } from './patch-engine.mjs'

// Test the actual patched sendOptions body against a small native fixture;
// no network, display, physical input or installed application is used.
test('layout reloads preserve option timers; changed options and new clients still receive them', () => {
  const root = resolve(import.meta.dirname, '..')
  const dir = mkdtempSync(join(tmpdir(), 'ddc-core-test-'))
  try {
    execFileSync('tar', [
      '-xzf',
      join(root, 'src-tauri/resources/deskflow/deskflow-1.27.0-source.tar.gz'),
      '-C',
      dir,
    ])
    const source = join(dir, 'deskflow-081f6478e654a112168879e67a41ce7d7e4ae3af')
    patchEngine(source, root)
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
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('logical crossing seeds the first entry before motion; stale jump and app warps are unused', () => {
  const root = resolve(import.meta.dirname, '..')
  const dir = mkdtempSync(join(tmpdir(), 'ddc-seam-test-'))
  try {
    execFileSync('tar', [
      '-xzf',
      join(root, 'src-tauri/resources/deskflow/deskflow-1.27.0-source.tar.gz'),
      '-C',
      dir,
    ])
    const source = join(dir, 'deskflow-081f6478e654a112168879e67a41ce7d7e4ae3af')
    patchEngine(source, root)
    const server = readFileSync(join(source, 'src/lib/server/Server.cpp'), 'utf8')
    const start = server.indexOf('bool Server::onMouseMovePrimary(')
    const end = server.indexOf('  // save last delta', start)
    const method = server.slice(start, end) + 'return false;\n}\n'
    const harness = `
#include <cassert>
#include <map>
#include <optional>
#include <string>
#include "${join(root, 'resources/vendor/deskflow/primary-entry.h')}"
#define LOG_VERBOSE(...) ((void)0)
#define LOG_INFO(...) ((void)0)
struct DdcPointerRoute { deskflow_ddc::Rect visible; std::string peer; char side; bool logicalEdge; };
std::optional<DdcPointerRoute> route;
bool invalidated=false;
auto ddcPointerRoute(bool validate = true) { return validate && invalidated ? std::optional<DdcPointerRoute>{} : route; }
enum class Direction { Left, Right, Top, Bottom };
struct Client { int width=1920,height=1080;
 void getShape(int &x,int &y,int &w,int &h) {x=0;y=0;w=width;h=height;} };
struct Server {
 Client primary, peer; Client *m_primaryClient=&primary, *m_active=&primary;
 int m_x=1349,m_y=305,entered=0,entryX=-1,entryY=-1; bool allowed=true;
 std::map<std::string,Client *> m_clients;
 bool isSwitchOkay(Client *,Direction,int,int,int,int) { return allowed; }
 void switchComputer(Client *dst,int x,int y,bool) {
   m_active=dst; m_x=x; m_y=y; entryX=x;entryY=y;++entered;
 }
 bool onMouseMovePrimary(int,int);
};
${method}
int main() {
 route=DdcPointerRoute{{0,0,1352,878},"peer",'l',true};
 for (int speed : {1,8,200,1900}) {
  Server s; s.m_clients["peer"]=&s.peer;
  assert(s.onMouseMovePrimary(1349+speed,305));
  const int expected=std::clamp(2+speed-1,2,1918);
  assert(s.entered==1 && s.entryX==expected && s.m_x==expected && s.m_y==s.entryY);
  assert(!s.onMouseMovePrimary(3271,404)); // queued primary movement is stale
  assert(s.entered==1 && s.m_x==expected);
  s.m_x+=1; assert(s.m_x==expected+1); // next physical delta uses the same seed
 }
 Server locked;locked.m_clients["peer"]=&locked.peer;locked.allowed=false;
 assert(!locked.onMouseMovePrimary(1350,305) && locked.entered==0);
 invalidated=true;
 Server stale;stale.m_clients["peer"]=&stale.peer;
 assert(!stale.onMouseMovePrimary(1350,305) && stale.entered==0);
 invalidated=false;
 route->logicalEdge=false;
 Server manual;manual.m_clients["peer"]=&manual.peer;
 assert(!manual.onMouseMovePrimary(1350,305) && manual.entered==0);
 route.reset();
 assert(!manual.onMouseMovePrimary(1350,305));
 // Recorded Windows provider: two 3840x2160 panels, Mac 2560x1440.
 // The seam is x=3838, not the virtual desktop's far edge x=7679.
 for (const int speed : {1,8,200,1900}) {
  route=DdcPointerRoute{{0,0,3840,2160},"peer",'l',true};
  Server s;s.m_x=3837;s.m_y=1478;s.peer.width=2560;s.peer.height=1440;
  s.m_clients["peer"]=&s.peer;
  assert(s.onMouseMovePrimary(3837+speed,1478));
  assert(s.entryX==2+speed-1 && s.m_x==s.entryX);
  assert(s.entryY==985 && s.m_y==s.entryY);
  assert(s.entryX!=1353 && s.entryX!=2559);
 }
}
`
    writeFileSync(join(dir, 'seam.cpp'), harness)
    execFileSync('clang++', [
      '-std=c++20',
      '-Wall',
      '-Wextra',
      '-Werror',
      join(dir, 'seam.cpp'),
      '-o',
      join(dir, 'seam'),
    ])
    execFileSync(join(dir, 'seam'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Windows capture discards pre-warp motion and keeps a fixed low-level anchor', () => {
  const root = resolve(import.meta.dirname, '..')
  const dir = mkdtempSync(join(tmpdir(), 'ddc-win-capture-test-'))
  try {
    execFileSync('tar', [
      '-xzf',
      join(root, 'src-tauri/resources/deskflow/deskflow-1.27.0-source.tar.gz'),
      '-C',
      dir,
    ])
    const source = join(dir, 'deskflow-081f6478e654a112168879e67a41ce7d7e4ae3af')
    patchEngine(source, root)
    const computer = readFileSync(join(source, 'src/lib/platform/MSWindowsComputer.cpp'), 'utf8')
    const header = readFileSync(join(source, 'src/lib/platform/MSWindowsComputer.h'), 'utf8')
    const hook = readFileSync(join(source, 'src/lib/platform/MSWindowsHook.cpp'), 'utf8')
    assert.match(hook, /mouseHookHandler\(wParam, x, y, w, info->time\)/)
    assert.equal(hook.split('deskflow_ddc::packMotionX(x, time)').length - 1, 2)
    const motion = computer.slice(
      computer.indexOf('bool MSWindowsComputer::onMouseMove('),
      computer.indexOf('bool MSWindowsComputer::onMouseWheel('),
    )
    const warp = computer.slice(
      computer.indexOf('void MSWindowsComputer::warpCursorNoFlush('),
      computer.indexOf('void MSWindowsComputer::nextMark('),
    )
    const dispatch = computer.match(
      /    m_ddcMotionTime = [^\n]+\n    return onMouseMove\([^\n]+/,
    )[0]
    const fields = header.match(/  uint32_t m_ddcMotionTime[^]*?  bool m_ddcWarped = false;/)[0]
    const hooks = hook.slice(
      hook.indexOf('static bool mouseHookHandler('),
      hook.indexOf('EHookResult MSWindowsHook::install()'),
    )
    const messages = [...new Set(hooks.match(/\bWM_[A-Z_]+\b/g))]
    const harness = `
#include <cassert>
#include <cstdint>
#include <vector>
#include "${join(root, 'resources/vendor/deskflow/windows-motion.h')}"
#define LOG_VERBOSE(...) ((void)0)
#define LOG_DEBUG(...) ((void)0)
using DWORD=uint32_t; using WPARAM=uint64_t; using LPARAM=int64_t;
using LRESULT=int64_t;using HHOOK=void *;
#define CALLBACK
struct POINT {int32_t x,y;};
struct MSLLHOOKSTRUCT {POINT pt;DWORD mouseData,flags,time;};
constexpr DWORD LLMHF_INJECTED=1;
uint16_t HIWORD(DWORD v){return static_cast<uint16_t>(v>>16);}
LRESULT CallNextHookEx(HHOOK,int,WPARAM,LPARAM){return 0;}
${messages.map((name, i) => `constexpr WPARAM ${name}=${i + 100};`).join('\n')}
enum class DirectionMask {LeftMask=1,RightMask=2,TopMask=4,BottomMask=8};
enum EHookMode {kHOOK_DISABLE,kHOOK_WATCH_JUMP_ZONE,kHOOK_RELAY_EVENTS};
EHookMode g_mode=kHOOK_DISABLE;bool g_isPrimary=true;HHOOK g_mouseLL=nullptr;
DWORD g_threadID=1;uint32_t g_zoneSides=0;
int32_t g_xComputer=0,g_yComputer=0,g_wComputer=7680,g_hComputer=2160,g_zoneSize=1;
struct MotionInfo {int32_t x,y;static MotionInfo alloc(int32_t x,int32_t y){return {x,y};}};
enum class EventTypes {PrimaryComputerMotionOnPrimary,PrimaryComputerMotionOnSecondary};
struct Record {EventTypes type;MotionInfo point;};
constexpr int DESKFLOW_MSG_PRE_WARP=1,DESKFLOW_MSG_POST_WARP=2,DESKFLOW_MSG_MOUSE_MOVE=3,
 DESKFLOW_MSG_MOUSE_BUTTON=4,DESKFLOW_MSG_MOUSE_WHEEL=5;
uint32_t tick=100; int messageCount=0;
struct Message {int id;WPARAM x;LPARAM y;};std::vector<Message> messages;
uint32_t GetCurrentThreadId(){return 1;} uint32_t GetTickCount(){return tick;}
void PostThreadMessage(uint32_t,int id,WPARAM x,LPARAM y){++messageCount;messages.push_back({id,x,y});}
struct Arch {static void sleep(double){}};
struct MSWindowsComputer {
 bool m_isPrimary=true,m_useHooks=true,m_isOnComputer=false,ignored=false,warpAccepted=true;
 int m_x=0,m_y=0,m_w=7680,m_h=2160,m_xCenter=1920,m_yCenter=1080;
 int m_xCursor=1920,m_yCursor=1080,warps=0;
 ${fields}
 POINT native{1920,1080};std::vector<Record> events;
 bool ignore()const{return ignored;} bool isPrimary()const{return m_isPrimary;}
 void saveMousePosition(int x,int y){m_xCursor=x;m_yCursor=y;}
 bool setThisCursorPos(int x,int y){++warps;if(warpAccepted)native={x,y};return warpAccepted;}
 void getThisCursorPos(POINT *p){*p=native;}
 void fakeMouseMove(int,int){}
 void sendEvent(EventTypes t,MotionInfo p){events.push_back({t,p});}
 bool onMouseMove(int32_t,int32_t);void warpCursorNoFlush(int32_t,int32_t);
 bool dispatch(WPARAM wParam,LPARAM lParam){
 ${dispatch}
 }
 void receive(int x,int y,uint32_t time){dispatch(deskflow_ddc::packMotionX(x,time),y);}
 void anchor(){warpCursorNoFlush(m_xCenter,m_yCenter);saveMousePosition(m_xCenter,m_yCenter);}
};
${motion}
${warp}
${hooks}
int main(){
 // Exact reported failure: old event delivered after leave/centering.
 MSWindowsComputer c;c.anchor();assert(c.warps==1 && c.m_ddcWarped);
 c.receive(3879,1485,99);c.receive(3879,1485,100);
 assert(c.events.empty() && c.m_xCursor==1920 && c.m_yCursor==1080);
 // Real movements in the same tick are retained; no per-motion warp or timer cap.
 for(int i=0;i<1000;++i)c.receive(1921,1082,101);
 assert(c.events.size()==1000 && c.warps==1);
 for(auto e:c.events)assert(e.point.x==1 && e.point.y==2);
 assert(c.m_xCursor==1920 && c.m_yCursor==1080);
 c.receive(4420,1080,101);assert(c.events.back().point.x==2500); // fast input
 c.receive(490,1080,101);assert(c.events.back().point.x==-1430);
 // Negative desktop origins and wrapping input timestamps preserve their sign.
 auto packed=deskflow_ddc::packMotionX(-3840,0xfffffff0u);
 assert(deskflow_ddc::motionX(packed)==-3840 && deskflow_ddc::motionTime(packed)==0xfffffff0u);
 tick=0xfffffffeu;c.anchor();auto count=c.events.size();
 c.receive(3879,1485,0xfffffffdu);assert(c.events.size()==count);
 c.receive(1921,1080,1);assert(c.events.size()==count+1 && c.events.back().point.x==1);
 // Local input stays absolute; receivers and hook-free paths keep upstream behavior.
 c.m_isOnComputer=true;c.receive(-20,-10,2);
 assert(c.events.back().type==EventTypes::PrimaryComputerMotionOnPrimary);
 assert(c.events.back().point.x==-20 && c.m_xCursor==-20);
 MSWindowsComputer receiver;receiver.m_isPrimary=false;receiver.m_isOnComputer=true;
 receiver.m_ddcWarped=true;receiver.m_ddcWarpTime=500;
 receiver.receive(20,30,1);assert(receiver.events.size()==1);
 MSWindowsComputer failed;failed.warpAccepted=false;failed.anchor();assert(!failed.m_ddcWarped);
 MSWindowsComputer legacy;legacy.m_useHooks=false;legacy.receive(1921,1080,101);
 assert(legacy.warps==1 && legacy.events.back().point.x==1);
 // Replay the real hook-to-main dispatch, including button/wheel contracts.
 messages.clear();g_mode=kHOOK_RELAY_EVENTS;
 MSLLHOOKSTRUCT info{{1923,1081},0,0,105};
 assert(mouseLLHook(0,WM_MOUSEMOVE,reinterpret_cast<LPARAM>(&info))==1);
 assert(messages.size()==1 && messages[0].id==DESKFLOW_MSG_MOUSE_MOVE);
 assert(deskflow_ddc::motionX(messages[0].x)==1923 && deskflow_ddc::motionTime(messages[0].x)==105);
 MSWindowsComputer linked;tick=100;linked.anchor();linked.dispatch(messages[0].x,messages[0].y);
 assert(linked.events.back().point.x==3 && linked.events.back().point.y==1);
 messages.clear();mouseHookHandler(WM_LBUTTONDOWN,0,0,3,105);
 assert(messages.size()==1 && messages[0].id==DESKFLOW_MSG_MOUSE_BUTTON && messages[0].x==WM_LBUTTONDOWN && messages[0].y==3);
 messages.clear();mouseHookHandler(WM_MOUSEWHEEL,0,0,-120,105);
 assert(messages.size()==1 && messages[0].id==DESKFLOW_MSG_MOUSE_WHEEL && messages[0].x==static_cast<WPARAM>(-120) && messages[0].y==0);
 messages.clear();g_mode=kHOOK_WATCH_JUMP_ZONE;
 mouseHookHandler(WM_MOUSEMOVE,3838,1478,0,106);
 assert(messages.size()==1 && deskflow_ddc::motionX(messages[0].x)==3838 && deskflow_ddc::motionTime(messages[0].x)==106);
 messages.clear();g_isPrimary=false;info.flags=LLMHF_INJECTED;
 mouseLLHook(0,WM_MOUSEMOVE,reinterpret_cast<LPARAM>(&info));assert(messages.empty());
}
`
    writeFileSync(join(dir, 'capture.cpp'), harness)
    execFileSync('clang++', [
      '-std=c++20',
      '-Wall',
      '-Wextra',
      '-Werror',
      join(dir, 'capture.cpp'),
      '-o',
      join(dir, 'capture'),
    ])
    execFileSync(join(dir, 'capture'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
