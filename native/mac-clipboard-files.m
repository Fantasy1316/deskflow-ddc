#import <AppKit/AppKit.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

int64_t deskflow_ddc_clipboard_change_count(void) {
    @autoreleasepool {
        NSPasteboard *pb = [NSPasteboard generalPasteboard];
        return (int64_t)[pb changeCount];
    }
}

char *deskflow_ddc_clipboard_read_files_json(int64_t *out_change_count) {
    @autoreleasepool {
        NSPasteboard *pb = [NSPasteboard generalPasteboard];
        if (out_change_count) {
            *out_change_count = (int64_t)[pb changeCount];
        }
        NSDictionary *options = @{NSPasteboardURLReadingFileURLsOnlyKey: @YES};
        NSArray<NSURL *> *urls = [pb readObjectsForClasses:@[NSURL.class] options:options];
        NSMutableArray<NSString *> *paths = [NSMutableArray array];
        if (urls.count > 0 && urls.count <= 1024) {
            for (NSURL *url in urls) {
                if (!url.isFileURL) continue;
                NSURL *resolved = url.filePathURL ?: url;
                NSString *path = resolved.path;
                if (path && path.isAbsolutePath) {
                    [paths addObject:path];
                }
            }
        }
        NSData *data = [NSJSONSerialization dataWithJSONObject:paths options:0 error:nil];
        if (!data) return NULL;
        NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        if (!json) return NULL;
        const char *utf8 = json.UTF8String;
        return utf8 ? strdup(utf8) : NULL;
    }
}

int64_t deskflow_ddc_clipboard_write_files_json(const char *paths_json) {
    if (!paths_json) return -1;
    @autoreleasepool {
        NSData *data = [NSData dataWithBytes:paths_json length:strlen(paths_json)];
        id decoded = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
        if (![decoded isKindOfClass:[NSArray class]]) return -1;
        NSArray *items = (NSArray *)decoded;
        if (items.count == 0 || items.count > 1024) return -1;
        NSMutableArray<NSURL *> *urls = [NSMutableArray arrayWithCapacity:items.count];
        for (id item in items) {
            if (![item isKindOfClass:[NSString class]]) return -1;
            NSString *path = (NSString *)item;
            if (!path.isAbsolutePath) return -1;
            NSURL *url = [NSURL fileURLWithPath:path];
            if (!url) return -1;
            [urls addObject:url];
        }
        NSPasteboard *pb = [NSPasteboard generalPasteboard];
        [pb clearContents];
        if (![pb writeObjects:urls]) {
            return -1;
        }
        return (int64_t)[pb changeCount];
    }
}

void deskflow_ddc_clipboard_free_string(char *ptr) {
    if (ptr) free(ptr);
}
