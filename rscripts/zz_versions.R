for (p in c("clubSandwich","metafor","robumeta","metaplus","estmeansd","metamedian","meta","pimeta","MAd","metagam","weightr","meta4diag","INLA","mgcv","bbmle","plm","geepack","estimatr","ivreg","mmrm")) cat(p, tryCatch(as.character(packageVersion(p)), error=function(e) "NOT INSTALLED"), "\n")
cat(R.version.string, "\n"); print(.libPaths())
