# Changelog

## 0.1.0

### Breaking changes
- Test case columns are ordered `ID`, `Perspective`, then the parameters in the order of the domain.
- The `ExpectedResult` key is no longer added to every test case; the expected result is an ordinary parameter of the domain.
- Parentheses in a perspective title are no longer converted to full-width characters.
- `generateTests` no longer prints the default test case to the console.
- Invalid input (unknown paths or values, invalid `strength`, a parameter that is both a constant and a variable, an empty exclusion, constants that match an exclusion, malformed domains) now throws an `Error`.
- `strength: 0` is no longer accepted by the `CoveringStrength` type.
- Export files are written synchronously, and write errors are thrown instead of logged.

### Improved
- Covering arrays are built with the IPOG strategy, extended to respect exclusions, and redundant rows are removed. Arrays with `strength` are much smaller, for example 9 instead of 21 test cases for pairwise testing of 4 parameters with 3 values each, and 20 instead of 75 for 13 parameters.

### Fixed
- Without `defaults`, the default test case used leaf names (`IsAdmin`) instead of full paths (`Condition.User.IsAdmin`).
- Exclusions could silently remove combinations that a perspective had to cover.
- `variables: []` or `strength: 0` caused infinite recursion.
- An empty string value was treated as an empty cell.
- Regular expressions with the `g` or `y` flag in exclusions gave inconsistent results.
- Markdown export did not escape `|` or line breaks.

### Added
- `exclusions` is optional.
- `expect` may return a new test case instead of modifying the given one.
- `Perspective` and `Exclusion` types are exported.
- Tests (`npm test`).

### Changed
- Strict type checking; TypeScript 5.9 for development.
- Removed the unused `got` dependency and the `nodemon` and `ts-node` dev dependencies.
- Examples moved to `examples/` and are no longer included in the package.
