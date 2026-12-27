// Shifts the wall clock of a process by CLOCK_OFFSET seconds (macOS, via DYLD_INSERT_LIBRARIES).
#include <stdlib.h>
#include <time.h>

static long offset;

__attribute__((constructor)) static void init(void) {
  offset = atol(getenv("CLOCK_OFFSET"));
}

static int shifted(clockid_t id, struct timespec *t) {
  int res = clock_gettime(id, t);
  if (id == CLOCK_REALTIME) t->tv_sec += offset;
  return res;
}

__attribute__((used, section("__DATA,__interpose"))) static const void *hook[] = {
    shifted, clock_gettime};
