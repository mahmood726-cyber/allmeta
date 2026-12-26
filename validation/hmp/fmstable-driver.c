/* Runs the C code of the CRAN package FMStable (which harmonicmeanp::p.hmp and pLandau call) outside R. Not shipped.
 * Get FMStable.c from the CRAN sources, put an empty-ish R.h beside it (declaring R_alloc), then
 *   gcc -O2 -I. fmstable-driver.c FMStable.c -lm -o fm && ./fm
 * Prints: L, HMP, p = pEstable(1/HMP, setParam(1, location = log(L) + 0.874..., logscale = log(pi/2), pm = 0), upper). */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
char *R_alloc(size_t n, int s) { return malloc(n * (size_t)s); }
void RtailsMSS(double *, double *, double *, double *, double *, double *, double *, double *, double *, double *, double *, double *, double *);
void RtailslogMSS(double *, double *, double *, double *, double *, double *, double *, double *, double *, double *, double *, double *, double *);
int main(void) {
  double L[] = {2, 3, 5, 10, 20, 100, 1000, 6524432}, h[] = {0.9, 0.5, 0.3, 0.1, 0.05, 0.01, 0.001, 1e-6, 1e-12};
  printf("[");
  for (int i = 0; i < 8; i++) for (int j = 0; j < 9; j++) {
    double a = 1, om = 0, tm = 1, n = 1, x = 1 / h[j], d, ld, F, lF, c, lc, ls = log(M_PI / 2);
    double loc = log(L[i]) + 1 - 0.57721566490153286061 - log(2 / M_PI);
    RtailsMSS(&a, &om, &tm, &loc, &ls, &n, &x, &d, &ld, &F, &lF, &c, &lc);
    printf("%s[%.0f,%g,%.15g]", i + j ? "," : "", L[i], h[j], c);
  }
  printf("]\n"); return 0;
}
