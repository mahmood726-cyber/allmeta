# R 4.6.0 metafor 5.2.1 lme4 2.0.1 BiasedUrn 2.0.12 
| data | studies | model | both fit | largest difference: log OR | SE | tau² | above 1e-3 | no fit in R | no fit here | R warnings | time in R, s | time here, s | studies whose removal changes the conclusion: here | in R |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| hine1989 | 6 | UM.FS | 7 / 7 | 2.7e-9 | 4.7e-10 | 1.2e-24 | 0 | 0 | 0 | 0 | 6 | 0.1 | 5 6 | 5 6 |
| egger2001 | 16 | UM.FS | 17 / 17 | 4.2e-4 | 7.6e-5 | 2.4e-4 | 0 | 0 | 0 | 12 | 72 | 0.7 | none | none |
| li2007 | 22 | UM.FS | 23 / 23 | 2.5e-3 | 2.1e-4 | 7.8e-4 | 2 | 0 | 0 | 0 | 143 | 1.0 | none | none |
| nissen2007_mi | 42 | UM.FS | 43 / 43 | 3.6e-9 | 6.4e-10 | 6.9e-17 | 0 | 0 | 0 | 43 | 151 | 2.4 | 8 41 42 | 8 41 42 |
| hine1989 | 6 | CM.AL | 7 / 7 | 5.7e-10 | 7.5e-11 | 3.1e-25 | 0 | 0 | 0 | 0 | 2 | 0.0 | 1 3 5 6 | 1 3 5 6 |
| egger2001 | 16 | CM.AL | 17 / 17 | 1.3e-5 | 2.9e-6 | 9.3e-6 | 0 | 0 | 0 | 0 | 6 | 0.4 | none | none |
| li2007 | 22 | CM.AL | 23 / 23 | 7.5e-6 | 1.7e-6 | 5.3e-6 | 0 | 0 | 0 | 0 | 8 | 0.5 | none | none |
| nissen2007_mi | 42 | CM.AL | 43 / 43 | 5.9e-10 | 4.8e-11 | 2.3e-25 | 0 | 0 | 0 | 43 | 12 | 1.1 | 8 41 42 | 8 41 42 |
| hine1989 | 6 | CM.EL | 3 / 7 | 7.0e-6 | 3.1e-1 | 1.4e-4 | 1 | 4 | 0 | 5 | 850 | 0.6 | 3 5 6 | none |

li2007 UM.FS without 4: page -0.58816 (0.14840) tau² 0.17896; R -0.59065 (0.14861) tau² 0.17974
li2007 UM.FS without 21: page -0.62107 (0.16454) tau² 0.21075; R -0.62221 (0.16464) tau² 0.21114
hine1989 CM.EL without 1: R ERROR error in evaluating the argument 'obj' in selecting a method for function 'unname': $ operator is invalid for atom; page fits
hine1989 CM.EL without 3: page 0.60584 (0.30932) tau² 0.00000; R 0.60585 (0.00000) tau² 0.00014
hine1989 CM.EL without 4: R ERROR Cannot fit ML model. Optimizer (nlminb) did not achieve convergence (convergence = 1).; page fits
hine1989 CM.EL without 5: R ERROR error in evaluating the argument 'obj' in selecting a method for function 'unname': $ operator is invalid for atom; page fits
hine1989 CM.EL without 6: R ERROR Cannot fit ML model. Optimizer (nlminb) did not achieve convergence (convergence = 1).; page fits
