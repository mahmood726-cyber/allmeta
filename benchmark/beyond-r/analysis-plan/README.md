# "Plan my analysis" against R

The page Analyse my data proposes an analysis plan, the reader changes it, and the page runs what is ticked. Every number it shows has an R expression in the script it writes. The folders hold the data and what R printed for each kind of data:

| Folder | Data | R packages | Runs | Numbers compared |
|---|---|---|---|---|
| `pairwise` | two groups, one group, correlations, effects with SE or limits | metafor | 42 | 7675 |
| `dta` | diagnostic accuracy | mada, metafor, lme4 | see folder | 6872 |
| `network` | networks of treatments | netmeta, metafor | 36 | 5308 |
| `dose` | dose-response | metafor, mixmeta | 23 | 2338 |

All agree within the tolerance written in each test (1e-5 relative for most; wider for likelihoods that are flat: selection model 1e-3 to 5e-3, exact diagnostic model up to 1e-2 when a variance is at its limit).

R 4.5 ran as WebR in this check, not as a desktop installation.

## What this does not show

- Agreement with R shows that the arithmetic is the same. It does not show that a method suits a question, or that the proposal is the best plan; the rules are conventions (Cochrane's interval rule, ten studies per characteristic and for asymmetry tests) and each is shown with its reason so it can be overruled.
- The proposal uses the kind of data, the number of studies, the columns and empty cells. It cannot know the question, the outcome chosen, the risk of bias or which studies were left out.
- "Changed before results were shown" is the page's own record. It cannot know that somebody ran the data elsewhere first, and it is not a registration.

## How others do it (read December 2026)

Among the tools looked at, none described a plan that is made from the data, can be edited, and keeps a record of what was changed before and after results: MetaProc (metaproc.app; the user writes the plan and picks a template), MetaLLMReporter (arXiv 2509.09845; runs its analyses automatically, no editing step described), JASP and Metapsy online (the user chooses options). This is a reading of their pages and papers, not a test of the software.
