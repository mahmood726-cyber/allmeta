# B9 screening harness pack

allmeta `screen` page vs ASReview LAB v2 on SYNERGY 1.0. The rules are in `validation/screen/PROTOCOL.md`
(committed before any result). The split and the tuning rules are fixed: do not change them.

## What is in here
| Path | Content |
|---|---|
| `validation/screen/datasets.json` | split: 12 tuning, 12 test, 2 not run; seed 20261223 |
| `validation/screen/priors.json` | 10 prior sets per dataset (1 relevant + 1 irrelevant), same for every tool |
| `validation/screen/config_grid.jsonl` | the tuning configurations |
| `validation/screen/*.py, *.mjs` | harness |
| `screen/index.html` | the current page (Naive Bayes ranker) |
| `data/*.json.gz` | the 24 datasets (title, abstract, label), CC0. Rebuild instead with `make_data.py` |

## Install
Tested on pc2 (Windows 11) with Node 24.15.0 and Python 3.13.13. R is not used. Node needs no packages.

```
python -m pip install asreview==2.2 scikit-learn==1.8.0 numpy==2.4.4 scipy==1.17.1 pandas==2.3.3
```

Only to rebuild the data: `python -m pip install synergy-dataset==1.2`, then `python validation/screen/make_data.py work`.
Its export must give the same `datasets.json` and `priors.json` as shipped here; if not, stop and use `data/`.
`asreview-dory` (ELAS-heavy, ELAS-lang) is not used by any command below.

Needs about 1.5 GB of RAM per process on the largest sets and under 1 GB of disk. Run every command from this folder.
Everything resumes: repeat the same command after an interruption. Set `--procs` to at most the number of free cores.

## Rules
1. Tuning uses the tuning half only. The objective is mean(WSS@95) - mean(loss) over the 12 tuning sets.
2. One candidate is chosen and frozen in `validation/screen/FINAL_CONFIG.json` with the page's SHA-256. pc2 writes that file.
   `--step candidate` refuses to run without it.
3. Do not compute or look at metrics of any test set before the freeze. The commands print none.
4. A comparison uses only runs from the same machine: run baselines and candidate for a dataset on the same machine.

## BASEIMAGE
Test half, sets 1-6. The baselines can start now:

```
python validation/screen/run_half.py --machine BASEIMAGE --half test --step baselines --sets Chou_2003,Chou_2004,Donners_2021,Hall_2012,Jeyaraman_2020,Leenaars_2020 --procs 2
```

Tuning leftovers, taken from the end of the grid (pc2 works from the start). Always all 12 tuning sets per configuration,
with `c_u4` run on the same machine as the reference:

```
python validation/screen/run_half.py --machine BASEIMAGE --half tune --configs c_u4,c_stem,c_lsa05,c_pseudo50 --procs 2
```

After the freeze (copy in the new `screen/index.html` and `FINAL_CONFIG.json` first):

```
python validation/screen/run_half.py --machine BASEIMAGE --half test --step candidate --sets Chou_2003,Chou_2004,Donners_2021,Hall_2012,Jeyaraman_2020,Leenaars_2020 --procs 2
```

## Laptop
Test half, sets 7-12:

```
python validation/screen/run_half.py --machine laptop --half test --step baselines --sets Meijboom_2021,Nelson_2002,Oud_2018,Sep_2021,Smid_2020,van_Dis_2020 --procs 2
```

After the freeze: the same command with `--step candidate`. Note that `van_Dis_2020` (9,128 records) is the largest of all
24 sets. If the laptop is short of memory, leave it out there and run it on BASEIMAGE, baselines and candidate both.

## Results
Written to `results/<machine>/<run>/<dataset>.json`, plus `info_*.json` with versions and coverage. Runs are `elas_u5`, `elas_u4`,
`elas_u3`, `page_nb`, the candidate, and `tune_<config>`. Copy `results/<machine>/` to
`/mnt/project-files/b9-screen-pack/results/<machine>/` or commit it to a branch. For tuning runs also return
`validation/screen/tuning_log.jsonl`. The command exits 1 if any expected dataset is missing.

## Known limits
* `elas_u5` is the default of ASReview 3.3. It runs here with ASReview 2.2's classes, which are the same, and 3.3's parameters.
* ASReview's own SVM took 0.2-0.5 s per step on a 7,668-record set on pc2 (loaded machine), so the `elas_u5` and `elas_u4` baselines
  on the large sets can take hours. It saves after every prior set.
* Tuning runs refit every max(1, 0.5% of labelled) records to save time. Test runs refit after every record.
* ASReview's source says its ELAS parameters were optimised on SYNERGY, so ASReview is in-sample on both halves.
