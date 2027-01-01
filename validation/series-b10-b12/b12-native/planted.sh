#!/bin/bash
# Puts one fault at a time into a copy of the pages and checks that the comparison notices it. usage: planted.sh <folder written by figures.R>
R=$(cd "$(dirname "$0")/../../.." && pwd); OUT=$(cd "$1" && pwd); W=$(mktemp -d); D=validation/series-b10-b12/b12-native
one() { # number, figure|theme, page, what, sed expression
  local t=$W/$1; mkdir -p $t/$D $t/out; cp $R/$D/*.{cjs,R} $t/$D/; for p in rob-traffic-light prisma-flow thematic-synthesis; do cp -r $R/$p $t/; done; [ -d $R/shared ] && cp -r $R/shared $t/; mkdir -p $t/hub; [ -d $R/hub/shared ] && ln -s $R/hub/shared $t/hub/shared
  cp $OUT/robvis.json $OUT/prisma2020_*.svg $t/out/; sed -i "$5" $t/$3/index.html
  cmp -s $t/$3/index.html $R/$3/index.html && { echo "NOT PLANTED  $4"; return; }
  if [ $2 = figure ]; then node $t/$D/compare.cjs $t/out > $t/log 2>&1; else node $t/$D/thematic.cjs $t/out 20 > $t/log 2>&1 && Rscript $t/$D/thematic.R $t/out >> $t/log 2>&1; fi
  local s=$?; [ $s = 1 ] && echo "caught  $4" || echo "MISSED (exit $s)  $4: $(tail -2 $t/log | tr '\n' ' ')"; }
F=prisma-flow; L=rob-traffic-light; T=thematic-synthesis
{ one 1 figure $L 'high risk drawn with a minus sign' '0,/high: "\\u00d7"/s//high: "\\u2212"/' &
  one 2 figure $L 'low risk drawn in another green' 's/#02c100/#02c200/Ig' &
  one 3 figure $F 'arrow to reports not retrieved left out' '/parts.push(arrow(mainX + mainW, soughtY/d' &
  wait
  one 4 figure $F 'last arrow of the second column left out' '/parts.push(arrow(oX + oW, assessedY/d' &
  one 5 figure $F 'arrow to reports not retrieved points at the box above' 's/arrow(mainX + mainW, soughtY + boxH \/ 2, sideX - 2, soughtY + boxH \/ 2)/arrow(mainX + mainW, soughtY + boxH \/ 2, sideX - 2, screenedY + boxH \/ 2)/' &
  one 6 theme $T 'themes that differ only in case are joined' 's/DATA.push({ study: study || "—", quote, code, theme })/DATA.push({ study: study || "—", quote, code, theme: theme.toLowerCase() })/' &
  wait
  one 7 theme $T 'a code keeps only its last quotation in the exported file' 's/byTheme\[r.theme\]\[r.code\] ||= \[\];/byTheme[r.theme][r.code] = [];/' &
  one 8 theme $T 'codes in the tree counted once' 's/byTheme\[r.theme\]\[r.code\]++;/byTheme[r.theme][r.code] = 1;/' &
  wait; } | tee $OUT/planted.txt
rm -rf $W; [ $(grep -c '^caught' $OUT/planted.txt) = 8 ]
