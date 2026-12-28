/* compat.c - implementations for compat.h (web build only). */
#include "compat.h"
#include <errno.h>
#include <stdlib.h>
#include <fcntl.h>
#include <string.h>
#include <time.h>
#include <sys/stat.h>
#include <unistd.h>

/* mkstemp: replace the trailing XXXXXX with letters and digits and create the file exclusively, retrying on a clash. */
int mkstemp(char *tmpl) {
    static const char chars[] = "abcdefghijklmnopqrstuvwxyz0123456789";
    static unsigned long counter;
    size_t n = strlen(tmpl);
    if (n < 6 || strcmp(tmpl + n - 6, "XXXXXX") != 0) { errno = EINVAL; return -1; }
    for (int attempt = 0; attempt < 1000; attempt++) {
        unsigned long v = (unsigned long)time(NULL) * 2654435761UL + (++counter) * 40503UL + (unsigned long)attempt;
        for (int i = 0; i < 6; i++) { tmpl[n - 6 + i] = chars[v % (sizeof chars - 1)]; v /= (sizeof chars - 1); v += (unsigned long)i * 7; }
        int fd = open(tmpl, O_RDWR | O_CREAT | O_EXCL, 0600);
        if (fd >= 0) return fd;
        if (errno != EEXIST) return -1;
    }
    errno = EEXIST;
    return -1;
}

/* See compat.h: WASI has no file modes and the in-browser file system is in memory, so these succeed without effect. */
int mg_fchmod(int fd, mode_t mode) { (void)fd; (void)mode; return 0; }
int mg_fsync(int fd) { (void)fd; return 0; }

/* Working directory. A WASI program always starts in "/", but a shell has a current directory. Before main() runs, move into
 * $MG_CWD when the page (or the test wrapper) sets it, so `minigit` behaves as if it were started from that directory. */
__attribute__((constructor)) static void mg_start_in_cwd(void) {
    const char *dir = getenv("MG_CWD");
    if (dir && *dir) (void)chdir(dir);
}
