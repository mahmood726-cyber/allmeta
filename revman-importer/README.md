# RevMan importer

Cochrane .rm5 / .rm6 → bus.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/revman-importer/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

Open a local RevMan .rm5 or .rm6 file, inspect its comparisons, and select an outcome to send to another tool.

## Shared data

The page writes the selected outcome to the `ma-comparisons-v1` browser store using `MaComparisons.write`. It sends supported arm-level counts or means; generic inverse-variance and O-E/variance outcomes are not sent. The page reports skipped rows and other outcomes that were not sent.

## Checks

Offline README and file-workflow regression checks, from the repository root:

```sh
node --test hub/shared/tests/unit/r3d-file-workflows.test.mjs
```

This command checks the documented bus integration against the page source; it does not exercise RevMan file parsing in a browser.

<!-- ALM-AUTO-README-END -->
