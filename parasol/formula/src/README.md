# Formula engine

A small formula language: text, numbers, dates, lists, logic, URLs, regex, rich text and images.
It imports nothing from any app, so it can be copied into another app as is.

- `runFormula(source, { registry, resolveVariable, now })` lexes, parses and evaluates.
- A field is the token `{{ref:<key>}}`; the host's `resolveVariable(key)` gives its value.
- `createFormulaRegistry(specs)` builds the function list. `builtinFormulaFunctions` is every
  built-in; pass your own specs to add functions. Each spec's `examples` are its docs and its
  tests (`examples.test.ts`).
- Types are ambient, in `formula.types.d.ts`.

Keep it self-contained: nothing in this folder imports from outside it (`isolation.test.ts`).
