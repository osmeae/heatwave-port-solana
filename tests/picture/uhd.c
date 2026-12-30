// Asks Mesa's Intel compiler (iris, Gen9.5 = UHD 630, PCI id 3E9B) what it makes of a pair of GLSL ES 3.00 shaders. There is no such chip here: the kernel
// interface is answered by the functions below. usage: isa VERT FRAG [VERT FRAG ...]  (INTEL_DEBUG=fs prints the counts)
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <stdarg.h>
#include <dlfcn.h>
#include <errno.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/ioctl.h>
#include <sys/syscall.h>
#include <drm/drm.h>
#include <drm/i915_drm.h>
static uint64_t next_off = 1 << 20, sizes[1 << 16], offs[1 << 16]; static uint32_t next_h = 1; static int verbose;
typedef struct { int version_major, version_minor, version_patchlevel, name_len; char *name; int date_len; char *date; int desc_len; char *desc; } drmVersion;
drmVersion *drmGetVersion(int fd) { drmVersion *v = calloc(1, sizeof *v); v->version_major = 1; v->version_minor = 6; v->name = strdup("i915"); v->name_len = 4; v->date = strdup("20230929"); v->date_len = 8; v->desc = strdup("Intel Graphics"); v->desc_len = 14; return v; }
void drmFreeVersion(drmVersion *v) { free(v); }
typedef struct { uint16_t vendor_id, device_id, subvendor_id, subdevice_id; uint8_t revision_id; } pciDev; typedef struct { uint16_t domain; uint8_t bus, dev, func; } pciBus;
typedef struct { char **nodes; int available_nodes; int bustype; union { pciBus *pci; } businfo; union { pciDev *pci; } deviceinfo; } drmDevice;
int drmGetDevice2(int fd, uint32_t flags, drmDevice **out) { drmDevice *d = calloc(1, sizeof *d); d->nodes = calloc(3, sizeof(char *)); d->nodes[0] = strdup("/dev/dri/card0"); d->nodes[1] = strdup(""); d->nodes[2] = strdup("/dev/dri/renderD128"); d->available_nodes = 5; d->bustype = 0; d->businfo.pci = calloc(1, sizeof(pciBus)); d->businfo.pci->dev = 2; d->deviceinfo.pci = calloc(1, sizeof(pciDev)); d->deviceinfo.pci->vendor_id = 0x8086; d->deviceinfo.pci->device_id = 0x3E9B; *out = d; return 0; }
int drmGetDevice(int fd, drmDevice **out) { return drmGetDevice2(fd, 0, out); }
void drmFreeDevice(drmDevice **d) { *d = NULL; }
int drmGetNodeTypeFromFd(int fd) { return 2; }
int drmGetCap(int fd, uint64_t c, uint64_t *v) { *v = c == DRM_CAP_PRIME ? 3 : 1; return 0; }
static int real_ioctl(int fd, unsigned long r, void *a) { return syscall(SYS_ioctl, fd, r, a); }
int ioctl(int fd, unsigned long r, ...) {
  va_list ap; va_start(ap, r); void *a = va_arg(ap, void *); va_end(ap); if (_IOC_TYPE(r) != 'd') return real_ioctl(fd, r, a); unsigned nr = _IOC_NR(r); if (verbose) fprintf(stderr, "ioctl %#x\n", nr);
  if (nr >= DRM_COMMAND_BASE && nr < 0xa0) switch (nr - DRM_COMMAND_BASE) {
    case DRM_I915_GETPARAM: { drm_i915_getparam_t *g = a; int v = 1; switch (g->param) { case I915_PARAM_CHIPSET_ID: v = 0x3E9B; break; case I915_PARAM_REVISION: v = 0; break; case I915_PARAM_CS_TIMESTAMP_FREQUENCY: v = 12000000; break; case I915_PARAM_HAS_ALIASING_PPGTT: v = 3; break; case I915_PARAM_SUBSLICE_TOTAL: v = 3; break; case I915_PARAM_EU_TOTAL: v = 24; break; case I915_PARAM_SLICE_MASK: v = 1; break; case I915_PARAM_SUBSLICE_MASK: v = 7; break; case I915_PARAM_MMAP_GTT_VERSION: v = 4; break; case I915_PARAM_MMAP_VERSION: v = 1; break; case I915_PARAM_NUM_FENCES_AVAIL: v = 32; break; case I915_PARAM_HAS_CONTEXT_ISOLATION: v = 0xff; break; case I915_PARAM_CMD_PARSER_VERSION: v = 10; break; case I915_PARAM_HAS_GPU_RESET: v = 2; break; case I915_PARAM_HAS_SCHEDULER: v = 7; break; default: break; } *g->value = v; return 0; }
    case DRM_I915_GEM_CREATE: { struct drm_i915_gem_create *c = a; c->size = (c->size + 4095) & ~4095ull; c->handle = next_h; sizes[next_h] = c->size; offs[next_h] = next_off; next_off += (c->size + 0xffff) & ~0xffffull; next_h++; return 0; }
    case DRM_I915_GEM_CREATE_EXT: { struct drm_i915_gem_create_ext *c = a; c->size = (c->size + 4095) & ~4095ull; c->handle = next_h; sizes[next_h] = c->size; offs[next_h] = next_off; next_off += (c->size + 0xffff) & ~0xffffull; next_h++; return 0; }
    case DRM_I915_GEM_MMAP: { struct drm_i915_gem_mmap *m = a; void *p = mmap(0, m->size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, offs[m->handle] + m->offset); if (p == MAP_FAILED) return -1; m->addr_ptr = (uintptr_t)p; return 0; }
    case DRM_I915_GEM_MMAP_GTT: { struct drm_i915_gem_mmap_offset *m = a; m->offset = offs[m->handle]; return 0; }
    case DRM_I915_GEM_CONTEXT_CREATE: { ((struct drm_i915_gem_context_create *)a)->ctx_id = next_h++; return 0; }
    case DRM_I915_GEM_CONTEXT_GETPARAM: { struct drm_i915_gem_context_param *p = a; p->value = p->param == I915_CONTEXT_PARAM_GTT_SIZE ? 1ull << 48 : 0; return 0; }
    case DRM_I915_GEM_GET_APERTURE: { struct drm_i915_gem_get_aperture *g = a; g->aper_size = g->aper_available_size = 4ull << 30; return 0; }
    case DRM_I915_QUERY: { errno = EINVAL; return -1; }
    default: return 0;
  }
  if (nr == _IOC_NR(DRM_IOCTL_SYNCOBJ_CREATE)) { ((struct drm_syncobj_create *)a)->handle = next_h++; return 0; }
  if (nr == _IOC_NR(DRM_IOCTL_GET_CAP)) { ((struct drm_get_cap *)a)->value = 1; return 0; }
  return 0;
}
static char *slurp(const char *f) { FILE *h = fopen(f, "rb"); if (!h) { perror(f); exit(2); } fseek(h, 0, SEEK_END); long n = ftell(h); rewind(h); char *b = malloc(n + 1); if (fread(b, 1, n, h) != (size_t)n) exit(2); b[n] = 0; fclose(h); return b; }
int main(int argc, char **argv) {
  verbose = !!getenv("ISA_V"); int fd = memfd_create("gpu", 0); if (ftruncate(fd, 1ull << 40)) perror("ftruncate");
  void *L = dlopen("libgallium-25.2.8-0ubuntu0.24.04.5.so", RTLD_NOW | RTLD_GLOBAL); if (!L) { puts(dlerror()); return 1; }
  void *(*mkscreen)(int, int, const void **, int, const void ***, _Bool, _Bool, void *) = dlsym(L, "driCreateNewScreen3"); void *(*mkctx)(void *, int, const void *, void *, unsigned, const uint32_t *, unsigned *, void *) = dlsym(L, "driCreateContextAttribs"); int (*bind)(void *, void *, void *) = dlsym(L, "driBindContext"); void *(*gpa)(const char *) = dlsym(L, "_mesa_glapi_get_proc_address");
  const void *ext[1] = { NULL }; const void **cfg = NULL; void *scr = mkscreen(0, fd, ext, 0, &cfg, 0, 1, NULL); fprintf(stderr, "screen %p\n", scr); if (!scr) return 1;
  uint32_t at[4] = { 0, 3, 1, 0 }; unsigned err = 0; void *ctx = mkctx(scr, 4, cfg ? cfg[0] : NULL, NULL, 2, at, &err, NULL); fprintf(stderr, "context %p err %u\n", ctx, err); if (!ctx) return 1; fprintf(stderr, "bind %d\n", bind(ctx, NULL, NULL));
#define F(r, n, ...) r (*n)(__VA_ARGS__) = gpa(#n)
  F(const unsigned char *, glGetString, unsigned); F(unsigned, glCreateShader, unsigned); F(void, glShaderSource, unsigned, int, const char **, const int *); F(void, glCompileShader, unsigned); F(void, glGetShaderiv, unsigned, unsigned, int *); F(void, glGetShaderInfoLog, unsigned, int, int *, char *); F(unsigned, glCreateProgram, void); F(void, glAttachShader, unsigned, unsigned); F(void, glLinkProgram, unsigned); F(void, glGetProgramiv, unsigned, unsigned, int *); F(void, glGetProgramInfoLog, unsigned, int, int *, char *); F(void, glFinish, void);
  fprintf(stderr, "GL: %s\n", glGetString(0x1F01));
  for (int i = 1; i + 1 < argc; i += 2) {
    fprintf(stderr, "### %s\n", argv[i + 1]); unsigned p = glCreateProgram(); for (int k = 0; k < 2; k++) { unsigned s = glCreateShader(k ? 0x8B30 : 0x8B31); const char *t = slurp(argv[i + k]); glShaderSource(s, 1, &t, NULL); glCompileShader(s); int ok = 0; glGetShaderiv(s, 0x8B81, &ok); if (!ok) { char log[2000]; glGetShaderInfoLog(s, 2000, NULL, log); fprintf(stderr, "COMPILE %s\n", log); } glAttachShader(p, s); }
    glLinkProgram(p); int ok = 0; glGetProgramiv(p, 0x8B82, &ok); if (!ok) { char log[2000]; glGetProgramInfoLog(p, 2000, NULL, log); fprintf(stderr, "LINK %s\n", log); } glFinish(); usleep(3000); fflush(stderr);
  }
  usleep(200000); _exit(0);
}
