// SPDX-License-Identifier: MIT
// Receiver input geometry uses the existing Deskflow screen-info protocol.
// This file changes neither the OS display configuration nor the wire format.
#pragma once
#include <ApplicationServices/ApplicationServices.h>
#include <QFile>
#include <QJsonDocument>
#include <QJsonObject>
#include <array>
#include <cmath>
#include <cstdint>

inline std::array<int32_t, 4> ddcReceiverShape(int32_t x, int32_t y, int32_t w, int32_t h) {
    const std::array<int32_t, 4> full{x, y, w, h};
    const auto path = qgetenv("DESKFLOW_DDC_RECEIVER_ROUTE");
    if (path.isEmpty()) return full;
    QFile file(QString::fromUtf8(path));
    if (!file.open(QIODevice::ReadOnly) || file.size() > 2048) return full;
    const auto object = QJsonDocument::fromJson(file.readAll()).object();
    if (object.value("schema").toInt() != 1 || !object.value("enabled").toBool()) return full;
    bool ok = false;
    const auto display = object.value("displayId").toString().toUInt(&ok);
    if (!ok || !CGDisplayIsActive(display)) return full;
    const auto rect = CGDisplayBounds(display);
    const auto saved = object.value("bounds").toObject();
    if (rect.origin.x != saved.value("x").toDouble() || rect.origin.y != saved.value("y").toDouble()
        || rect.size.width != saved.value("width").toDouble() || rect.size.height != saved.value("height").toDouble()
        || !std::isfinite(rect.origin.x) || !std::isfinite(rect.origin.y)
        || !std::isfinite(rect.size.width) || !std::isfinite(rect.size.height)
        || rect.size.width < 3 || rect.size.height < 3
        || rect.origin.x < x || rect.origin.y < y
        || rect.origin.x + rect.size.width > double(x) + w
        || rect.origin.y + rect.size.height > double(y) + h) return full;
    return {static_cast<int32_t>(rect.origin.x), static_cast<int32_t>(rect.origin.y),
            static_cast<int32_t>(rect.size.width), static_cast<int32_t>(rect.size.height)};
}
