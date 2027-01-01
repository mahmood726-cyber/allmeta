# New methods (draft)

Serve the repository locally and open `new-methods/index.html`. No CDN,
package install or network service is used by the page. Workers require HTTP
serving; opening the HTML directly with `file://` is not supported.

The production extension point is `TABS` in `tabs.js`. Once a further shared
library is on main, add one object with `id`, `title`, `libraryScript`,
`columns`, `example`, `run`, and `limits`. Optional `settings`, `description`
and `source` supply the form and explanatory text. Numeric settings default
to integers; use `integer: false` (and optionally `step`) for continuous
settings such as a weight between zero and one. `run(data, opts, libs)`
returns `{ rows: [{key,label,value}], raw, method, notes }`. No changes to
the HTML, renderer, worker or export wiring are needed. Add corresponding
regression tests and numerical evidence when adding a method.

Only five existing libraries are registered. No pending library is copied.
NMA defaults to B=0 as the existing library does; bootstrap O-values require
B≥2000. Long fits run in a cancellable worker. Inputs/settings changing or
a tab switch during a run terminate that worker and clear its result.
Completed results on other tabs remain associated with their own inputs.

Limits are visible even before a run and after refusal. JSON/CSV exports use
the shared exporter and include inputs, settings, limits, numerical rows, raw
output and build identity. Undefined numeric quantities are explicit nulls
in JSON and read “Not estimable” on screen. Autosave uses the shared restore
prompt and never restores computed results.

See [page checks](../validation/new-methods-page/RESULTS.md) for example
provenance, pinned values, test scope and limitations.
