// Apply a small, reproducible patch only to the verified Deskflow revision.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
export function patchEngine(source, root) {
  const edit = (name, before, after, count = 1) => {
    const file = join(source, name)
    const text = readFileSync(file, 'utf8')
    if (text.split(before).length !== count + 1)
      throw new Error(`Pinned engine patch context changed: ${name}`)
    writeFileSync(file, text.replaceAll(before, after))
  }
  for (const [file, target] of [
    ['primary-entry.h', 'DdcPrimaryEntry.h'],
    ['primary-route.h', 'DdcPrimaryRoute.h'],
  ])
    copyFileSync(
      join(root, 'resources/vendor/deskflow', file),
      join(source, 'src/lib/server', target),
    )
  copyFileSync(
    join(root, 'resources/vendor/deskflow/windows-motion.h'),
    join(source, 'src/lib/platform/DdcWindowsMotion.h'),
  )
  edit(
    'src/lib/platform/MSWindowsHook.cpp',
    '#include "platform/MSWindowsHook.h"',
    '#include "platform/MSWindowsHook.h"\n#include "platform/DdcWindowsMotion.h"',
  )
  edit(
    'src/lib/platform/MSWindowsHook.cpp',
    'static bool mouseHookHandler(WPARAM wParam, int32_t x, int32_t y, int32_t data)',
    'static bool mouseHookHandler(WPARAM wParam, int32_t x, int32_t y, int32_t data, DWORD time)',
  )
  edit(
    'src/lib/platform/MSWindowsHook.cpp',
    'mouseHookHandler(wParam, x, y, w)',
    'mouseHookHandler(wParam, x, y, w, info->time)',
  )
  edit(
    'src/lib/platform/MSWindowsHook.cpp',
    'PostThreadMessage(g_threadID, DESKFLOW_MSG_MOUSE_MOVE, x, y);',
    'PostThreadMessage(g_threadID, DESKFLOW_MSG_MOUSE_MOVE,\n' +
      '          static_cast<WPARAM>(deskflow_ddc::packMotionX(x, time)), y);',
    2,
  )
  edit(
    'src/lib/platform/MSWindowsHook.h',
    '#define DESKFLOW_MSG_MOUSE_MOVE WM_APP + 0x0015   // x; y',
    '#define DESKFLOW_MSG_MOUSE_MOVE WM_APP + 0x0015   // x + capture time packed in 64 bits; y',
  )
  edit(
    'src/lib/platform/MSWindowsComputer.cpp',
    '#include "platform/MSWindowsComputer.h"',
    '#include "platform/MSWindowsComputer.h"\n#include "platform/DdcWindowsMotion.h"\n' +
      'static_assert(sizeof(WPARAM) == 8, "The timestamped DDC provider requires Windows x64");',
  )
  edit(
    'src/lib/platform/MSWindowsComputer.h',
    '  int32_t m_yCursor = 0;',
    '  int32_t m_yCursor = 0;\n' +
      '  uint32_t m_ddcMotionTime = 0;\n  uint32_t m_ddcWarpTime = 0;\n  bool m_ddcWarped = false;',
  )
  edit(
    'src/lib/platform/MSWindowsComputer.cpp',
    '    return onMouseMove(static_cast<int32_t>(wParam), static_cast<int32_t>(lParam));',
    '    m_ddcMotionTime = deskflow_ddc::motionTime(static_cast<uint64_t>(wParam));\n' +
      '    return onMouseMove(deskflow_ddc::motionX(static_cast<uint64_t>(wParam)), static_cast<int32_t>(lParam));',
  )
  edit(
    'src/lib/platform/MSWindowsComputer.cpp',
    'bool MSWindowsComputer::onMouseMove(int32_t mx, int32_t my)\n{',
    `bool MSWindowsComputer::onMouseMove(int32_t mx, int32_t my)
{
  // Hooks can deliver pre-warp positions after PRE/POST_WARP were processed.
  // Their original capture time, not delivery time or delta size, identifies
  // them. Keep real post-warp motion, including large/fast movements.
  if (m_isPrimary && m_ddcWarped && deskflow_ddc::capturedBeforeWarp(m_ddcMotionTime, m_ddcWarpTime)) {
    LOG_VERBOSE("ddc stale pre-warp motion dropped: %u,%u", m_ddcMotionTime, m_ddcWarpTime);
    return true;
  }`,
  )
  edit(
    'src/lib/platform/MSWindowsComputer.cpp',
    '  setThisCursorPos(x, y);',
    `  const bool ddcWarpAccepted = setThisCursorPos(x, y);
  if (m_isPrimary) {
    m_ddcWarped = ddcWarpAccepted;
    if (ddcWarpAccepted) m_ddcWarpTime = GetTickCount();
  }`,
  )
  edit(
    'src/lib/platform/MSWindowsComputer.cpp',
    '  // save position to compute delta of next motion\n  saveMousePosition(mx, my);',
    `  // Low-level relay hooks eat physical movement, so the native cursor
  // stays at the anchor established by leave(). Do not repeatedly re-center
  // it or replace that anchor with a blocked event's hypothetical position.
  // This also avoids imposing the coarse Windows clock resolution on motion.
  if (m_isPrimary && m_useHooks && !m_isOnComputer && m_ddcWarped &&
      m_xCursor == m_xCenter && m_yCursor == m_yCenter) {
    sendEvent(EventTypes::PrimaryComputerMotionOnSecondary, MotionInfo::alloc(x, y));
    return true;
  }

  // save position to compute delta of next motion
  saveMousePosition(mx, my);`,
  )
  edit(
    'src/lib/server/Server.cpp',
    '  // save last delta\n  m_xDelta2 = m_xDelta;\n  m_yDelta2 = m_yDelta;\n\n  // save current delta\n  m_xDelta = x - m_x;',
    `  // A visible independent panel can end inside the aggregate desktop.
  // Enter the already-visible peer here, before any provider warp or jump
  // hotkey. switchComputer seeds both the enter packet and m_x/m_y once.
  if (const auto route = ddcPointerRoute(false); route && route->logicalEdge) {
    double fraction = 0;
    const auto found = m_clients.find(route->peer);
    if (found != m_clients.end() && found->second != m_primaryClient &&
        deskflow_ddc::logicalCross(route->visible, route->side, m_x, m_y, x, y, fraction)) {
      // Expensive native topology validation is needed only at the seam.
      // Re-read the control gate so explicit switches/disconnects take effect.
      const auto live = ddcPointerRoute();
      if (!live || !live->logicalEdge || live->peer != route->peer || live->side != route->side ||
          live->visible.x != route->visible.x || live->visible.y != route->visible.y ||
          live->visible.width != route->visible.width || live->visible.height != route->visible.height) return false;
      int tx, ty, tw, th;
      found->second->getShape(tx, ty, tw, th);
      int nx = 0, ny = 0;
      const double overshoot = std::max(0.0, route->side == 'l' ? x - route->visible.x - route->visible.width + 2 :
        route->side == 'r' ? route->visible.x + 1 - x : route->side == 't' ? y - route->visible.y - route->visible.height + 2 :
        route->visible.y + 1 - y);
      const auto dir = route->side == 'l' ? Direction::Right : route->side == 'r' ? Direction::Left :
                       route->side == 't' ? Direction::Bottom : Direction::Top;
      if (deskflow_ddc::clientEntry({double(tx),double(ty),double(tw),double(th)}, route->side, fraction, nx, ny, overshoot) &&
          isSwitchOkay(found->second, dir, nx, ny, x, y)) {
        LOG_INFO("ddc logical edge entered at %d,%d", nx, ny);
        switchComputer(found->second, nx, ny, false);
        return true;
      }
    }
  }

  // save last delta
  m_xDelta2 = m_xDelta;
  m_yDelta2 = m_yDelta;

  // save current delta
  m_xDelta = x - m_x;`,
  )
  edit(
    'src/lib/server/Server.cpp',
    '#include "server/PrimaryClient.h"',
    '#include "server/PrimaryClient.h"\n#include "server/DdcPrimaryRoute.h"',
  )
  edit(
    'src/lib/server/Server.cpp',
    '  assert(dst != nullptr);\n\n  int32_t dx;\n  int32_t dy;\n  int32_t dw;\n  int32_t dh;\n  dst->getShape(dx, dy, dw, dh);',
    `  assert(dst != nullptr);

  int32_t dx;
  int32_t dy;
  int32_t dw;
  int32_t dh;
  dst->getShape(dx, dy, dw, dh);
  // Map before both the transition record and the single native entry warp.
  if (dst == m_primaryClient && m_active != dst &&
      ddcMapPrimaryEntry(getName(m_active), dx, dy, dw, dh, x, y)) {
    LOG_INFO("ddc primary entry mapped");
  }`,
  )
  edit(
    'src/lib/server/Server.cpp',
    '    m_primaryClient->getCursorCenter(m_x, m_y);',
    `    m_primaryClient->getCursorCenter(m_x, m_y);
    int32_t ax, ay, aw, ah;
    m_primaryClient->getShape(ax, ay, aw, ah);
    ddcMapPrimaryEntry(getName(client), ax, ay, aw, ah, m_x, m_y, true);`,
  )
  edit(
    'src/lib/server/Server.h',
    '  ClientList m_clients;',
    '  ClientList m_clients;\n  mutable std::map<BaseClientProxy *, OptionsList> m_ddcSentOptions;',
  )
  edit(
    'src/lib/server/Server.cpp',
    '  m_clients.erase(getName(client));',
    '  m_ddcSentOptions.erase(client);\n  m_clients.erase(getName(client));',
  )
  edit(
    'src/lib/server/Server.cpp',
    '  // send the options\n  client->resetOptions();',
    `  // Edge-only layout reloads do not change input/heartbeat options. Avoid
  // reinitializing the receiver and its keepalive timers on every crossing.
  const auto previous = m_ddcSentOptions.find(client);
  if (previous != m_ddcSentOptions.end() && previous->second == optionsList) return;
  m_ddcSentOptions[client] = optionsList;
  // send the options
  client->resetOptions();`,
  )
  for (const method of ['enter', 'leave']) {
    edit(
      'src/lib/platform/OSXComputer.mm',
      `void OSXComputer::${method}()\n{`,
      `void OSXComputer::${method}()
{
  // Primary cursor capture must follow the queued warp on the same thread.
  // Secondary entry retains upstream ordering for keys and button resets.
  if (m_isPrimary && m_eventTapRunLoop && CFRunLoopGetCurrent() != m_eventTapRunLoop) {
    CFRunLoopPerformBlock(m_eventTapRunLoop, kCFRunLoopDefaultMode, ^{
      ${method}();
    });
    CFRunLoopWakeUp(m_eventTapRunLoop);
    return;
  }`,
    )
  }
  edit(
    'src/lib/platform/OSXComputer.mm',
    'void OSXComputer::disable()\n{\n  showCursor();',
    'void OSXComputer::disable()\n{',
  )
  edit(
    'src/lib/platform/OSXComputer.mm',
    '  if (m_eventTapThread.joinable()) {\n    m_eventTapThread.join();\n  }',
    `  if (m_eventTapThread.joinable()) {
    m_eventTapThread.join();
  }
  // A queued leave may have run while stopping the tap. Restore capture only
  // after joining it, so quit cannot leave physical input detached.
  showCursor();
  if (m_isPrimary) CGAssociateMouseAndMouseCursorPosition(true);`,
  )
  edit(
    'src/lib/server/ClientProxy1_3.cpp',
    '    // reset alarm\n    resetHeartbeatTimer();',
    '    LOG_INFO("ddc transport heartbeat received");\n    // reset alarm\n    resetHeartbeatTimer();',
  )
  edit(
    'src/lib/server/ClientProxy1_3.cpp',
    '  ProtocolUtil::writef(getStream(), kMsgCKeepAlive);',
    '  ProtocolUtil::writef(getStream(), kMsgCKeepAlive);\n  LOG_INFO("ddc transport heartbeat queued");',
  )
}
