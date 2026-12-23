# Living replay benchmark

`PROTOCOL.md` was fixed before any run. To regenerate, from the repository root:

    Rscript benchmark/beyond-r/living-anytime/derive.R    # datasets.json from metadat, fitted with metafor
    node benchmark/beyond-r/living-anytime/run.mjs        # results.json and RESULTS.md (about 90 seconds)

Needs R with metafor, metadat and jsonlite, and Node.
