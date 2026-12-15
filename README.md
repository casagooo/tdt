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

- Export to JSON, or to a Markdown decision table.
- Exclusions by value or by regular expression.

## Install
```sh
npm install --save-dev tdt
```

Requires Node.js 18 or later. Use it from TypeScript to get the typed inputs and outputs.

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

More examples are in [examples/](examples/); run them with `npm run example:01` to `npm run example:04`.

## Usage
`generateTests` takes one object with the following properties.

| Property | Required | Description |
|--|--|--|
| `domain` | yes | Every parameter and its possible values. |
| `perspectives` | yes | How test cases are expanded and how expected results are set. |
| `defaults` | no | The value each parameter takes when a perspective does not set it. When omitted, the first value of each parameter is used. |
| `exclusions` | no | Combinations of values that must not appear in any test case. |
| `export_option` | no | Files to write the test cases to. |

### `domain`
A tree whose leaves are arrays of strings: the values each parameter can take. Include the expected result as a parameter too. Declare it `as const`, so that its values become literal types; `typeof domain` is then used to type the other inputs.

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

- Every leaf is a non-empty array of distinct strings.
- `ID` and `Perspective` cannot be top-level keys; they are added to every test case.
- The types support a nesting depth of up to 4 levels, like `A.B.C.D`. Deeper parameters cannot be named in the typed inputs.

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
Combinations that are impossible or meaningless. A test case is excluded when it matches **every** condition of at least one exclusion. A condition is either a value of the parameter or a regular expression.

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
`generateTests` throws an `Error` when the input is inconsistent, for example a path or value that is not in the domain, an invalid `strength`, a parameter that is both a constant and a variable, or constants that match an exclusion.

## Development
```sh
npm install
npm test          # type-check and run the tests
npm run build     # build lib/
npm run example:01
```

## License
[MIT](LICENSE.md)
