# PROSPERO templater

Fill the registration form.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/prospero-templater/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

Fill the registration fields, update the preview, and copy or download a Markdown submission draft. This prepares text for registration; it does not submit it to PROSPERO.

## Saved work and exports

The form keeps a draft in this browser's local storage and restores it on load. The page shows a message if storage is unavailable. Clear removes the entered fields. Markdown downloads include a local generation date and use a title-based, dated filename. This page does not write to a shared studies bus.

## Checks

Offline Markdown export and file-workflow regression checks, from the repository root:

```sh
node --test hub/shared/tests/unit/r3d-file-workflows.test.mjs
```

These checks execute the page's JavaScript with a stub DOM; native clipboard and download behavior are not covered.

<!-- ALM-AUTO-README-END -->
