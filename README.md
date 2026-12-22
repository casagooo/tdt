# Typed Decision Table

## Overview
`tdt` generates test cases in the form of a [decision table](https://www.visual-paradigm.com/product/articles/decision-table-explained/) from a small, typed description of your parameters. There is no need to fill in each cell of the table by hand.

You describe:

- the **domain**: every parameter and the values it can take,
- the **perspectives**: which parameters to combine, and how to compute the expected result,
- optionally, the **defaults** and the **exclusions** (combinations that are impossible or meaningless).

`tdt` then lists the combinations of values for each perspective. By default every combination is listed; with a [covering array](https://math.nist.gov/coveringarrays/coveringarray.html) `strength` (for example pairwise, `strength: 2`) far fewer test cases are needed while every pair of values is still tested.

Thanks to TypeScript generics, both the inputs and the generated test cases are typed from your domain: parameter paths and values are checked and auto-completed by your editor.

Other features:

- Structured expected results, such as "allowed or not, for each of 15 actions", declared apart from the conditions and returned as typed trees.
- Values other than strings (`true`, `false`, numbers, `null`), with labels for the exported files.
- State transition tests: sequences of events generated from a state machine, covering every sequence of n + 1 transitions (n-switch coverage).
- Export to JSON, or to a Markdown decision table.
- Exclusions by value or by regular expression.

## Install
```sh
npm install --save-dev tdt
```

Requires Node.js 18 or later. Use it from TypeScript 5.0 or later to get the typed inputs and outputs.

## Quick example
```ts
import { generateTests, Defaults, Exclusions, Perspectives, Test } from "tdt";

const domain = {
	"Condition": {
		"User": {
			"IsRegistered": ["True", "False"],
			"IsAdmin": ["True", "False"],
		},
		"Device": ["Mobile", "PC"],
	},
	"ExpectedResult": ["Success", "Failure", "Any"],
} as const;
type ExampleDomain = typeof domain;

const defaults: Defaults<ExampleDomain> = {
	"Condition": {
		"User": { "IsRegistered": "True", "IsAdmin": "False" },
		"Device": "Mobile",
	},
	"ExpectedResult": "Any",
};

const exclusions: Exclusions<ExampleDomain> = [
	// An unregistered user cannot be an administrator
	{ "Condition.User.IsRegistered": "False", "Condition.User.IsAdmin": "True" },
];

const perspectives: Perspectives<ExampleDomain> = [
	{
		"title": "Only registered users accessed from PC can access.",
		"constants": {},
		"variables": [
			"Condition.User.IsRegistered",
			"Condition.User.IsAdmin",
			"Condition.Device",
		],
		"expect": (test: Test<ExampleDomain>) => {
			if (
				test["Condition.User.IsRegistered"] === "True" &&
				test["Condition.Device"] === "PC"
			) {
				test["ExpectedResult"] = "Success";
			} else {
				test["ExpectedResult"] = "Failure";
			}
		},
	},
];

const tests = generateTests({ domain, defaults, exclusions, perspectives });
console.log(tests);
```

The result is an array with one object per test case (6 test cases here, since the exclusion removes 2 of the 8 combinations):

```js
[
	{
		ID: '1',
		Perspective: 'Only registered users accessed from PC can access.',
		'Condition.User.IsRegistered': 'True',
		'Condition.User.IsAdmin': 'True',
		'Condition.Device': 'Mobile',
		ExpectedResult: 'Failure'
	},
	{
		ID: '2',
		Perspective: 'Only registered users accessed from PC can access.',
		'Condition.User.IsRegistered': 'True',
		'Condition.User.IsAdmin': 'True',
		'Condition.Device': 'PC',
		ExpectedResult: 'Success'
	},
	// ... 4 more
]
```

Each test case has the columns `ID` (sequential, from `"1"`), `Perspective` (the title of its perspective), then every parameter of the domain, in the order of the domain. The type of `tests` is `Test<ExampleDomain>[]`, so `tests[0]["Condition.Device"]` is typed as `"Mobile" | "PC" | undefined`.

More examples are in [examples/](examples/); run them with `npm run example:01` to `npm run example:05`.

## Usage
`generateTests` takes one object with the following properties.

| Property | Required | Description |
|--|--|--|
| `domain` | yes | Every parameter and its possible values. |
| `perspectives` | yes | How test cases are expanded and how expected results are set. |
| `defaults` | no | The value each parameter takes when a perspective does not set it. When omitted, the first value of each parameter is used. |
| `exclusions` | no | Combinations of values that must not appear in any test case. |
| `expected` | no | Expected results declared apart from the conditions; see [Structured expected results](#structured-expected-results). |
| `output` | no | `"flat"` (default) or `"tree"`: the shape of the returned test cases. |
| `export_option` | no | Files to write the test cases to. |

### `domain`
A tree whose leaves are arrays of values: the values each parameter can take. Without [`expected`](#structured-expected-results), include the expected result as a parameter too. Declare it `as const`, so that its values become literal types; `typeof domain` is then used to type the other inputs.

```ts
const domain = {
	"Condition": {
		"User": {
			"IsRegistered": ["True", "False"],
		},
		"Device": ["Mobile", "PC"],
	},
	"ExpectedResult": ["Success", "Failure", "Any"],
} as const;
```

A parameter is identified by its path, the keys joined with dots: `Condition.User.IsRegistered`.

Rules (checked at runtime):

- Every leaf is a non-empty array of distinct values. A value is a string, a finite number, a boolean or `null`, and the values of a leaf must differ when converted to strings.
- `ID` and `Perspective` cannot be top-level keys; they are added to every test case.
- The types support a nesting depth of up to 6 levels, like `A.B.C.D.E.F`. Deeper parameters cannot be named in the typed inputs.
- A leaf can be a `string[]` built at runtime, for example from a JSON file; its values are then typed as `string`.

To give values labels for the exported files, declare the leaf with `values()`. `generateTests` returns the values themselves; the labels appear only in the JSON and Markdown files.

```ts
import { values } from "tdt";

const domain = {
	"Role": values(["admin", "guest"], { admin: "Administrator" }),
	"LoggedIn": values([true, false], { true: "Yes", false: "No" }),
} as const;
```

The expected result can have any name, such as `ExpectedResult` or `Then`; it is an ordinary parameter set by `expect`.

### `defaults`
One value for every parameter, in the same tree structure as the domain. Parameters that a perspective does not combine take their default value.

```ts
const defaults: Defaults<ExampleDomain> = {
	"Condition": {
		"User": { "IsRegistered": "True" },
		"Device": "Mobile",
	},
	"ExpectedResult": "Any",
};
```

If a default value would produce an excluded combination, another value of that parameter is used for that test case.

### `exclusions`
Combinations that are impossible or meaningless. A test case is excluded when it matches **every** condition of at least one exclusion. A condition is either a value of the parameter or a regular expression, tested against the value converted to a string.

```ts
const exclusions: Exclusions<ExampleDomain> = [
	{ "Condition.User.IsRegistered": "False", "Condition.User.IsAdmin": "True" },
	// Administrators never use a mobile device (regular expression)
	{ "Condition.User.IsAdmin": "True", "Condition.Device": /^Mob/ },
];
```

Exclusions never remove a combination that a perspective must cover, unless that combination is itself impossible.

### `perspectives`
Each perspective expands test cases from one point of view.

| Property | Description |
|--|--|
| `title` | Written into the `Perspective` column, as is. |
| `constants` | Parameters fixed to one value in this perspective. A parameter cannot be both a constant and a variable. |
| `variables` | Parameters whose values are combined. With an empty array, the perspective yields a single test case. |
| `expect` | Called for every test case to set the expected result. Modify the test case, or return a new one. |
| `strength` | Optional; see below. |

```ts
const perspectives: Perspectives<ExampleDomain> = [
	{
		"title": "Mobile users cannot access.",
		"constants": { "Condition.Device": "Mobile" },
		"variables": ["Condition.User.IsRegistered", "Condition.User.IsAdmin"],
		"expect": (test: Test<ExampleDomain>) => {
			test["ExpectedResult"] = "Failure";
		},
	},
];
```

#### `strength`: covering arrays
Without `strength`, every combination of the `variables` is generated, so the number of test cases grows quickly. With `strength: t`, every combination of values of any `t` variables appears in at least one test case:

- `strength: 1`: every value of every variable appears at least once.
- `strength: 2`: every pair of values appears at least once (pairwise testing).
- `strength` equal to the number of variables: every combination (the same as omitting it).

`strength` must be an integer from `1` to the number of `variables`. In the quick example above, adding `"strength": 2` reduces the test cases from 6 to 5.

The covering array is built with the IPOG strategy (in-parameter-order), extended to respect the exclusions, and rows that only repeat combinations covered by other rows are removed. For example, pairwise testing of 13 parameters with 3 values each needs 20 test cases instead of 1,594,323 for every combination. The result is deterministic: the same input always gives the same test cases.

```diff
 {
 	"title": "Only registered users accessed from PC can access.",
 	"constants": {},
 	"variables": [
 		"Condition.User.IsRegistered",
 		"Condition.User.IsAdmin",
 		"Condition.Device",
 	],
 	"expect": (test: Test<ExampleDomain>) => { /* ... */ },
+	"strength": 2,
 }
```

### `export_option`
Writes the test cases to files. The files are written before `generateTests` returns, and write errors are thrown.

```diff
 const tests = generateTests({
 	domain,
 	defaults,
 	exclusions,
 	perspectives,
+	export_option: {
+		json: {
+			file_path: "01.json",
+		},
+		markdown: {
+			file_path: "01.md",
+			true_symbol: "X",  // default "T"
+			false_symbol: "-", // default "F"
+		},
+	},
 });
```

The JSON file contains the same array that `generateTests` returns. The Markdown file is a decision table with one row per value and one column per test case:

|||#1|#2|#3|#4|#5|#6|
|--|--|--|--|--|--|--|--|
|Condition.User.IsRegistered|True|X|X|X|X|-|-|
||False|-|-|-|-|X|X|
|Condition.User.IsAdmin|True|X|X|-|-|-|-|
||False|-|-|X|X|X|X|
|Condition.Device|Mobile|X|-|X|-|X|-|
||PC|-|X|-|X|-|X|
|ExpectedResult|Success|-|X|-|X|-|-|
||Failure|X|-|X|-|X|X|
||Any|-|-|-|-|-|-|

### Errors
`generateTests` throws an `Error` when the input is inconsistent, for example a path or value that is not in the domain, an invalid `strength`, a parameter that is both a constant and a variable, constants that match an exclusion, or a result of `expect` that does not match `expected`.

## Structured expected results
When each test case has many expected results, such as "allowed or not, and badge or not, for each of 15 actions", declare them in `expected`, apart from the conditions in `domain`:

- Expected results are not combined and need no defaults.
- `expect` receives the conditions as a tree (and, as its second argument, flattened) and **returns every expected result as a tree**. A missing result or a value that is not declared is a type error.
- The same checks run again after each call: a missing, undeclared or invalid result throws an `Error` with the ID of the test case.

```ts
import { generateTests, values, repeatDomain, fromKeys } from "tdt";

const ACTIONS = ["View", "Edit", "Delete"] as const;

const tests = generateTests({
	domain: {
		"Condition": {
			"State": ["Draft", "Published"],
			"Role": ["Owner", "Guest"],
		},
	},
	// The same results for each action: { View: {...}, Edit: {...}, Delete: {...} }
	expected: repeatDomain(ACTIONS, {
		"Allowed": values([true, false, "unspecified"], { true: "Yes", false: "No", unspecified: "Not specified" }),
		"Badge": values([true, false]),
	}),
	perspectives: [
		{
			"title": "Only the owner can change a life.",
			"constants": {},
			"variables": ["Condition.State", "Condition.Role"],
			"expect": (conditions) => fromKeys(ACTIONS, (action) => ({
				"Allowed": action === "View" || conditions.Condition.Role === "Owner",
				"Badge": conditions.Condition.State === "Draft",
			})),
		},
	],
	output: "tree",
});

tests[0];
// {
// 	id: "1",
// 	perspective: "Only the owner can change a life.",
// 	conditions: { Condition: { State: "Draft", Role: "Owner" } },
// 	expected: {
// 		View: { Allowed: true, Badge: true },
// 		Edit: { Allowed: true, Badge: true },
// 		Delete: { Allowed: true, Badge: true },
// 	},
// }
tests[0].expected.Edit.Allowed; // typed as boolean | "unspecified"
```

Helpers:

| Helper | Description |
|--|--|
| `values(list, labels?)` | A leaf whose values can be other than strings, with labels for the exported files. |
| `repeatDomain(keys, subtree)` | The same subtree under each key, typed as `{ [key]: subtree }`. |
| `fromKeys(keys, (key, index) => value)` | Like `Object.fromEntries`, but typed with the keys, so that it can build the result of `expect`. |

With `output: "flat"` (the default), each test case is one object: `ID`, `Perspective`, the conditions, then the expected results, all keyed by path, like `"Edit.Allowed"`.

To declare perspectives apart from the call, use `Perspectives<typeof domain, typeof expected>`.

## State transition tests
`generateTransitionTests` generates tests from a state machine. Each test is a sequence of steps from the initial state.

```ts
import { generateTransitionTests, values } from "tdt";

const machine = {
	initial: "Idle",
	transitions: [
		{ from: "Idle",    event: "Start",  to: "Running" },
		{ from: "Running", event: "Pause",  to: "Paused" },
		{ from: "Paused",  event: "Resume", to: "Running" },
		{ from: "Running", event: "Stop",   to: "Idle" },
		{ from: "Paused",  event: "Stop",   to: "Idle" },
	],
} as const;

const tests = generateTransitionTests({ machine, switch: 1 });
tests[0].steps.map((step) => step.event);
// ["Start", "Pause", "Resume", "Pause", "Stop", "Start", "Stop", "Start", "Pause", "Resume", "Stop"]
tests[0].steps[0];
// { from: "Idle", event: "Start", to: "Running", valid: true }
```

| Property | Required | Description |
|--|--|--|
| `machine` | yes | `initial` and `transitions` (`{ from, event, to }`). A state accepts at most one transition per event, and every state must be reachable from `initial`. |
| `switch` | no | n of the n-switch coverage; `0` by default. Every sequence of n + 1 consecutive transitions appears in at least one test: `0` covers every transition, `1` every pair of consecutive transitions, `2` every sequence of 3. |
| `invalid` | no | `true` adds one test for each event that a state does not accept: a shortest path to the state, then that event. Such a step has `valid: false`, and its `to` is its `from` (the state does not change). |
| `max_steps` | no | The maximum number of steps of a test. Unlimited by default, so that the tests are as few as possible. |
| `expected` | no | Expected results of each step, declared like [`expected`](#structured-expected-results) of `generateTests`. |
| `expect` | with `expected` | `(step, { index, previous }) => results`: returns every expected result of a step as a tree. A missing result is a type error, and is also checked at runtime with the test ID and the step number. |
| `export_option` | no | JSON, or a Markdown table with one row per step. |

Each test is `{ id, kind, steps }`, where `kind` is `"valid"` or `"invalid"`. The states and events are typed from the machine, so a misspelled event name in `expect` is a type error.

```ts
const tests = generateTransitionTests({
	machine,
	switch: 1,
	invalid: true,
	expected: {
		"Screen": values(["list", "player"], { list: "List", player: "Player" }),
		"ErrorShown": [true, false],
	},
	expect: (step) => ({
		"Screen": step.to === "Idle" ? "list" : "player",
		"ErrorShown": !step.valid,
	}),
});
tests[0].steps[0].expected; // { Screen: "player", ErrorShown: false }
```

The tests are built greedily: each test is extended by the shortest route to a sequence not covered yet, so the total number of steps stays close to the number of sequences to cover. The result is deterministic. If a sequence cannot fit within `max_steps`, an `Error` names it.

## Development
```sh
npm install
npm test          # type-check and run the tests
npm run build     # build lib/
npm run example:01
```

## License
[MIT](LICENSE.md)
