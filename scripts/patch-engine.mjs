// Apply a small, reproducible patch only to the verified Deskflow revision.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
export function patchEngine(source, root) {
  const edit = (name, before, after) => {
    const file = join(source, name)
    const text = readFileSync(file, 'utf8')
    if (text.split(before).length !== 2)
      throw new Error(`Pinned engine patch context changed: ${name}`)
    writeFileSync(file, text.replace(before, after))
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
    join(root, 'resources/vendor/deskflow/receiver-route.h'),
    join(source, 'src/lib/platform/DdcReceiverRoute.h'),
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
    '  m_isOnComputer = true;\n  showCursor();',
    '  m_ddcJustLeft = false;\n  m_isOnComputer = true;\n  showCursor();',
  )
  edit(
    'src/lib/platform/OSXComputer.mm',
    '    CGAssociateMouseAndMouseCursorPosition(false);\n  }',
    `    CGAssociateMouseAndMouseCursorPosition(false);
    int32_t ddcDrainX = 0, ddcDrainY = 0;
    CGGetLastMouseDelta(&ddcDrainX, &ddcDrainY);
    m_ddcJustLeft = true;
  }`,
  )
  edit(
    'src/lib/platform/OSXComputer.mm',
    `    int32_t dx = (int32_t)CGEventGetIntegerValueField(event, kCGMouseEventDeltaX);
    int32_t dy = (int32_t)CGEventGetIntegerValueField(event, kCGMouseEventDeltaY);`,
    `    if (CGEventGetIntegerValueField(event, kCGEventSourceUnixProcessID) != 0) {
      return true;
    }
    int32_t dx = (int32_t)CGEventGetIntegerValueField(event, kCGMouseEventDeltaX);
    int32_t dy = (int32_t)CGEventGetIntegerValueField(event, kCGMouseEventDeltaY);
    if (m_ddcJustLeft) {
      m_ddcJustLeft = false;
      if (std::abs(dx) > 400 || std::abs(dy) > 400) {
        LOG_INFO("ddc dropped post-warp delta %+d,%+d", dx, dy);
        return true;
      }
    }`,
  )
  edit(
    'src/lib/platform/OSXComputer.mm',
    'void OSXComputer::disable()\n{\n  showCursor();',
    'void OSXComputer::disable()\n{',
  )
  patchMacReceiver(edit)
  patchWindowsPrimary(edit)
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

function patchWindowsPrimary(edit) {
  edit(
    'src/lib/platform/MSWindowsComputer.h',
    '  // last mouse position\n  int32_t m_xCursor = 0;\n  int32_t m_yCursor = 0;',
    `  // last mouse position
  int32_t m_xCursor = 0;
  int32_t m_yCursor = 0;
  // Suppress post-leave phantom warp deltas on high-DPI / multi-monitor setups.
  uint64_t m_ddcLeaveUntil = 0;`,
  )
  edit(
    'src/lib/platform/MSWindowsComputer.cpp',
    '  // now on computer\n  m_isOnComputer = true;\n  setupMouseKeys();',
    '  // now on computer\n  m_ddcLeaveUntil = 0;\n  m_isOnComputer = true;\n  setupMouseKeys();',
  )
  edit(
    'src/lib/platform/MSWindowsComputer.cpp',
    '    m_hook.setMode(kHOOK_RELAY_EVENTS);\n\n    m_primaryKeyDownList.clear();',
    '    m_hook.setMode(kHOOK_RELAY_EVENTS);\n    m_ddcLeaveUntil = GetTickCount64() + 150;\n\n    m_primaryKeyDownList.clear();',
  )
  edit(
    'src/lib/platform/MSWindowsComputer.cpp',
    `    static int32_t bogusZoneSize = 10;
    if (-x + bogusZoneSize > m_xCenter - m_x || x + bogusZoneSize > m_x + m_w - m_xCenter ||
        -y + bogusZoneSize > m_yCenter - m_y || y + bogusZoneSize > m_y + m_h - m_yCenter) {`,
    `    if (m_ddcLeaveUntil != 0) {
      if (GetTickCount64() <= m_ddcLeaveUntil) {
        if (x > 400 || x < -400 || y > 400 || y < -400) {
          LOG_INFO("ddc win dropped post-warp delta %+d,%+d", x, y);
          return true;
        }
      } else {
        m_ddcLeaveUntil = 0;
      }
    }

    static int32_t bogusZoneSize = 10;
    if (-x + bogusZoneSize > m_xCenter - m_x || x + bogusZoneSize > m_x + m_w - m_xCenter ||
        -y + bogusZoneSize > m_yCenter - m_y || y + bogusZoneSize > m_y + m_h - m_yCenter) {`,
  )
}

function patchMacReceiver(edit) {
  edit(
    'src/lib/platform/OSXComputer.mm',
    '#include "platform/OSXClipboard.h"',
    '#include "platform/OSXClipboard.h"\n#include "platform/DdcReceiverRoute.h"\n#include <algorithm>\n#include <cstdlib>',
  )
  edit(
    'src/lib/platform/OSXComputer.h',
    '#include <bitset>',
    '#include <array>\n#include <mutex>\n#include <bitset>',
  )
  edit(
    'src/lib/platform/OSXComputer.h',
    '  bool m_cursorHidden;',
    `  bool m_cursorHidden;
  bool m_ddcJustLeft = false;
  std::mutex m_ddcCursorMutex;
  std::array<int32_t, 4> m_ddcReceiverShape{};
  EventQueueTimer *m_ddcRouteTimer = nullptr;
  void refreshDdcReceiverShape(bool notify);`,
  )
  edit(
    'src/lib/platform/OSXComputer.mm',
    '  w = m_w;\n  h = m_h;\n}',
    `  w = m_w;
  h = m_h;
  if (!m_isPrimary && m_ddcReceiverShape[2] > 0) {
    x = m_ddcReceiverShape[0]; y = m_ddcReceiverShape[1];
    w = m_ddcReceiverShape[2]; h = m_ddcReceiverShape[3];
  }
}

void OSXComputer::refreshDdcReceiverShape(bool notify)
{
  if (m_isPrimary) return;
  const auto next = ddcReceiverShape(m_x, m_y, m_w, m_h);
  if (next == m_ddcReceiverShape) return;
  m_ddcReceiverShape = next;
  // Synchronize the actual pointer and the coordinates in the info update.
  // Old packets in flight are clamped by fakeMouseMove until the peer ACKs.
  if (notify && m_isOnComputer) {
    int32_t x, y;
    getCursorPos(x, y);
    fakeMouseMove(x, y);
  }
  LOG_INFO("ddc receiver shape: %d,%d %dx%d", next[0], next[1], next[2], next[3]);
  if (notify) sendEvent(EventTypes::ComputerShapeChanged);
}`,
  )
  edit(
    'src/lib/platform/OSXComputer.mm',
    '  x = mouse.x;\n  y = mouse.y;\n  m_cursorPosValid = true;',
    `  x = mouse.x;
  y = mouse.y;
  if (!m_isPrimary && m_ddcReceiverShape[2] > 0) {
    const auto &b = m_ddcReceiverShape;
    x = std::clamp(x, b[0], b[0] + b[2] - 1);
    y = std::clamp(y, b[1], b[1] + b[3] - 1);
  }
  m_cursorPosValid = true;`,
  )
  edit(
    'src/lib/platform/OSXComputer.mm',
    'void OSXComputer::fakeMouseMove(int32_t x, int32_t y)\n{',
    `void OSXComputer::fakeMouseMove(int32_t x, int32_t y)
{
  if (!m_isPrimary && m_ddcReceiverShape[2] > 0) {
    const auto &b = m_ddcReceiverShape;
    x = std::clamp(x, b[0], b[0] + b[2] - 1);
    y = std::clamp(y, b[1], b[1] + b[3] - 1);
  }`,
  )
  edit(
    'src/lib/platform/OSXComputer.mm',
    'void OSXComputer::enable()\n{',
    `void OSXComputer::enable()
{
  if (!m_isPrimary && !qgetenv("DESKFLOW_DDC_RECEIVER_ROUTE").isEmpty()) {
    // Handshake may have answered kMsgQInfo before enable() ran (especially
    // after a reconnect where disable() cleared m_ddcReceiverShape). Notify
    // the provider whenever the restricted receiver shape becomes active.
    refreshDdcReceiverShape(true);
    m_ddcRouteTimer = m_events->newTimer(0.1, nullptr);
    m_events->addHandler(EventTypes::Timer, m_ddcRouteTimer,
                        [this](const auto &) { refreshDdcReceiverShape(true); });
  }`,
  )
  edit(
    'src/lib/platform/OSXComputer.mm',
    '  if (m_axTimer != nullptr) {',
    `  if (m_ddcRouteTimer != nullptr) {
    m_events->removeHandler(EventTypes::Timer, m_ddcRouteTimer);
    m_events->deleteTimer(m_ddcRouteTimer);
    m_ddcRouteTimer = nullptr;
  }
  m_ddcReceiverShape = {};
  if (m_axTimer != nullptr) {`,
  )
  edit(
    'src/lib/platform/OSXComputer.mm',
    '  delete[] displays;\n  // We want to notify the peer computer',
    '  delete[] displays;\n  refreshDdcReceiverShape(false);\n  // We want to notify the peer computer',
  )
  for (const [method, hidden] of [
    ['showCursor', false],
    ['hideCursor', true],
  ]) {
    edit(
      'src/lib/platform/OSXComputer.mm',
      `void OSXComputer::${method}()\n{`,
      `void OSXComputer::${method}()
{
  std::lock_guard<std::mutex> lock(m_ddcCursorMutex);
  // Balance our own hide/show requests, including local hardware recovery.
  if (!m_isPrimary && m_cursorHidden == ${hidden}) return;`,
    )
    edit(
      'src/lib/platform/OSXComputer.mm',
      `  m_cursorHidden = ${hidden};`,
      `  m_cursorHidden = ${hidden};
  if (!m_isPrimary) LOG_INFO("ddc receiver cursor ${hidden ? 'hidden' : 'shown'}");`,
    )
  }
  edit(
    'src/lib/platform/OSXComputer.mm',
    `  // this fix is really screwing with the correct show/hide behavior. it
  // should be tested better before reintroducing.
  return event;

  OSXComputer *computer = (OSXComputer *)refcon;
  if (computer->m_cursorHidden && type == kCGEventMouseMoved) {

    CGPoint pos = CGEventGetLocation(event);
    if (pos.x != computer->m_xCenter || pos.y != computer->m_yCenter) {

      LOG_DEBUG("show cursor on secondary, type=%d pos=%d,%d", type, pos.x, pos.y);
      computer->showCursor();
    }
  }
  return event;`,
    `  (void)proxy;
  OSXComputer *computer = (OSXComputer *)refcon;
  if (type == kCGEventTapDisabledByTimeout) {
    CGEventTapEnable(computer->m_eventTapPort, true);
    LOG_INFO("ddc receiver event tap re-enabled");
    return event;
  }
  // Hardware events have no source process. Engine/helper/application input
  // has a PID and must never make a cursor visible after a remote leave.
  switch (type) {
  case kCGEventMouseMoved:
  case kCGEventLeftMouseDragged:
  case kCGEventRightMouseDragged:
  case kCGEventOtherMouseDragged:
  case kCGEventLeftMouseDown:
  case kCGEventRightMouseDown:
  case kCGEventOtherMouseDown:
  case kCGEventScrollWheel:
    if (CGEventGetIntegerValueField(event, kCGEventSourceUnixProcessID) == 0)
      computer->showCursor();
    break;
  default:
    break;
  }
  return event;`,
  )
}
