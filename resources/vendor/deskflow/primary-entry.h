// SPDX-License-Identifier: MIT
// Pure geometry shared by the pinned engine patch and its device-free tests.
#pragma once
#include <algorithm>
#include <cmath>

namespace deskflow_ddc {
struct Rect { double x, y, width, height; };
inline bool valid(const Rect &r) {
    return std::isfinite(r.x) && std::isfinite(r.y) && std::isfinite(r.width)
        && std::isfinite(r.height) && r.width > 2 && r.height > 2;
}
inline bool contains(const Rect &r, double x, double y) {
    return x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;
}
// Cross the visible primary panel directly. No warp across its invisible
// aggregate desktop is needed, so Quartz hardware deltas stay physical.
inline bool logicalCross(const Rect &visible, char side, int previousX, int previousY,
                         int x, int y, double &fraction) {
    if (!valid(visible) || !contains(visible, previousX, previousY)) return false;
    const bool horizontal = side == 'l' || side == 'r';
    const bool forward = side == 'l' || side == 't';
    if (!horizontal && side != 't' && side != 'b') return false;
    const double start = horizontal ? previousX : previousY;
    const double end = horizontal ? x : y;
    const double origin = horizontal ? visible.x : visible.y;
    const double size = horizontal ? visible.width : visible.height;
    const double edge = forward ? origin + size - 2 : origin + 1;
    if (forward ? (end <= start || end < edge) : (end >= start || end > edge)) return false;
    const double t = std::clamp((edge - start) / (end - start), 0.0, 1.0);
    const double lo = horizontal ? visible.y : visible.x;
    const double length = horizontal ? visible.height : visible.width;
    const double cross = horizontal ? previousY + t * (y - previousY) : previousX + t * (x - previousX);
    if (cross < lo || cross >= lo + length) return false;
    fraction = std::clamp((cross - lo) / (length - 1), 0.0, 1.0);
    return true;
}
inline bool clientEntry(const Rect &target, char side, double fraction, int &x, int &y,
                        double overshoot = 0) {
    if (!valid(target) || target.width < 4 || target.height < 4 || !std::isfinite(fraction) ||
        fraction < 0 || fraction > 1 || !std::isfinite(overshoot) || overshoot < 0) return false;
    const double inset = 2;
    double px = target.x + fraction * (target.width - 1);
    double py = target.y + fraction * (target.height - 1);
    switch (side) {
    case 'l': px = target.x + inset + overshoot; break;
    case 'r': px = target.x + target.width - inset - overshoot; break;
    case 't': py = target.y + inset + overshoot; break;
    case 'b': py = target.y + target.height - inset - overshoot; break;
    default: return false;
    }
    x = static_cast<int>(std::lround(std::clamp(px, target.x + inset, target.x + target.width - inset)));
    y = static_cast<int>(std::lround(std::clamp(py, target.y + inset, target.y + target.height - inset)));
    return true;
}
// side is the primary's side relative to the peer: left/right/top/bottom.
inline bool primaryEntry(const Rect &all, const Rect &visible, const char side,
                         int &x, int &y) {
    if (!valid(all) || !valid(visible) || contains(visible, x, y)
        || visible.x < all.x || visible.y < all.y
        || visible.x + visible.width > all.x + all.width
        || visible.y + visible.height > all.y + all.height) return false;
    const double inset = 2;
    const bool horizontal = side == 'l' || side == 'r';
    const double fraction = horizontal
        ? (y - all.y) / (all.height - 1) : (x - all.x) / (all.width - 1);
    double px = visible.x + std::clamp(fraction, 0.0, 1.0) * (visible.width - 1);
    double py = visible.y + std::clamp(fraction, 0.0, 1.0) * (visible.height - 1);
    switch (side) {
    case 'l': px = visible.x + visible.width - inset - std::max(0.0, all.x + all.width - 1 - x); break;
    case 'r': px = visible.x + inset + std::max(0.0, x - all.x); break;
    case 't': py = visible.y + visible.height - inset - std::max(0.0, all.y + all.height - 1 - y); break;
    case 'b': py = visible.y + inset + std::max(0.0, y - all.y); break;
    default: return false;
    }
    x = static_cast<int>(std::lround(std::clamp(px, visible.x + inset, visible.x + visible.width - inset)));
    y = static_cast<int>(std::lround(std::clamp(py, visible.y + inset, visible.y + visible.height - inset)));
    return true;
}
}
