#import <AudioToolbox/AudioToolbox.h>
#import <CoreAudio/CoreAudio.h>
#import <Foundation/Foundation.h>
#include <dlfcn.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#if defined(__MAC_14_2) && __MAC_OS_X_VERSION_MAX_ALLOWED >= __MAC_14_2
#import <CoreAudio/AudioHardwareTapping.h>
#import <CoreAudio/CATapDescription.h>
#define DDC_HAS_PROCESS_TAP_SDK 1
#else
#define DDC_HAS_PROCESS_TAP_SDK 0
#endif

typedef OSStatus (*ddc_create_process_tap_fn)(id description, AudioObjectID *outTapID);
typedef OSStatus (*ddc_destroy_process_tap_fn)(AudioObjectID inTapID);

typedef void (*ddc_audio_pull_cb)(void *ctx, int16_t *buf, uint32_t sample_count);
typedef void (*ddc_audio_push_cb)(void *ctx, const int16_t *samples, uint32_t sample_count);

static const Float64 DDC_TARGET_SAMPLE_RATE = 48000.0;

static bool ddc_macos_at_least_14_2(void) {
    NSOperatingSystemVersion req = {14, 2, 0};
    return [[NSProcessInfo processInfo] isOperatingSystemAtLeastVersion:req];
}

bool ddc_audio_capture_supported(void) {
#if DDC_HAS_PROCESS_TAP_SDK
    if (ddc_macos_at_least_14_2()
        && NSClassFromString(@"CATapDescription") != Nil
        && dlsym(RTLD_DEFAULT, "AudioHardwareCreateProcessTap") != NULL
        && dlsym(RTLD_DEFAULT, "AudioHardwareDestroyProcessTap") != NULL) {
        return true;
    }
#endif
    return false;
}

// ============================================================================
// Playback (AudioUnit DefaultOutput -> 48 kHz Stereo Int16 Interleaved)
// ============================================================================

typedef struct {
    AudioUnit unit;
    ddc_audio_pull_cb cb;
    void *ctx;
} ddc_playback_handle;

static OSStatus ddc_playback_render(
    void *inRefCon,
    AudioUnitRenderActionFlags *ioActionFlags,
    const AudioTimeStamp *inTimeStamp,
    UInt32 inBusNumber,
    UInt32 inNumberFrames,
    AudioBufferList *ioData
) {
    (void)ioActionFlags;
    (void)inTimeStamp;
    (void)inBusNumber;
    ddc_playback_handle *h = (ddc_playback_handle *)inRefCon;
    if (!h || !ioData || ioData->mNumberBuffers == 0) {
        return noErr;
    }
    AudioBuffer *ab = &ioData->mBuffers[0];
    int16_t *out = (int16_t *)ab->mData;
    uint32_t samples = inNumberFrames * 2;
    if (out && h->cb) {
        h->cb(h->ctx, out, samples);
    } else if (out) {
        memset(out, 0, ab->mDataByteSize);
    }
    return noErr;
}

void *ddc_audio_playback_start(ddc_audio_pull_cb cb, void *ctx) {
    if (!cb) return NULL;
    AudioComponentDescription desc = {0};
    desc.componentType = kAudioUnitType_Output;
    desc.componentSubType = kAudioUnitSubType_DefaultOutput;
    desc.componentManufacturer = kAudioUnitManufacturer_Apple;

    AudioComponent comp = AudioComponentFindNext(NULL, &desc);
    if (!comp) return NULL;

    ddc_playback_handle *h = (ddc_playback_handle *)calloc(1, sizeof(ddc_playback_handle));
    if (!h) return NULL;
    h->cb = cb;
    h->ctx = ctx;

    if (AudioComponentInstanceNew(comp, &h->unit) != noErr) {
        free(h);
        return NULL;
    }

    AudioStreamBasicDescription asbd = {0};
    asbd.mSampleRate = DDC_TARGET_SAMPLE_RATE;
    asbd.mFormatID = kAudioFormatLinearPCM;
    asbd.mFormatFlags = kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked;
    asbd.mFramesPerPacket = 1;
    asbd.mChannelsPerFrame = 2;
    asbd.mBitsPerChannel = 16;
    asbd.mBytesPerFrame = 4;
    asbd.mBytesPerPacket = 4;

    OSStatus st = AudioUnitSetProperty(
        h->unit,
        kAudioUnitProperty_StreamFormat,
        kAudioUnitScope_Input,
        0,
        &asbd,
        sizeof(asbd)
    );
    if (st != noErr) {
        AudioComponentInstanceDispose(h->unit);
        free(h);
        return NULL;
    }

    AURenderCallbackStruct cb_struct = {0};
    cb_struct.inputProc = ddc_playback_render;
    cb_struct.inputProcRefCon = h;
    st = AudioUnitSetProperty(
        h->unit,
        kAudioUnitProperty_SetRenderCallback,
        kAudioUnitScope_Input,
        0,
        &cb_struct,
        sizeof(cb_struct)
    );
    if (st != noErr) {
        AudioComponentInstanceDispose(h->unit);
        free(h);
        return NULL;
    }

    if (AudioUnitInitialize(h->unit) != noErr || AudioOutputUnitStart(h->unit) != noErr) {
        AudioUnitUninitialize(h->unit);
        AudioComponentInstanceDispose(h->unit);
        free(h);
        return NULL;
    }
    return h;
}

void ddc_audio_playback_stop(void *raw) {
    if (!raw) return;
    ddc_playback_handle *h = (ddc_playback_handle *)raw;
    if (h->unit) {
        AudioOutputUnitStop(h->unit);
        AudioUnitUninitialize(h->unit);
        AudioComponentInstanceDispose(h->unit);
        h->unit = NULL;
    }
    free(h);
}

// ============================================================================
// Capture (macOS 14.2+ Core Audio Process Tap excluding self PID)
// ============================================================================

#if DDC_HAS_PROCESS_TAP_SDK
typedef struct {
    AudioObjectID tap_id;
    AudioObjectID agg_device_id;
    AudioDeviceIOProcID io_proc_id;
    Float64 src_rate;
    UInt32 src_channels;
    bool src_non_interleaved;
    double resample_pos;
    float prev_l;
    float prev_r;
    int16_t *scratch;
    size_t scratch_cap;
    ddc_audio_push_cb cb;
    void *ctx;
} ddc_capture_handle;

static inline int16_t ddc_float_to_i16(float v) {
    if (v >= 1.0f) return 32767;
    if (v <= -1.0f) return -32768;
    return (int16_t)lrintf(v * 32767.0f);
}

static OSStatus ddc_capture_io_proc(
    AudioObjectID inDevice,
    const AudioTimeStamp *inNow,
    const AudioBufferList *inInputData,
    const AudioTimeStamp *inInputTime,
    AudioBufferList *outOutputData,
    const AudioTimeStamp *inOutputTime,
    void *inClientData
) {
    (void)inDevice;
    (void)inNow;
    (void)inInputTime;
    (void)outOutputData;
    (void)inOutputTime;
    ddc_capture_handle *h = (ddc_capture_handle *)inClientData;
    if (!h || !h->cb || !inInputData || inInputData->mNumberBuffers == 0) {
        return noErr;
    }

    UInt32 num_frames = 0;
    const float *left_ptr = NULL;
    const float *right_ptr = NULL;
    UInt32 stride = 1;

    if (h->src_non_interleaved && inInputData->mNumberBuffers >= 2) {
        left_ptr = (const float *)inInputData->mBuffers[0].mData;
        right_ptr = (const float *)inInputData->mBuffers[1].mData;
        num_frames = inInputData->mBuffers[0].mDataByteSize / sizeof(float);
        stride = 1;
    } else {
        const AudioBuffer *ab = &inInputData->mBuffers[0];
        UInt32 ch = ab->mNumberChannels > 0 ? ab->mNumberChannels : (h->src_channels > 0 ? h->src_channels : 2);
        const float *data = (const float *)ab->mData;
        if (!data || ch == 0) return noErr;
        num_frames = ab->mDataByteSize / (sizeof(float) * ch);
        left_ptr = data;
        right_ptr = (ch >= 2) ? (data + 1) : data;
        stride = ch;
    }

    if (!left_ptr || !right_ptr || num_frames == 0) {
        return noErr;
    }

    // Fast path: already 48 kHz
    if (fabs(h->src_rate - DDC_TARGET_SAMPLE_RATE) < 1.0) {
        size_t need = (size_t)num_frames * 2;
        if (need > h->scratch_cap) {
            int16_t *grown = (int16_t *)realloc(h->scratch, need * sizeof(int16_t));
            if (!grown) return noErr;
            h->scratch = grown;
            h->scratch_cap = need;
        }
        for (UInt32 i = 0; i < num_frames; i++) {
            h->scratch[i * 2] = ddc_float_to_i16(left_ptr[i * stride]);
            h->scratch[i * 2 + 1] = ddc_float_to_i16(right_ptr[i * stride]);
        }
        h->cb(h->ctx, h->scratch, (uint32_t)need);
        return noErr;
    }

    // Linear resampling from src_rate to 48 kHz
    double step = h->src_rate / DDC_TARGET_SAMPLE_RATE;
    size_t max_out_frames = (size_t)ceil((double)num_frames / step) + 4;
    size_t need = max_out_frames * 2;
    if (need > h->scratch_cap) {
        int16_t *grown = (int16_t *)realloc(h->scratch, need * sizeof(int16_t));
        if (!grown) return noErr;
        h->scratch = grown;
        h->scratch_cap = need;
    }

    size_t out_idx = 0;
    double pos = h->resample_pos;
    while (pos < (double)num_frames && out_idx < max_out_frames) {
        int64_t i0 = (int64_t)floor(pos);
        float frac = (float)(pos - (double)i0);
        float l0 = (i0 < 0) ? h->prev_l : left_ptr[(UInt32)i0 * stride];
        float r0 = (i0 < 0) ? h->prev_r : right_ptr[(UInt32)i0 * stride];
        UInt32 i1 = (i0 + 1 < (int64_t)num_frames) ? (UInt32)(i0 + 1) : (num_frames - 1);
        float l1 = left_ptr[i1 * stride];
        float r1 = right_ptr[i1 * stride];
        h->scratch[out_idx * 2] = ddc_float_to_i16(l0 + (l1 - l0) * frac);
        h->scratch[out_idx * 2 + 1] = ddc_float_to_i16(r0 + (r1 - r0) * frac);
        out_idx++;
        pos += step;
    }
    h->resample_pos = pos - (double)num_frames;
    h->prev_l = left_ptr[(num_frames - 1) * stride];
    h->prev_r = right_ptr[(num_frames - 1) * stride];

    if (out_idx > 0) {
        h->cb(h->ctx, h->scratch, (uint32_t)(out_idx * 2));
    }
    return noErr;
}
#endif

static void ddc_set_err(char *buf, size_t cap, const char *msg) {
    if (!buf || cap == 0 || !msg) return;
    snprintf(buf, cap, "%s", msg);
}

void *ddc_audio_capture_start(ddc_audio_push_cb cb, void *ctx, char *err_buf, size_t err_cap) {
    if (!cb) {
        ddc_set_err(err_buf, err_cap, "missing callback");
        return NULL;
    }
#if DDC_HAS_PROCESS_TAP_SDK
    if (ddc_audio_capture_supported()) {
        @autoreleasepool {
            ddc_create_process_tap_fn create_tap =
                (ddc_create_process_tap_fn)dlsym(RTLD_DEFAULT, "AudioHardwareCreateProcessTap");
            ddc_destroy_process_tap_fn destroy_tap =
                (ddc_destroy_process_tap_fn)dlsym(RTLD_DEFAULT, "AudioHardwareDestroyProcessTap");
            Class tap_cls = NSClassFromString(@"CATapDescription");
            if (!create_tap || !destroy_tap || !tap_cls) {
                ddc_set_err(err_buf, err_cap, "CoreAudio Process Tap symbols unavailable");
                return NULL;
            }

            // Translate self PID to AudioObjectID so we exclude our own playback audio.
            pid_t self_pid = getpid();
            AudioObjectID self_proc_obj = kAudioObjectUnknown;
            AudioObjectPropertyAddress pid_addr = {
                kAudioHardwarePropertyTranslatePIDToProcessObject,
                kAudioObjectPropertyScopeGlobal,
                kAudioObjectPropertyElementMain
            };
            UInt32 out_size = sizeof(self_proc_obj);
            AudioObjectGetPropertyData(
                kAudioObjectSystemObject,
                &pid_addr,
                sizeof(self_pid),
                &self_pid,
                &out_size,
                &self_proc_obj
            );

            NSArray<NSNumber *> *excluded = (self_proc_obj != kAudioObjectUnknown)
                ? @[ @(self_proc_obj) ]
                : @[];

#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wunguarded-availability-new"
            CATapDescription *tap_desc = [[tap_cls alloc] initStereoGlobalTapButExcludeProcesses:excluded];
            tap_desc.muteBehavior = CATapUnmuted;
            tap_desc.privateTap = YES;
            tap_desc.name = @"Deskflow DDC Audio Tap";
#pragma clang diagnostic pop

            AudioObjectID tap_id = kAudioObjectUnknown;
            OSStatus st = create_tap(tap_desc, &tap_id);
            if (st != noErr || tap_id == kAudioObjectUnknown) {
                char msg[128];
                snprintf(msg, sizeof(msg), "AudioHardwareCreateProcessTap failed (%d)", (int)st);
                ddc_set_err(err_buf, err_cap, msg);
                return NULL;
            }

            // Read tap UID to wire into private aggregate device.
            CFStringRef tap_uid_cf = NULL;
            UInt32 uid_size = sizeof(tap_uid_cf);
            AudioObjectPropertyAddress uid_addr = {
                kAudioTapPropertyUID,
                kAudioObjectPropertyScopeGlobal,
                kAudioObjectPropertyElementMain
            };
            st = AudioObjectGetPropertyData(tap_id, &uid_addr, 0, NULL, &uid_size, &tap_uid_cf);
            if (st != noErr || !tap_uid_cf) {
                destroy_tap(tap_id);
                ddc_set_err(err_buf, err_cap, "failed to read process tap UID");
                return NULL;
            }
            NSString *tap_uid = (__bridge_transfer NSString *)tap_uid_cf;

            // Create private aggregate device containing the tap.
            NSString *agg_uid = [NSString stringWithFormat:@"com.deskflow-ddc.audio-tap.%@", [[NSUUID UUID] UUIDString]];
            NSDictionary *agg_desc = @{
                @(kAudioAggregateDeviceNameKey): @"Deskflow DDC Tap Device",
                @(kAudioAggregateDeviceUIDKey): agg_uid,
                @(kAudioAggregateDeviceIsPrivateKey): @YES,
                @(kAudioAggregateDeviceTapAutoStartKey): @YES,
                @(kAudioAggregateDeviceTapListKey): @[
                    @{
                        @(kAudioSubTapUIDKey): tap_uid,
                        @(kAudioSubTapDriftCompensationKey): @YES,
                    }
                ],
            };

            AudioObjectID agg_id = kAudioObjectUnknown;
            st = AudioHardwareCreateAggregateDevice((__bridge CFDictionaryRef)agg_desc, &agg_id);
            if (st != noErr || agg_id == kAudioObjectUnknown) {
                destroy_tap(tap_id);
                char msg[128];
                snprintf(msg, sizeof(msg), "AudioHardwareCreateAggregateDevice failed (%d)", (int)st);
                ddc_set_err(err_buf, err_cap, msg);
                return NULL;
            }

            // Query tap stream format for sample rate / layout.
            AudioStreamBasicDescription tap_fmt = {0};
            UInt32 fmt_size = sizeof(tap_fmt);
            AudioObjectPropertyAddress fmt_addr = {
                kAudioTapPropertyFormat,
                kAudioObjectPropertyScopeGlobal,
                kAudioObjectPropertyElementMain
            };
            if (AudioObjectGetPropertyData(tap_id, &fmt_addr, 0, NULL, &fmt_size, &tap_fmt) != noErr || tap_fmt.mSampleRate <= 0) {
                tap_fmt.mSampleRate = DDC_TARGET_SAMPLE_RATE;
                tap_fmt.mChannelsPerFrame = 2;
                tap_fmt.mFormatFlags = 0;
            }

            ddc_capture_handle *h = (ddc_capture_handle *)calloc(1, sizeof(ddc_capture_handle));
            if (!h) {
                AudioHardwareDestroyAggregateDevice(agg_id);
                destroy_tap(tap_id);
                ddc_set_err(err_buf, err_cap, "out of memory");
                return NULL;
            }
            h->tap_id = tap_id;
            h->agg_device_id = agg_id;
            h->src_rate = tap_fmt.mSampleRate;
            h->src_channels = tap_fmt.mChannelsPerFrame > 0 ? tap_fmt.mChannelsPerFrame : 2;
            h->src_non_interleaved = (tap_fmt.mFormatFlags & kAudioFormatFlagIsNonInterleaved) != 0;
            h->cb = cb;
            h->ctx = ctx;

            st = AudioDeviceCreateIOProcID(agg_id, ddc_capture_io_proc, h, &h->io_proc_id);
            if (st != noErr) {
                AudioHardwareDestroyAggregateDevice(agg_id);
                destroy_tap(tap_id);
                free(h);
                char msg[128];
                snprintf(msg, sizeof(msg), "AudioDeviceCreateIOProcID failed (%d)", (int)st);
                ddc_set_err(err_buf, err_cap, msg);
                return NULL;
            }

            st = AudioDeviceStart(agg_id, h->io_proc_id);
            if (st != noErr) {
                AudioDeviceDestroyIOProcID(agg_id, h->io_proc_id);
                AudioHardwareDestroyAggregateDevice(agg_id);
                destroy_tap(tap_id);
                free(h);
                char msg[128];
                snprintf(msg, sizeof(msg), "AudioDeviceStart failed (%d)", (int)st);
                ddc_set_err(err_buf, err_cap, msg);
                return NULL;
            }
            return h;
        }
    }
#endif
    ddc_set_err(err_buf, err_cap, "requires macOS 14.2 or later");
    return NULL;
}

void ddc_audio_capture_stop(void *raw) {
#if DDC_HAS_PROCESS_TAP_SDK
    if (!raw) return;
    ddc_capture_handle *h = (ddc_capture_handle *)raw;
    if (h->agg_device_id != kAudioObjectUnknown && h->io_proc_id) {
        AudioDeviceStop(h->agg_device_id, h->io_proc_id);
        AudioDeviceDestroyIOProcID(h->agg_device_id, h->io_proc_id);
        h->io_proc_id = NULL;
    }
    if (h->agg_device_id != kAudioObjectUnknown) {
        AudioHardwareDestroyAggregateDevice(h->agg_device_id);
        h->agg_device_id = kAudioObjectUnknown;
    }
    if (h->tap_id != kAudioObjectUnknown) {
        ddc_destroy_process_tap_fn destroy_tap =
            (ddc_destroy_process_tap_fn)dlsym(RTLD_DEFAULT, "AudioHardwareDestroyProcessTap");
        if (destroy_tap) {
            destroy_tap(h->tap_id);
        }
        h->tap_id = kAudioObjectUnknown;
    }
    free(h->scratch);
    free(h);
#else
    (void)raw;
#endif
}
