/* compat.h - the few POSIX calls the WebAssembly (WASI) C library does not provide or cannot honour. Force-included by the
 * web build only (`-include web/wasm/compat.h`); the minigit sources themselves are not changed. */
#ifndef MINIGIT_WASM_COMPAT_H
#define MINIGIT_WASM_COMPAT_H
#include <sys/types.h>

int mkstemp(char *tmpl);          /* missing from WASI */
int mg_fchmod(int fd, mode_t mode);
int mg_fsync(int fd);

/* WASI has no file modes, and the in-browser file system lives in memory, so there is nothing to change or flush. minigit
 * calls these for durability and to make objects read-only; here they succeed without effect. The demo page says so. */
#define fchmod mg_fchmod
#define fsync mg_fsync
#endif
