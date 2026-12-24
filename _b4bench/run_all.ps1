# Run from the folder holding the job scripts. Writes *.log next to them.
$env:R_LIBS_USER_BENCH = "F:/claude-temp/b4bench/lib"
$r = (Get-ChildItem "C:\Program Files\R\R-*\bin\Rscript.exe" | Sort-Object FullName | Select-Object -Last 1).FullName
foreach ($j in "00_setup","01_nmathresh","02_psychmeta","03_metaumbrella","04_mbnmadose") { & $r "$j.R" *> "$j.log" }
