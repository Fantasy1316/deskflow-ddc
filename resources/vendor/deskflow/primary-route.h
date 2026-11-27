// SPDX-License-Identifier: MIT
// Local-only configuration. Never part of the Deskflow wire protocol.
#pragma once
#include "DdcPrimaryEntry.h"
#include <optional>
#include <string>
#if defined(__APPLE__) || defined(_WIN32)
#include <QFile>
#include <QJsonDocument>
#include <QJsonObject>
#ifdef __APPLE__
#include <ApplicationServices/ApplicationServices.h>
#else
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#endif
#endif

struct DdcPointerRoute {
    deskflow_ddc::Rect visible;
    std::string peer;
    char side;
    bool logicalEdge;
};
inline std::optional<DdcPointerRoute> ddcPointerRoute(bool validateDisplay = true) {
#if defined(__APPLE__) || defined(_WIN32)
    const auto path = qEnvironmentVariable("DESKFLOW_DDC_PRIMARY_ROUTE");
    if (path.isEmpty()) return {};
    QFile file(path);
    if (!file.open(QIODevice::ReadOnly) || file.size() > 2048) return {};
    const auto object = QJsonDocument::fromJson(file.readAll()).object();
    if (object.value("schema").toInt() != 1 || !object.value("enabled").toBool()) return {};
    const auto saved = object.value("bounds").toObject();
    const deskflow_ddc::Rect visible{saved.value("x").toDouble(), saved.value("y").toDouble(),
                                   saved.value("width").toDouble(), saved.value("height").toDouble()};
    if (!deskflow_ddc::valid(visible)) return {};
#ifdef __APPLE__
    if (validateDisplay) {
    bool ok = false;
    const auto display = object.value("displayId").toString().toUInt(&ok);
    if (!ok || !CGDisplayIsActive(display)) return {};
    const auto rect = CGDisplayBounds(display);
    if (rect.origin.x != visible.x || rect.origin.y != visible.y ||
        rect.size.width != visible.width || rect.size.height != visible.height) return {};
    }
#else
    if (validateDisplay) {
    // Rust records physical pixels. Match a currently active monitor at those
    // bounds in the same DPI context, rather than reusing an HMONITOR value.
    const auto previous = SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    const POINT point{static_cast<LONG>(visible.x), static_cast<LONG>(visible.y)};
    const auto monitor = MonitorFromPoint(point, MONITOR_DEFAULTTONULL);
    MONITORINFO info{};
    info.cbSize = sizeof(info);
    const bool active = monitor && GetMonitorInfoW(monitor, &info);
    if (previous) SetThreadDpiAwarenessContext(previous);
    if (!active || info.rcMonitor.left != visible.x || info.rcMonitor.top != visible.y ||
        info.rcMonitor.right - info.rcMonitor.left != visible.width ||
        info.rcMonitor.bottom - info.rcMonitor.top != visible.height) return {};
    }
#endif
    const auto side = object.value("side").toString();
    if (side != "left" && side != "right" && side != "top" && side != "bottom") return {};
    const auto peer = object.value("peer").toString();
    if (!peer.startsWith("sb-") || peer.size() != 39) return {};
    return DdcPointerRoute{visible, peer.toStdString(), side.at(0).toLatin1(), object.value("logicalEdge").toBool()};
#else
    (void)validateDisplay;
    return {};
#endif
}
inline bool ddcMapPrimaryEntry(const std::string &peer, int ax, int ay, int aw, int ah, int &x, int &y,
                               bool recovery = false) {
    const auto route = ddcPointerRoute();
    if (!route || route->peer != peer) return false;
    if (recovery) {
        x = static_cast<int>(route->visible.x + route->visible.width / 2);
        y = static_cast<int>(route->visible.y + route->visible.height / 2);
        return true;
    }
    return deskflow_ddc::primaryEntry({double(ax),double(ay),double(aw),double(ah)}, route->visible,
                                     route->side, x, y);
}
