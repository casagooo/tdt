//=============================================================================================================
//	Common Types
//=============================================================================================================
/**
 * Strength of a Covering Array (t-way coverage).
 * `1` covers every single value, `2` covers every pair of values (pairwise), and so on.
 */
export type CoveringStrength = 1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19

/**
 * Decrements a number type; used to limit the depth of recursive types.
 */
type Prev = [never, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
	11, 12, 13, 14, 15, 16, 17, 18, 19, 20, ...0[]]

/**
 * Concatenates two path segments with a dot.
 */
type Join<K, P> =
	K extends string | number
		? P extends string | number
			? `${K}${"" extends P ? "" : "."}${P}`
			: never
		: never

/**
 * Path to every leaf of an object (keys concatenated by dots).
 *
 * The nesting depth is limited to `D` (default 4) levels: a larger default makes TypeScript fail with
 * "Type instantiation is excessively deep and possibly infinite. (2589)".
 *
 * @example
 * type Example = {
 * 	a: {
 * 		x: readonly ["ppp", "qqq"],
 * 		y: readonly ["rrr"],
 * 	},
 * 	b: readonly ["sss"],
 * }
 * type P = Path<Example> // 'a.x' | 'a.y' | 'b'
 */
export type Path<T, D extends number = 4> =
	[D] extends [never]
		? never
		: T extends readonly string[]
			? ""
			: { [K in keyof T]-?: Join<K, Path<T[K], Prev[D]>> }[keyof T]

/**
 * Type of the leaf at a given path of an object.
 *
 * @example
 * type Example = {
 * 	a: { x: readonly ["1", "2"] },
 * 	b: readonly ["p", "q"],
 * }
 * type A = Leaf<Example, 'a.x'> // readonly ["1", "2"]
 */
type Leaf<T, PATH extends string> =
	PATH extends `${infer KEY}.${infer REST}`
		? KEY extends keyof T
			? Leaf<T[KEY], REST>
			: never
		: PATH extends keyof T
			? T[PATH]
			: never

/**
 * Union of the values allowed at a given path of a domain.
 */
type LeafValue<D, PATH extends string> =
	Leaf<D, PATH> extends readonly string[]
		? Leaf<D, PATH>[number]
		: never

/**
 * Domain of the parameters: a tree whose leaves are the lists of values each parameter can take.
 */
export type TreeDomain = {
	[key: string]: TreeDomain | readonly string[]
}

/**
 * One concrete value for every parameter, in the same tree structure as the domain.
 */
export type Tree<D extends TreeDomain> = {
	[KEY in Extract<keyof D, string>]:
		D[KEY] extends readonly string[]
			? D[KEY][number]
			: D[KEY] extends TreeDomain
				? Tree<D[KEY]>
				: never
}

/**
 * The domain flattened into a one-dimensional associative array.
 * Keys are paths concatenated with dots, like `Given.User.Type`.
 */
export type ListDomain<D extends TreeDomain> = {
	[KEY in Path<D>]?: Leaf<D, KEY>
}

/**
 * One value per parameter, flattened into a one-dimensional associative array,
 * plus the `ID` and `Perspective` columns.
 * Keys are paths concatenated with dots, like `Given.User.Type`.
 */
export type List<D extends TreeDomain> = {
	[KEY in ("ID" | "Perspective" | Path<D>)]?:
		KEY extends "ID" | "Perspective"
			? string
			: LeafValue<D, KEY>
}

//=============================================================================================================
//	Specific Types
//=============================================================================================================
/**
 * Default values of the parameters.
 */
export type Defaults<D extends TreeDomain> = Tree<D>

/**
 * A testcase.
 */
export type Test<D extends TreeDomain> = List<D>

/**
 * A perspective from which testcases are expanded.
 */
export type Perspective<D extends TreeDomain> = {
	/** Title written into the `Perspective` column of each testcase. */
	readonly title: string,
	/** Parameters fixed to a single value in this perspective. */
	readonly constants: {
		readonly [KEY in Path<D>]?: LeafValue<D, KEY>
	},
	/** Parameters whose values are combined in this perspective. */
	readonly variables: readonly Path<D>[],
	/**
	 * Sets the expected result of a testcase.
	 * Either modify the given testcase or return a new one.
	 */
	readonly expect: (testcase: Test<D>) => Test<D> | void,
	/**
	 * Strength of the Covering Array, from 1 to the number of variables.
	 * When omitted, every combination of the variables is generated.
	 */
	readonly strength?: CoveringStrength,
}

/**
 * Collection of perspectives.
 */
export type Perspectives<D extends TreeDomain> = readonly Perspective<D>[]

/**
 * A combination of values that must not appear in a testcase.
 * A testcase is excluded when it matches every condition of the exclusion.
 * Each condition is either a value or a regular expression.
 */
export type Exclusion<D extends TreeDomain> = {
	readonly [KEY in Path<D>]?: LeafValue<D, KEY> | RegExp
}

/**
 * Collection of exclusions.
 */
export type Exclusions<D extends TreeDomain> = readonly Exclusion<D>[]

/**
 * Options for exporting the testcases to files.
 */
export type ExportOption = {
	json?: {
		file_path: string,
	},
	markdown?: {
		file_path: string,
		true_symbol?: string,
		false_symbol?: string,
	},
}

/**
 * Arguments of `generateTests`.
 */
export type GeneratingOption<D extends TreeDomain> = {
	domain: D,
	/** When omitted, the first value of each parameter is used. */
	defaults?: Defaults<D>,
	exclusions?: Exclusions<D>,
	perspectives: Perspectives<D>,
	export_option?: ExportOption,
}

//=============================================================================================================
//	Internal Types
//=============================================================================================================
/** Flattened domain: path -> allowed values */
type FlatDomain = Record<string, readonly string[]>
/** A (possibly partial) testcase: path -> value */
type Row = Record<string, string>
/** Flattened exclusion: path -> value or pattern */
type FlatExclusion = Record<string, string | RegExp>
/** Perspective without generics */
type FlatPerspective = {
	title: string,
	constants: Record<string, string>,
	variables: readonly string[],
	expect: (testcase: Row) => Row | void,
	strength?: number,
}

/** Column names added by this tool; a domain must not use them. */
const RESERVED_KEYS = ["ID", "Perspective"]

//=============================================================================================================
//	Functions
//=============================================================================================================
/**
 * Generates the complete set of testcases.
 *
 * Columns of each testcase are ordered as `ID`, `Perspective`, then the parameters in the order of the domain.
 * When `export_option` is given, the files are written before this function returns.
 */
export function generateTests<D extends TreeDomain>(
	option: GeneratingOption<D>,
): Test<D>[] {
	const domain = flattenDomain(option.domain)
	const keys = Object.keys(domain)
	const exclusions = (option.exclusions ?? []) as unknown as readonly FlatExclusion[]
	validateExclusions(domain, exclusions)

	const defaults = option.defaults !== undefined
		? flattenDefaults(domain, option.defaults as unknown as TreeValues)
		: firstValues(domain)

	const tests: Row[] = []
	for (const perspective of option.perspectives) {
		const rows = generateTestsByPerspective(
			domain,
			defaults,
			exclusions,
			perspective as unknown as FlatPerspective,
		)
		for (const row of rows) {
			// Arrange key order: ID, Perspective, then the parameters
			const test: Row = {
				ID: `${tests.length + 1}`,
				Perspective: perspective.title,
			}
			for (const key of keys) {
				test[key] = row[key]
			}
			tests.push(test)
		}
	}

	if (option.export_option) {
		exportTests(domain, tests, option.export_option)
	}

	return tests as Test<D>[]
}

/**
 * Generates the testcases of one perspective.
 */
function generateTestsByPerspective(
	domain: FlatDomain,
	defaults: Row,
	exclusions: readonly FlatExclusion[],
	perspective: FlatPerspective,
): Row[] {
	const { title, constants, variables } = perspective
	validatePerspective(domain, perspective)

	const strength = perspective.strength ?? variables.length
	const fixed: Row = { ...constants }
	const completer = new Completer(domain, defaults, exclusions)
	if (completer.complete(fixed) === null) {
		throw new Error(`Perspective "${title}": the constants match an exclusion, so no testcase can be generated.`)
	}

	// 1. Covering Array whose cells not needed by the combinations are filled with defaults
	const rows = generateCoveringArray(domain, completer, fixed, variables, strength)
	// 2. Expected results
	return rows.map(row => (perspective.expect(row) as Row | undefined) ?? row)
}

/**
 * Checks that a perspective refers only to the domain and that its strength is valid.
 */
function validatePerspective(domain: FlatDomain, perspective: FlatPerspective) {
	const { title, constants, variables, strength } = perspective
	for (const key of Object.keys(constants)) {
		validateValue(domain, key, constants[key], `Perspective "${title}": constant`)
	}
	const seen = new Set<string>()
	for (const variable of variables) {
		if (!(variable in domain)) {
			throw new Error(`Perspective "${title}": variable "${variable}" is not in the domain.`)
		}
		if (seen.has(variable)) {
			throw new Error(`Perspective "${title}": variable "${variable}" is listed twice.`)
		}
		if (variable in constants) {
			throw new Error(`Perspective "${title}": "${variable}" is both a constant and a variable.`)
		}
		seen.add(variable)
	}
	if (strength !== undefined) {
		if (!Number.isInteger(strength) || strength < 1 || strength > variables.length) {
			throw new Error(
				`Perspective "${title}": strength must be an integer from 1 to the number of variables (${variables.length}), but it is ${strength}.`
			)
		}
	}
}

/**
 * Builds a Covering Array of the given strength over the variables with the IPOG strategy
 * (In-Parameter-Order-General), extended with exclusions:
 *
 * 1. The variables are added one at a time. When a variable is added, the t-way combinations
 *    that involve it and t-1 variables added before are the ones to cover.
 * 2. Horizontal growth: each existing row takes the value that covers the most of them.
 * 3. Vertical growth: the combinations still uncovered fill empty cells of existing rows,
 *    or are added as new rows.
 * 4. Empty cells are filled (defaults preferred), and rows whose combinations are all covered
 *    by other rows are removed.
 *
 * A cell is assigned only if the row can still be completed without matching an exclusion,
 * and only combinations that some valid testcase can contain are required.
 */
function generateCoveringArray(
	domain: FlatDomain,
	completer: Completer,
	fixed: Row,
	variables: readonly string[],
	strength: number,
): Row[] {
	if (variables.length === 0) {
		return [completer.complete(fixed) as Row]
	}
	// Adding the variables with the most values first gives smaller arrays.
	// For full combinations the given order is kept, so that the rows come in lexicographic order.
	const order = strength === variables.length
		? [...variables]
		: [...variables].sort((a, b) => domain[b].length - domain[a].length)

	const rows: Row[] = []
	const requirements: Row[] = []
	for (let i = strength - 1; i < order.length; i++) {
		const variable = order[i]
		const earlier = getSubsets(order.slice(0, i), strength - 1)
		// Combinations to cover: those of `variable` with every subset of t-1 earlier variables
		const uncovered = new Map<string, Row>()
		for (const subset of earlier) {
			const keys = [...subset, variable]
			for (const combination of getCombinations(domain, completer, fixed, keys)) {
				uncovered.set(combinationKey(keys, combination), combination)
			}
		}
		requirements.push(...uncovered.values())

		// Horizontal growth
		for (const row of rows) {
			let best: string | undefined
			let best_covered: string[] = []
			for (const value of domain[variable]) {
				const candidate = { ...row, [variable]: value }
				const covered = earlier
					.filter(subset => subset.every(key => row[key] !== undefined))
					.map(subset => combinationKey([...subset, variable], candidate))
					.filter(key => uncovered.has(key))
				if (covered.length > best_covered.length && completer.complete(candidate) !== null) {
					best = value
					best_covered = covered
				}
			}
			// A row that would cover nothing keeps the cell empty for the vertical growth
			if (best !== undefined) {
				row[variable] = best
				for (const key of best_covered) {
					uncovered.delete(key)
				}
			}
		}

		// Vertical growth
		for (const combination of uncovered.values()) {
			const keys = Object.keys(combination)
			if (rows.some(row => keys.every(key => row[key] === combination[key]))) {
				continue
			}
			const target = rows.find(row =>
				keys.every(key => row[key] === undefined || row[key] === combination[key]) &&
				completer.complete({ ...row, ...combination }) !== null
			)
			if (target) {
				Object.assign(target, combination)
			} else {
				rows.push({ ...fixed, ...combination })
			}
		}
	}

	// Every row was checked to be completable when a cell was assigned
	const completed = rows.map(row => completer.complete(row) as Row)
	return removeRedundantRows(completed, requirements)
}

/**
 * Lists the combinations of values of `keys` that some valid testcase can contain.
 */
function getCombinations(
	domain: FlatDomain,
	completer: Completer,
	fixed: Row,
	keys: readonly string[],
): Row[] {
	const result: Row[] = []
	const expand = (index: number, partial: Row) => {
		if (index === keys.length) {
			if (completer.complete({ ...fixed, ...partial }) !== null) {
				result.push(partial)
			}
			return
		}
		const key = keys[index]
		for (const value of domain[key]) {
			const next = { ...partial, [key]: value }
			if (!completer.isExcluded({ ...fixed, ...next })) {
				expand(index + 1, next)
			}
		}
	}
	expand(0, {})
	return result
}

/**
 * Identifies the combination of the values of `keys` in a row.
 */
function combinationKey(keys: readonly string[], row: Row): string {
	return JSON.stringify(keys.map(key => [key, row[key]]))
}

/**
 * Removes rows, starting from the last one, whose required combinations are all covered by other rows.
 */
function removeRedundantRows(rows: readonly Row[], requirements: readonly Row[]): Row[] {
	const covers = (row: Row, requirement: Row) =>
		Object.keys(requirement).every(key => row[key] === requirement[key])
	const covered_by = rows.map(row => requirements.filter(requirement => covers(row, requirement)))
	const count = new Map<Row, number>()
	for (const list of covered_by) {
		for (const requirement of list) {
			count.set(requirement, (count.get(requirement) ?? 0) + 1)
		}
	}
	const keep = rows.map(() => true)
	for (let r = rows.length - 1; r >= 0; r--) {
		if (covered_by[r].every(requirement => (count.get(requirement) as number) > 1)) {
			keep[r] = false
			for (const requirement of covered_by[r]) {
				count.set(requirement, (count.get(requirement) as number) - 1)
			}
		}
	}
	return rows.filter((_, r) => keep[r])
}

/**
 * Returns every subset of `m` elements of `array`, keeping the original order.
 * Returns `[[]]` when `m` is 0.
 */
function getSubsets<T>(array: readonly T[], m: number): T[][] {
	if (m === 0) {
		return [[]]
	}
	const result: T[][] = []
	for (let i = 0; i <= array.length - m; i++) {
		for (const rest of getSubsets(array.slice(i + 1), m - 1)) {
			result.push([array[i], ...rest])
		}
	}
	return result
}

/**
 * Fills the empty cells of rows so that they match no exclusion, and remembers the results.
 */
class Completer {
	private readonly keys: string[]
	private readonly cache = new Map<string, Row | null>()

	constructor(
		private readonly domain: FlatDomain,
		private readonly defaults: Row,
		private readonly exclusions: readonly FlatExclusion[],
	) {
		this.keys = Object.keys(domain)
	}

	isExcluded(row: Row): boolean {
		return isExcluded(row, this.exclusions)
	}

	/**
	 * Returns the row with its empty cells filled, or `null` when every filling matches an exclusion.
	 * Defaults are preferred; other values are tried only when the defaults would be excluded.
	 */
	complete(partial: Row): Row | null {
		const cache_key = JSON.stringify(this.keys.map(key => partial[key] ?? null))
		if (!this.cache.has(cache_key)) {
			this.cache.set(cache_key, this.search(partial))
		}
		const result = this.cache.get(cache_key) as Row | null
		return result === null ? null : { ...result }
	}

	private search(partial: Row): Row | null {
		const row: Row = { ...partial }
		if (this.isExcluded(row)) {
			return null
		}
		const free = this.keys.filter(key => row[key] === undefined)
		const fill = (index: number): boolean => {
			if (index === free.length) {
				return true
			}
			const key = free[index]
			const default_value = this.defaults[key]
			const values = [default_value, ...this.domain[key].filter(value => value !== default_value)]
			for (const value of values) {
				row[key] = value
				if (!this.isExcluded(row) && fill(index + 1)) {
					return true
				}
			}
			delete row[key]
			return false
		}
		return fill(0) ? row : null
	}
}

/**
 * Checks whether a (possibly partial) row matches an exclusion.
 * An exclusion matches when every one of its conditions is met; an empty cell meets no condition.
 */
function isExcluded(row: Row, exclusions: readonly FlatExclusion[]): boolean {
	return exclusions.some(exclusion => {
		const keys = Object.keys(exclusion)
		return keys.length > 0 && keys.every(key => {
			const value = row[key]
			if (value === undefined) {
				return false
			}
			const condition = exclusion[key]
			if (condition instanceof RegExp) {
				// A global or sticky pattern keeps its position between calls
				condition.lastIndex = 0
				return condition.test(value)
			}
			return value === condition
		})
	})
}

/**
 * Checks that every exclusion refers to parameters and values of the domain.
 */
function validateExclusions(domain: FlatDomain, exclusions: readonly FlatExclusion[]) {
	exclusions.forEach((exclusion, index) => {
		const keys = Object.keys(exclusion)
		if (keys.length === 0) {
			throw new Error(`Exclusion #${index + 1} is empty.`)
		}
		for (const key of keys) {
			const condition = exclusion[key]
			if (!(condition instanceof RegExp)) {
				validateValue(domain, key, condition, `Exclusion #${index + 1}`)
			} else if (!(key in domain)) {
				throw new Error(`Exclusion #${index + 1}: "${key}" is not in the domain.`)
			}
		}
	})
}

/**
 * Checks that `key` is a parameter of the domain and `value` is one of its values.
 */
function validateValue(
	domain: FlatDomain,
	key: string,
	value: unknown,
	context: string,
): asserts value is string {
	if (!(key in domain)) {
		throw new Error(`${context}: "${key}" is not in the domain.`)
	}
	if (typeof value !== "string" || !domain[key].includes(value)) {
		throw new Error(`${context}: ${JSON.stringify(value)} is not a value of "${key}".`)
	}
}

/**
 * Flattens the domain into a one-dimensional associative array, keeping the order of the keys.
 */
function flattenDomain(tree: TreeDomain, parent_path = "", result: FlatDomain = {}): FlatDomain {
	for (const key of Object.keys(tree)) {
		const value: unknown = tree[key]
		const path = parent_path === "" ? key : `${parent_path}.${key}`
		if (parent_path === "" && RESERVED_KEYS.includes(key)) {
			throw new Error(`Domain: "${key}" is reserved for the output and cannot be a parameter.`)
		}
		if (Array.isArray(value)) {
			if (value.length === 0) {
				throw new Error(`Domain: "${path}" has no values.`)
			}
			if (!value.every(v => typeof v === "string")) {
				throw new Error(`Domain: every value of "${path}" must be a string.`)
			}
			if (new Set(value).size !== value.length) {
				throw new Error(`Domain: "${path}" has duplicate values.`)
			}
			if (path in result) {
				throw new Error(`Domain: "${path}" is defined twice.`)
			}
			result[path] = value
		} else if (typeof value === "object" && value !== null) {
			flattenDomain(value as TreeDomain, path, result)
		} else {
			throw new Error(`Domain: "${path}" must be an array of strings or an object.`)
		}
	}
	return result
}

/** Tree of concrete values, without generics */
type TreeValues = { [key: string]: TreeValues | string }

/**
 * Flattens the defaults into a one-dimensional associative array.
 * Parameters missing from the defaults take their first value.
 */
function flattenDefaults(domain: FlatDomain, tree: TreeValues): Row {
	const result = firstValues(domain)
	const walk = (node: TreeValues, parent_path: string) => {
		for (const key of Object.keys(node)) {
			const value = node[key]
			const path = parent_path === "" ? key : `${parent_path}.${key}`
			if (typeof value === "object" && value !== null) {
				walk(value, path)
			} else {
				validateValue(domain, path, value, "Defaults")
				result[path] = value
			}
		}
	}
	walk(tree, "")
	return result
}

/**
 * The first value of every parameter.
 */
function firstValues(domain: FlatDomain): Row {
	const result: Row = {}
	for (const key of Object.keys(domain)) {
		result[key] = domain[key][0]
	}
	return result
}

//=============================================================================================================
//	Export
//=============================================================================================================
/**
 * Writes the testcases to the files given in the option.
 * Errors are thrown to the caller.
 */
function exportTests(domain: FlatDomain, tests: readonly Row[], option: ExportOption) {
	// Loaded only when needed, so that the rest of the library does not depend on Node.js
	const fs: typeof import("fs") = require("fs")
	if (option.json) {
		fs.writeFileSync(option.json.file_path, JSON.stringify(tests, null, "\t"))
	}
	if (option.markdown) {
		const { file_path, true_symbol = "T", false_symbol = "F" } = option.markdown
		fs.writeFileSync(file_path, toMarkdown(domain, tests, true_symbol, false_symbol))
	}
}

/**
 * Converts the testcases into a markdown decision table:
 * one row per value of each parameter, one column per testcase.
 */
function toMarkdown(
	domain: FlatDomain,
	tests: readonly Row[],
	true_symbol: string,
	false_symbol: string,
): string {
	const line = (cells: readonly string[]) => `|${cells.map(escapeMarkdownCell).join("|")}|\n`
	let result = line(["", "", ...tests.map((_, t) => `#${t + 1}`)])
	result += `|${"--|".repeat(tests.length + 2)}\n`
	for (const key of Object.keys(domain)) {
		domain[key].forEach((value, v) => {
			result += line([
				// The parameter name is written only on its first row
				v === 0 ? key : "",
				value,
				...tests.map(test => test[key] === value ? true_symbol : false_symbol),
			])
		})
	}
	return result
}

/**
 * Escapes the characters that would break a markdown table cell.
 */
function escapeMarkdownCell(text: string): string {
	return text
		.replace(/\\/g, "\\\\")
		.replace(/\|/g, "\\|")
		.replace(/\r?\n/g, "<br>")
}
