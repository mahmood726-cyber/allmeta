# B12 against a native R installation

- `figures.R` draws the risk-of-bias plots with robvis and the flow diagrams with PRISMA2020, in native R, and saves the drawings.
- `compare.cjs` opens the two pages with the same inputs. Traffic-light plot: place, colour and symbol of every cell, and every
  segment of the summary bar. Flow diagram: the boxes, their counts, the arrows between them, and for every pair of boxes
  which is left or right and which is above or below.
- `thematic.cjs` types made-up coding projects into the thematic synthesis page; `thematic.R` counts the same coding in base R and
  compares it with the page's tree, table and exported file. It checks that no quotation is lost or moved. It cannot say whether a code is right.
- `planted.sh` puts eight faults, one at a time, into a copy of the pages and requires every one to be caught.

Not compared: fonts, box sizes and spacing. The page draws databases and registers as two boxes, where PRISMA2020 uses one.
Run by `.github/workflows/b12-native-r.yml`.
