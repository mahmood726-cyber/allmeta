/* C forms of four small routines of LAPACK 3.12.0 (dlamch.f, dlartg.f90, dlassq.f90) and
 * reference BLAS 3.12.0 (dnrm2.f90), which have no C translation in the pinned sources.
 * Written from the Fortran for allmeta; modified BSD licence of LAPACK. */
#define sqrt __builtin_sqrt
#define fabs __builtin_fabs
#define TSML 0x1p-511
#define TBIG 0x1p486
#define SSML 0x1p537
#define SBIG 0x1p-538
#define SAFMIN 0x1p-1022
#define SAFMAX 0x1p1022
#define HUGE_ 0x1.fffffffffffffp1023
static double sign(double a, double b) { return __builtin_copysign(a, b); }

double dlamch_(char *cmach) {
  switch (*cmach & ~32) {
    case 'E': return 0x1p-53;
    case 'S': return SAFMIN;
    case 'B': return 2.0;
    case 'P': return 0x1p-52;
    case 'N': return 53.0;
    case 'R': return 1.0;
    case 'M': return -1021.0;
    case 'U': return SAFMIN;
    case 'L': return 1024.0;
    case 'O': return HUGE_;
    default: return 0.0;
  }
}

static int accumulate(int n, const double *x, int incx, double *big, double *med, double *sml) {
  int notbig = 1;
  long ix = incx < 0 ? -(long)(n - 1) * incx : 0;
  for (int i = 0; i < n; i++, ix += incx) {
    double ax = fabs(x[ix]);
    if (ax > TBIG) { *big += (ax * SBIG) * (ax * SBIG); notbig = 0; }
    else if (ax < TSML) { if (notbig) *sml += (ax * SSML) * (ax * SSML); }
    else *med += ax * ax;
  }
  return notbig;
}
static void combine(double big, double med, double sml, double *scl, double *sumsq) {
  if (big > 0) {
    if (med > 0 || med != med) big += (med * SBIG) * SBIG;
    *scl = 1 / SBIG; *sumsq = big;
  } else if (sml > 0) {
    if (med > 0 || med != med) {
      double lo, hi, r;
      med = sqrt(med); sml = sqrt(sml) / SSML;
      if (sml > med) { lo = med; hi = sml; } else { lo = sml; hi = med; }
      r = lo / hi; *scl = 1; *sumsq = hi * hi * (1 + r * r);
    } else { *scl = 1 / SSML; *sumsq = sml; }
  } else { *scl = 1; *sumsq = med; }
}
double dnrm2_(int *n, double *x, int *incx) {
  double big = 0, med = 0, sml = 0, scl, sumsq;
  if (*n <= 0) return 0;
  accumulate(*n, x, *incx, &big, &med, &sml);
  combine(big, med, sml, &scl, &sumsq);
  return scl * sqrt(sumsq);
}
void dlassq_(int *n, double *x, int *incx, double *scale, double *sumsq) {
  double big = 0, med = 0, sml = 0, ax;
  int notbig;
  if (*scale != *scale || *sumsq != *sumsq) return;
  if (*sumsq == 0) *scale = 1;
  if (*scale == 0) { *scale = 1; *sumsq = 0; }
  if (*n <= 0) return;
  notbig = accumulate(*n, x, *incx, &big, &med, &sml);
  if (*sumsq > 0) {
    ax = *scale * sqrt(*sumsq);
    if (ax > TBIG) {
      if (*scale > 1) { *scale *= SBIG; big += *scale * (*scale * *sumsq); }
      else big += *scale * (*scale * (SBIG * (SBIG * *sumsq)));
    } else if (ax < TSML) {
      if (notbig) {
        if (*scale < 1) { *scale *= SSML; sml += *scale * (*scale * *sumsq); }
        else sml += *scale * (*scale * (SSML * (SSML * *sumsq)));
      }
    } else med += *scale * (*scale * *sumsq);
  }
  combine(big, med, sml, scale, sumsq);
}
void dlartg_(double *f, double *g, double *c, double *s, double *r) {
  double f1 = fabs(*f), g1 = fabs(*g), d, ff = *f, gg = *g;
  double rtmin = sqrt(SAFMIN), rtmax = sqrt(SAFMAX / 2);
  if (gg == 0) { *c = 1; *s = 0; *r = ff; }
  else if (ff == 0) { *c = 0; *s = sign(1, gg); *r = g1; }
  else if (f1 > rtmin && f1 < rtmax && g1 > rtmin && g1 < rtmax) {
    d = sqrt(ff * ff + gg * gg);
    *c = f1 / d; *r = sign(d, ff); *s = gg / *r;
  } else {
    double u = f1 > g1 ? f1 : g1, fs, gs;
    if (u < SAFMIN) u = SAFMIN;
    if (u > SAFMAX) u = SAFMAX;
    fs = ff / u; gs = gg / u;
    d = sqrt(fs * fs + gs * gs);
    *c = fabs(fs) / d; *r = sign(d, ff); *s = gs / *r; *r *= u;
  }
}

int lsame_(char *a, char *b) { return (*a & ~32) == (*b & ~32); }

/* Error reports leave the module: the loader throws. */
__attribute__((import_module("env"), import_name("xerbla"))) void report(const char *name, int info);
int xerbla_(char *name, int *info, int length) { report(name, *info); return 0; }

void *memset(void *p, int v, unsigned long n) { char *d = p; while (n--) *d++ = (char)v; return p; }
void *memcpy(void *p, const void *q, unsigned long n) { char *d = p; const char *s = q; while (n--) *d++ = *s++; return p; }
int memcmp(const void *p, const void *q, unsigned long n) {
  const unsigned char *a = p, *b = q;
  for (; n--; a++, b++) if (*a != *b) return *a - *b;
  return 0;
}
