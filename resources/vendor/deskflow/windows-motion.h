// SPDX-License-Identifier: MIT
// Preserve the capture time across the Windows hook/main-thread queue. A warp
// changes the absolute-position baseline; older motion cannot use that baseline.
#pragma once
#include <cstdint>

namespace deskflow_ddc {
inline std::uint64_t packMotionX(std::int32_t x, std::uint32_t time) {
    return (std::uint64_t(time) << 32) | std::uint32_t(x);
}
inline std::int32_t motionX(std::uint64_t packed) {
    return static_cast<std::int32_t>(static_cast<std::uint32_t>(packed));
}
inline std::uint32_t motionTime(std::uint64_t packed) {
    return static_cast<std::uint32_t>(packed >> 32);
}
inline bool capturedBeforeWarp(std::uint32_t time, std::uint32_t warpTime) {
    // Windows input times and GetTickCount share the wrapping millisecond clock.
    // Equal ticks are ambiguous and cannot safely use the post-warp baseline.
    return static_cast<std::int32_t>(time - warpTime) <= 0;
}
}
