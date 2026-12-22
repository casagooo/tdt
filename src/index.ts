//=============================================================================================================
//	Values
//=============================================================================================================
/**
 * A value a parameter or an expected result can take.
 */
export type Value = string | number | boolean | null

/**
 * Labels used in the exported files, keyed by the value converted to a string.
 */
export type Labels<T extends Value> = {
	readonly [K in T as `${K}`]?: string
}

/**
 * A list of values with labels for the exported files. Create it with `values()`.
 */
export class Values<V extends readonly Value[] = readonly Value[]> {
	/** Distinguishes these values from a subtree of a domain */
	readonly kind = "tdt.values" as const

	constructor(
		readonly list: V,
		readonly labels: { readonly [key: string]: string | undefined } = {},
	) {}
}

/**
 * Declares the values of a leaf, with labels used only in the exported JSON and Markdown files.
 * `generateTests` returns the values themselves.
 *
 * @example
 * values([true, false, "unspecified"], { true: "可", false: "不可", unspecified: "仕様なし" })
 */
export function values<const V extends readonly Value[]>(list: V, labels?: Labels<V[number]>): Values<V> {
	return new Values(list, labels)
}

/**
 * Repeats the same subtree under each of the keys.
 *
 * @example
 * repeatDomain(["View", "Edit"], { Allowed: [true, false] })
 * // { View: { Allowed: [true, false] }, Edit: { Allowed: [true, false] } }
 */
export function repeatDomain<const K extends readonly string[], const S extends TreeDomain | LeafDomain>(
	keys: K,
	subtree: S,
): { readonly [P in K[number]]: S } {
	return fromKeys(keys, () => subtree)
}

/**
 * Builds an object with one property per key; the value of each property is computed from the key.
 * Unlike `Object.fromEntries`, the result is typed with the keys.
 *
 * @example
 * fromKeys(["View", "Edit"], action => ({ Allowed: action === "View" }))
 * // { View: { Allowed: true }, Edit: { Allowed: false } }
 */
export function fromKeys<const K extends readonly string[], const R>(
	keys: K,
	value: (key: K[number], index: number) => R,
): { [P in K[number]]: R } {
	const result: Record<string, R> = {}
	keys.forEach((key, index) => {
		result[key] = value(key, index)
	})
	return result as { [P in K[number]]: R }
}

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
 * A leaf of a domain: the list of values a parameter can take.
 */
export type LeafDomain = readonly Value[] | Values

/**
 * Union of the values of a leaf.
 */
type LeafValues<L> =
	L extends Values<infer V>
		? V[number]
		: L extends readonly Value[]
			? L[number]
			: never

/**
 * Domain of the parameters: a tree whose leaves are the lists of values each parameter can take.
 */
export type TreeDomain = {
	readonly [key: string]: TreeDomain | LeafDomain
}

/**
 * Path to every leaf of an object (keys concatenated by dots).
 *
 * The nesting depth is limited to `D` (default 6) levels: a much larger default makes TypeScript fail with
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
export type Path<T, D extends number = 6> =
	[D] extends [never]
		? never
		: T extends LeafDomain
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
type LeafValue<D, PATH extends string> = LeafValues<Leaf<D, PATH>>

/**
 * One concrete value for every parameter, in the same tree structure as the domain.
 */
export type Tree<D extends TreeDomain> = {
	[KEY in Extract<keyof D, string>]:
		D[KEY] extends LeafDomain
			? LeafValues<D[KEY]>
			: D[KEY] extends TreeDomain
				? Tree<D[KEY]>
				: never
}

/**
 * One concrete value for every parameter, flattened into a one-dimensional associative array.
 * Keys are paths concatenated with dots, like `Given.User.Type`.
 */
export type Flat<D extends TreeDomain> = {
	[KEY in Path<D>]: LeafValue<D, KEY>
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
 * The function that sets the expected results of a testcase.
 *
 * - With `expected` (E is a domain): receives the conditions, as a tree and flattened,
 *   and returns every expected result as a tree. A missing result is a type error.
 * - Without `expected`: receives the testcase and modifies it or returns a new one.
 */
export type Expect<D extends TreeDomain, E extends TreeDomain | undefined = undefined> =
	[E] extends [TreeDomain]
		? (conditions: Tree<D>, flat: Flat<D>) => Tree<E>
		: (testcase: Test<D>) => Test<D> | void

/**
 * A perspective from which testcases are expanded.
 */
export type Perspective<D extends TreeDomain, E extends TreeDomain | undefined = undefined> = {
	/** Title written into the `Perspective` column of each testcase. */
	readonly title: string,
	/** Parameters fixed to a single value in this perspective. */
	readonly constants: {
		readonly [KEY in Path<D>]?: LeafValue<D, KEY>
	},
	/** Parameters whose values are combined in this perspective. */
	readonly variables: readonly Path<D>[],
	/** Sets the expected results of each testcase. */
	readonly expect: Expect<D, E>,
	/**
	 * Strength of the Covering Array, from 1 to the number of variables.
	 * When omitted, every combination of the variables is generated.
	 */
	readonly strength?: CoveringStrength,
}

/**
 * Collection of perspectives.
 */
export type Perspectives<D extends TreeDomain, E extends TreeDomain | undefined = undefined> =
	readonly Perspective<D, E>[]

/**
 * A combination of values that must not appear in a testcase.
 * A testcase is excluded when it matches every condition of the exclusion.
 * Each condition is either a value or a regular expression, tested against the value converted to a string.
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
 * Values declared with `values()` are written with their labels.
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
 * Shape of the returned testcases.
 * - `"flat"`: one object per testcase whose keys are paths, like `Given.User.Type`.
 * - `"tree"`: `{ id, perspective, conditions, expected }`, with the conditions and expected results as trees.
 */
export type OutputFormat = "flat" | "tree"

/**
 * Arguments of `generateTests`.
 */
export type GeneratingOption<
	D extends TreeDomain,
	E extends TreeDomain | undefined = undefined,
	O extends OutputFormat = "flat",
> = {
	/** Conditions: every parameter and the values it can take. */
	domain: D,
	/**
	 * Expected results: every result and the values it can take.
	 * They are not combined, need no defaults, and are set by `expect`.
	 */
	expected?: E,
	/** When omitted, the first value of each parameter is used. */
	defaults?: Defaults<D>,
	exclusions?: Exclusions<D>,
	perspectives: Perspectives<D, E>,
	/** Shape of the returned testcases; `"flat"` by default. */
	output?: O,
	export_option?: ExportOption,
}

/**
 * A testcase in the `"flat"` output.
 */
export type FlatCase<D extends TreeDomain, E extends TreeDomain | undefined = undefined> =
	[E] extends [TreeDomain]
		? { ID: string, Perspective: string } & Flat<D> & Flat<E>
		: Test<D>

/**
 * A testcase in the `"tree"` output.
 */
export type TreeCase<D extends TreeDomain, E extends TreeDomain | undefined = undefined> =
	{ id: string, perspective: string, conditions: Tree<D> } &
	([E] extends [TreeDomain] ? { expected: Tree<E> } : {})

/**
 * Return type of `generateTests`.
 */
export type GeneratedTests<
	D extends TreeDomain,
	E extends TreeDomain | undefined = undefined,
	O extends OutputFormat = "flat",
> = O extends "tree" ? TreeCase<D, E>[] : FlatCase<D, E>[]

//=============================================================================================================
//	Internal Types
//=============================================================================================================
/** Flattened domain: path -> allowed values */
type FlatDomain = Record<string, readonly Value[]>
/** A domain flattened, with what is needed to rebuild trees and to write labels */
type Schema = {
	/** The domain as given */
	tree: TreeDomain,
	/** path -> allowed values */
	values: FlatDomain,
	/** path -> keys from the root to the leaf */
	segments: Record<string, readonly string[]>,
	/** path -> (value converted to a string -> label) */
	labels: Record<string, Record<string, string>>,
}
/** A (possibly partial) testcase: path -> value. An empty cell is `undefined`. */
type Row = Record<string, Value>
/** Flattened exclusion: path -> value or pattern */
type FlatExclusion = Record<string, Value | RegExp>
/** Perspective without generics */
type FlatPerspective = {
	title: string,
	constants: Row,
	variables: readonly string[],
	expect: (testcase: unknown, flat?: Row) => unknown,
	strength?: number,
}
/** Tree of concrete values, without generics */
type TreeValues = { [key: string]: TreeValues | Value }

/** Column names added by this tool; a domain must not use them. */
const RESERVED_KEYS = ["ID", "Perspective"]

//=============================================================================================================
//	Functions
//=============================================================================================================
/**
 * Generates the complete set of testcases.
 *
 * In the `"flat"` output, the columns are ordered as `ID`, `Perspective`, the parameters of the domain,
 * then the expected results, each in the order they are declared.
 * When `export_option` is given, the files are written before this function returns.
 */
export function generateTests<
	const D extends TreeDomain,
	const E extends TreeDomain | undefined = undefined,
	O extends OutputFormat = "flat",
>(
	option: GeneratingOption<D, E, O>,
): GeneratedTests<D, E, O> {
	const domain = flattenSchema(option.domain, "Domain")
	const expected = option.expected !== undefined ? flattenSchema(option.expected, "Expected") : undefined
	if (expected) {
		for (const key of Object.keys(expected.values)) {
			if (key in domain.values) {
				throw new Error(`Expected: "${key}" is also a parameter of the domain.`)
			}
		}
	}
	const output: OutputFormat = option.output ?? "flat"
	if (output !== "flat" && output !== "tree") {
		throw new Error(`output must be "flat" or "tree", but it is ${JSON.stringify(output)}.`)
	}

	const exclusions = (option.exclusions ?? []) as unknown as readonly FlatExclusion[]
	validateExclusions(domain.values, exclusions)
	const defaults = flattenDefaults(domain, option.defaults as unknown as TreeValues | undefined)

	const rows: Row[] = []
	for (const perspective of option.perspectives as unknown as readonly FlatPerspective[]) {
		const conditions = generateTestsByPerspective(domain.values, defaults, exclusions, perspective)
		for (const condition of conditions) {
			const id = `${rows.length + 1}`
			rows.push({
				ID: id,
				Perspective: perspective.title,
				...applyExpect(domain, expected, perspective, condition, id),
			})
		}
	}

	if (option.export_option) {
		exportTests(domain, expected, rows, output, option.export_option)
	}

	const result = output === "tree"
		? rows.map(row => toTreeCase(domain, expected, row, (_, value) => value))
		: rows
	return result as unknown as GeneratedTests<D, E, O>
}

/**
 * Calls `expect` for one testcase and returns its parameters and expected results, flattened and in order.
 */
function applyExpect(
	domain: Schema,
	expected: Schema | undefined,
	perspective: FlatPerspective,
	condition: Row,
	id: string,
): Row {
	const row: Row = {}
	if (expected) {
		const result = perspective.expect(toTree(domain, condition), { ...condition })
		const context = `Test ${id} (perspective "${perspective.title}"): expected`
		checkTree(expected.tree, result, "", context, true)
		for (const key of Object.keys(domain.values)) {
			row[key] = condition[key]
		}
		for (const key of Object.keys(expected.values)) {
			row[key] = getIn(result, expected.segments[key]) as Value
		}
	} else {
		// Without `expected`, the testcase is modified in place or replaced
		const testcase: Row = { ...condition }
		const result = (perspective.expect(testcase) as Row | undefined) ?? testcase
		for (const key of Object.keys(domain.values)) {
			row[key] = result[key]
		}
	}
	return row
}

/**
 * Generates the conditions of the testcases of one perspective.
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

	// Covering Array whose cells not needed by the combinations are filled with defaults
	return generateCoveringArray(domain, completer, fixed, variables, strength)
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
			let best: Value | undefined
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
		// Values are identified by their position in the domain, since `null` is a value
		const cache_key = this.keys
			.map(key => partial[key] === undefined ? -1 : this.domain[key].indexOf(partial[key]))
			.join(",")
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
				return condition.test(String(value))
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
): asserts value is Value {
	if (!(key in domain)) {
		throw new Error(`${context}: "${key}" is not in the domain.`)
	}
	if (!isValue(value) || !domain[key].includes(value)) {
		throw new Error(`${context}: ${JSON.stringify(value)} is not a value of "${key}".`)
	}
}

/**
 * Whether a value can be a value of a parameter or an expected result.
 */
function isValue(value: unknown): value is Value {
	return value === null ||
		typeof value === "string" ||
		typeof value === "boolean" ||
		(typeof value === "number" && Number.isFinite(value))
}

/**
 * Whether a node of a domain is a leaf (a list of values).
 */
function isLeafDomain(node: unknown): node is LeafDomain {
	return Array.isArray(node) || node instanceof Values
}

/**
 * The values of a leaf of a domain.
 */
function leafValues(leaf: LeafDomain): readonly Value[] {
	return leaf instanceof Values ? leaf.list : leaf
}

/**
 * Flattens a domain, keeping the order of the keys, and checks that it is well-formed.
 */
function flattenSchema(tree: TreeDomain, name: string): Schema {
	const schema: Schema = { tree, values: {}, segments: {}, labels: {} }
	const walk = (node: TreeDomain, segments: readonly string[]) => {
		for (const key of Object.keys(node)) {
			const child: unknown = node[key]
			const path_segments = [...segments, key]
			const path = path_segments.join(".")
			if (segments.length === 0 && RESERVED_KEYS.includes(key)) {
				throw new Error(`${name}: "${key}" is reserved for the output and cannot be used.`)
			}
			if (isLeafDomain(child)) {
				const list = leafValues(child)
				if (!Array.isArray(list) || list.length === 0) {
					throw new Error(`${name}: "${path}" has no values.`)
				}
				if (!list.every(isValue)) {
					throw new Error(`${name}: every value of "${path}" must be a string, a finite number, a boolean or null.`)
				}
				if (new Set(list.map(value => `${typeof value}:${value}`)).size !== list.length) {
					throw new Error(`${name}: "${path}" has duplicate values.`)
				}
				if (new Set(list.map(String)).size !== list.length) {
					throw new Error(`${name}: values of "${path}" must differ when converted to strings.`)
				}
				if (path in schema.values) {
					throw new Error(`${name}: "${path}" is defined twice.`)
				}
				const labels: Record<string, string> = {}
				if (child instanceof Values) {
					for (const [label_key, label] of Object.entries(child.labels)) {
						if (label === undefined) {
							continue
						}
						if (!list.some(value => String(value) === label_key)) {
							throw new Error(`${name}: the label of "${path}" for "${label_key}" matches no value.`)
						}
						labels[label_key] = label
					}
				}
				schema.values[path] = list
				schema.segments[path] = path_segments
				schema.labels[path] = labels
			} else if (typeof child === "object" && child !== null) {
				walk(child as TreeDomain, path_segments)
			} else {
				throw new Error(`${name}: "${path}" must be an array of values, values(), or an object.`)
			}
		}
	}
	walk(tree, [])
	return schema
}

/**
 * Checks that a tree of values follows the structure of a domain and uses only its values.
 * With `require_all`, every leaf must have a value.
 */
function checkTree(
	domain: TreeDomain,
	tree: unknown,
	parent_path: string,
	context: string,
	require_all: boolean,
) {
	if (typeof tree !== "object" || tree === null || Array.isArray(tree)) {
		throw new Error(`${context}: ${parent_path === "" ? "the result" : `"${parent_path}"`} must be an object.`)
	}
	const node = tree as Record<string, unknown>
	for (const key of Object.keys(node)) {
		if (!(key in domain)) {
			throw new Error(`${context}: "${parent_path === "" ? key : `${parent_path}.${key}`}" is not declared.`)
		}
	}
	for (const key of Object.keys(domain)) {
		const path = parent_path === "" ? key : `${parent_path}.${key}`
		const child_domain = domain[key]
		const child = node[key]
		if (child === undefined) {
			if (require_all) {
				throw new Error(`${context}: "${path}" is not set.`)
			}
			continue
		}
		if (isLeafDomain(child_domain)) {
			if (!isValue(child) || !leafValues(child_domain).includes(child)) {
				throw new Error(`${context}: ${JSON.stringify(child)} is not a value of "${path}".`)
			}
		} else {
			checkTree(child_domain, child, path, context, require_all)
		}
	}
}

/**
 * The value at the end of a list of keys, or `undefined`.
 */
function getIn(tree: unknown, segments: readonly string[]): unknown {
	let node = tree
	for (const segment of segments) {
		if (typeof node !== "object" || node === null) {
			return undefined
		}
		node = (node as Record<string, unknown>)[segment]
	}
	return node
}

/**
 * Sets a value at the end of a list of keys, creating the objects on the way.
 */
function setIn(tree: TreeValues, segments: readonly string[], value: Value) {
	let node = tree
	segments.slice(0, -1).forEach(segment => {
		if (typeof node[segment] !== "object" || node[segment] === null) {
			node[segment] = {}
		}
		node = node[segment] as TreeValues
	})
	node[segments[segments.length - 1]] = value
}

/**
 * Rebuilds the tree of a schema from a flattened row.
 */
function toTree(schema: Schema, row: Row, map: (key: string, value: Value) => unknown = (_, value) => value): TreeValues {
	const tree: TreeValues = {}
	for (const key of Object.keys(schema.values)) {
		setIn(tree, schema.segments[key], map(key, row[key]) as Value)
	}
	return tree
}

/**
 * Converts a flattened testcase into the `"tree"` output.
 */
function toTreeCase(
	domain: Schema,
	expected: Schema | undefined,
	row: Row,
	map: (key: string, value: Value) => unknown,
) {
	return {
		id: row.ID,
		perspective: row.Perspective,
		conditions: toTree(domain, row, map),
		...(expected ? { expected: toTree(expected, row, map) } : {}),
	}
}

/**
 * Flattens the defaults into a one-dimensional associative array.
 * Parameters missing from the defaults take their first value.
 */
function flattenDefaults(domain: Schema, tree: TreeValues | undefined): Row {
	const result: Row = {}
	if (tree !== undefined) {
		checkTree(domain.tree, tree, "", "Defaults", false)
	}
	for (const key of Object.keys(domain.values)) {
		const value = getIn(tree, domain.segments[key])
		result[key] = value === undefined ? domain.values[key][0] : value as Value
	}
	return result
}

//=============================================================================================================
//	Export
//=============================================================================================================
/**
 * Writes the testcases to the files given in the option, with the labels of the values.
 * Errors are thrown to the caller.
 */
function exportTests(
	domain: Schema,
	expected: Schema | undefined,
	rows: readonly Row[],
	output: OutputFormat,
	option: ExportOption,
) {
	// Loaded only when needed, so that the rest of the library does not depend on Node.js
	const fs: typeof import("fs") = require("fs")
	const labels = { ...domain.labels, ...expected?.labels }
	const label = (key: string, value: Value): Value => labels[key]?.[String(value)] ?? value
	if (option.json) {
		const labelled = output === "tree"
			? rows.map(row => toTreeCase(domain, expected, row, label))
			: rows.map(row => {
				const result: Record<string, Value> = {}
				for (const key of Object.keys(row)) {
					result[key] = key in labels ? label(key, row[key]) : row[key]
				}
				return result
			})
		fs.writeFileSync(option.json.file_path, JSON.stringify(labelled, null, "\t"))
	}
	if (option.markdown) {
		const { file_path, true_symbol = "T", false_symbol = "F" } = option.markdown
		const values = { ...domain.values, ...expected?.values }
		fs.writeFileSync(file_path, toMarkdown(values, label, rows, true_symbol, false_symbol))
	}
}

/**
 * Converts the testcases into a markdown decision table:
 * one row per value of each parameter and expected result, one column per testcase.
 */
function toMarkdown(
	values: FlatDomain,
	label: (key: string, value: Value) => Value,
	tests: readonly Row[],
	true_symbol: string,
	false_symbol: string,
): string {
	const line = (cells: readonly string[]) => `|${cells.map(escapeMarkdownCell).join("|")}|\n`
	let result = line(["", "", ...tests.map((_, t) => `#${t + 1}`)])
	result += `|${"--|".repeat(tests.length + 2)}\n`
	for (const key of Object.keys(values)) {
		values[key].forEach((value, v) => {
			result += line([
				// The name is written only on its first row
				v === 0 ? key : "",
				String(label(key, value)),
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

//=============================================================================================================
//	State transitions
//=============================================================================================================
/**
 * A transition of a state machine: the event `event` in the state `from` leads to the state `to`.
 */
export type Transition = {
	readonly from: string,
	readonly event: string,
	readonly to: string,
}

/**
 * A state machine: its initial state and its transitions.
 * A state accepts at most one transition per event.
 */
export type StateMachine = {
	readonly initial: string,
	readonly transitions: readonly Transition[],
}

/** Union of the states of a state machine */
export type StateOf<M extends StateMachine> =
	M["initial"] | M["transitions"][number]["from"] | M["transitions"][number]["to"]

/** Union of the events of a state machine */
export type EventOf<M extends StateMachine> = M["transitions"][number]["event"]

/**
 * One step of a transition test: an event sent in the state `from`.
 * For an invalid event (`valid: false`), the state does not change: `to` equals `from`.
 */
export type Step<M extends StateMachine = StateMachine> = {
	from: StateOf<M>,
	event: EventOf<M>,
	to: StateOf<M>,
	valid: boolean,
}

/** What `expect` knows about the position of a step */
export type StepContext<M extends StateMachine = StateMachine> = {
	/** Position of the step in its test, from 0 */
	index: number,
	/** The steps before it in the same test */
	previous: readonly Step<M>[],
}

/**
 * Returns every expected result of one step as a tree. A missing result is a type error.
 */
export type StepExpect<M extends StateMachine, E extends TreeDomain> =
	(step: Step<M>, context: StepContext<M>) => Tree<E>

/**
 * Arguments of `generateTransitionTests`.
 */
export type TransitionOption<M extends StateMachine, E extends TreeDomain | undefined = undefined> = {
	machine: M,
	/**
	 * n of the n-switch coverage: every sequence of n + 1 consecutive transitions is tested.
	 * `0` (default) tests every transition, `1` every pair of consecutive transitions, and so on.
	 */
	switch?: number,
	/** Also tests every event that a state does not accept, one test each. Default `false`. */
	invalid?: boolean,
	/** Maximum number of steps of a test. Unlimited by default. */
	max_steps?: number,
	/** Expected results of each step, declared like the `expected` of `generateTests`. */
	expected?: E,
	/** Sets the expected results of each step; required with `expected`. */
	expect?: [E] extends [TreeDomain] ? StepExpect<M, E> : never,
	export_option?: ExportOption,
}

/** A step in the result, with its expected results when `expected` is given */
export type TransitionStep<M extends StateMachine, E extends TreeDomain | undefined = undefined> =
	Step<M> & ([E] extends [TreeDomain] ? { expected: Tree<E> } : {})

/**
 * A transition test: a sequence of steps from the initial state.
 * `kind` is `"invalid"` when its last step sends an event that the state does not accept.
 */
export type TransitionCase<M extends StateMachine, E extends TreeDomain | undefined = undefined> = {
	id: string,
	kind: "valid" | "invalid",
	steps: TransitionStep<M, E>[],
}

/** The graph of a checked state machine */
type Graph = {
	machine: StateMachine,
	/** States in the order they first appear: the initial state, then the transitions */
	states: string[],
	/** Events in the order they first appear */
	events: string[],
	/** state -> indexes of its transitions, in the order they are declared */
	outgoing: Map<string, number[]>,
	/** state -> indexes of the transitions of a shortest path from the initial state */
	paths: Map<string, number[]>,
}

/**
 * Generates tests of a state machine that cover every sequence of n + 1 consecutive transitions
 * (n-switch coverage), and optionally every event that a state does not accept.
 *
 * Every test starts from the initial state. The tests are built greedily: each test is extended by
 * the shortest route that covers a sequence not covered yet, so that the tests are few and short.
 * The result is the same on every run.
 */
export function generateTransitionTests<
	const M extends StateMachine,
	const E extends TreeDomain | undefined = undefined,
>(
	option: TransitionOption<M, E>,
): TransitionCase<M, E>[] {
	const n = option.switch ?? 0
	if (!Number.isInteger(n) || n < 0) {
		throw new Error(`switch must be an integer of 0 or more, but it is ${n}.`)
	}
	const max_steps = option.max_steps
	if (max_steps !== undefined && (!Number.isInteger(max_steps) || max_steps < 1)) {
		throw new Error(`max_steps must be an integer of 1 or more, but it is ${max_steps}.`)
	}
	const expected = option.expected !== undefined ? flattenSchema(option.expected, "Expected") : undefined
	const expect = option.expect as unknown as ((step: Step, context: StepContext) => unknown) | undefined
	if (expected && !expect) {
		throw new Error("expect is required with expected.")
	}
	if (!expected && expect) {
		throw new Error("expected is required with expect.")
	}

	const graph = checkMachine(option.machine)
	const transitions = graph.machine.transitions
	const toStep = (index: number): Step => ({ ...pick(transitions[index]), valid: true })

	const cases: { kind: "valid" | "invalid", steps: Step[] }[] = coverSwitches(graph, n, max_steps)
		.map(sequence => ({ kind: "valid", steps: sequence.map(toStep) }))

	if (option.invalid) {
		for (const state of graph.states) {
			const accepted = new Set((graph.outgoing.get(state) ?? []).map(index => transitions[index].event))
			for (const event of graph.events.filter(event => !accepted.has(event))) {
				const path = graph.paths.get(state) as number[]
				if (max_steps !== undefined && path.length + 1 > max_steps) {
					throw new Error(
						`The invalid event "${event}" in the state "${state}" needs ${path.length + 1} steps, more than max_steps (${max_steps}).`
					)
				}
				cases.push({
					kind: "invalid",
					steps: [...path.map(toStep), { from: state, event, to: state, valid: false }],
				})
			}
		}
	}

	// Expected results of each step
	const flat_expected: Row[][] = cases.map(() => [])
	const result = cases.map((test, t) => {
		const id = `${t + 1}`
		const steps = test.steps.map((step, s) => {
			if (!expected || !expect) {
				return step
			}
			const value = expect({ ...step }, { index: s, previous: test.steps.slice(0, s).map(previous => ({ ...previous })) })
			checkTree(expected.tree, value, "", `Test ${id} step ${s + 1} (${describeStep(step)}): expected`, true)
			const flat: Row = {}
			for (const key of Object.keys(expected.values)) {
				flat[key] = getIn(value, expected.segments[key]) as Value
			}
			flat_expected[t].push(flat)
			return { ...step, expected: toTree(expected, flat) }
		})
		return { id, kind: test.kind, steps }
	})

	if (option.export_option) {
		exportTransitionTests(expected, result, flat_expected, option.export_option)
	}
	return result as unknown as TransitionCase<M, E>[]
}

/**
 * Copies the three fields of a transition, ignoring any other field.
 */
function pick(transition: Transition): Transition {
	return { from: transition.from, event: transition.event, to: transition.to }
}

/**
 * Describes a step for messages, like `Idle --Start--> Running`.
 */
function describeStep(step: Transition): string {
	return `${step.from} --${step.event}--> ${step.to}`
}

/**
 * Checks that a state machine is well-formed and that every state can be reached, and builds its graph.
 */
function checkMachine(machine: StateMachine): Graph {
	if (typeof machine !== "object" || machine === null || typeof machine.initial !== "string") {
		throw new Error("State machine: initial must be a string.")
	}
	if (!Array.isArray(machine.transitions)) {
		throw new Error("State machine: transitions must be an array.")
	}
	const states: string[] = [machine.initial]
	const events: string[] = []
	const outgoing = new Map<string, number[]>()
	const seen = new Map<string, number>()
	machine.transitions.forEach((transition: Transition, index: number) => {
		const context = `State machine: transition #${index + 1}`
		if (typeof transition !== "object" || transition === null ||
			!["from", "event", "to"].every(key => typeof (transition as Record<string, unknown>)[key] === "string")) {
			throw new Error(`${context} must have the strings from, event and to.`)
		}
		const { from, event, to } = transition
		const key = JSON.stringify([from, event])
		if (seen.has(key)) {
			throw new Error(`${context}: the state "${from}" already has a transition for "${event}" (#${(seen.get(key) as number) + 1}).`)
		}
		seen.set(key, index)
		for (const state of [from, to]) {
			if (!states.includes(state)) {
				states.push(state)
			}
		}
		if (!events.includes(event)) {
			events.push(event)
		}
		outgoing.set(from, [...(outgoing.get(from) ?? []), index])
	})

	// Shortest paths from the initial state, which also tell the reachable states
	const paths = new Map<string, number[]>([[machine.initial, []]])
	const queue = [machine.initial]
	while (queue.length > 0) {
		const state = queue.shift() as string
		for (const index of outgoing.get(state) ?? []) {
			const to = machine.transitions[index].to
			if (!paths.has(to)) {
				paths.set(to, [...(paths.get(state) as number[]), index])
				queue.push(to)
			}
		}
	}
	const unreachable = states.filter(state => !paths.has(state))
	if (unreachable.length > 0) {
		throw new Error(
			`State machine: ${unreachable.map(state => `"${state}"`).join(", ")} cannot be reached from the initial state "${machine.initial}".`
		)
	}
	return { machine, states, events, outgoing, paths }
}

/**
 * Builds sequences of transitions, each from the initial state, that together contain every sequence of
 * n + 1 consecutive transitions. Returns the indexes of the transitions.
 */
function coverSwitches(graph: Graph, n: number, max_steps: number | undefined): number[][] {
	const { machine, outgoing } = graph
	const transitions = machine.transitions
	const key = (window: readonly number[]) => window.join(",")
	const tail = (path: readonly number[]) => n === 0 ? [] : path.slice(-n)

	// Every sequence of n + 1 consecutive transitions
	const uncovered = new Map<string, number[]>()
	const enumerate = (window: number[]) => {
		if (window.length === n + 1) {
			uncovered.set(key(window), window)
			return
		}
		for (const index of outgoing.get(transitions[window[window.length - 1]].to) ?? []) {
			enumerate([...window, index])
		}
	}
	transitions.forEach((_, index) => enumerate([index]))

	// Shortest route from the end of a sequence to the end of a window not covered yet
	const findRoute = (sequence: readonly number[]): number[] | null => {
		const remaining = max_steps === undefined ? Infinity : max_steps - sequence.length
		const start = sequence.length === 0 ? machine.initial : transitions[sequence[sequence.length - 1]].to
		type Node = { state: string, tail: number[], route: number[] }
		const queue: Node[] = [{ state: start, tail: tail(sequence), route: [] }]
		const visited = new Set<string>([`${start}|${key(tail(sequence))}`])
		while (queue.length > 0) {
			const node = queue.shift() as Node
			if (node.route.length >= remaining) {
				continue
			}
			for (const index of outgoing.get(node.state) ?? []) {
				const window = [...node.tail, index]
				const route = [...node.route, index]
				if (window.length === n + 1 && uncovered.has(key(window))) {
					return route
				}
				const next: Node = { state: transitions[index].to, tail: tail(window), route }
				const visited_key = `${next.state}|${key(next.tail)}`
				if (!visited.has(visited_key)) {
					visited.add(visited_key)
					queue.push(next)
				}
			}
		}
		return null
	}

	const sequences: number[][] = []
	while (uncovered.size > 0) {
		const sequence: number[] = []
		for (let route = findRoute(sequence); route !== null; route = findRoute(sequence)) {
			for (const index of route) {
				sequence.push(index)
				uncovered.delete(key(sequence.slice(-(n + 1))))
			}
			if (uncovered.size === 0) {
				break
			}
		}
		if (sequence.length === 0) {
			// Only possible with max_steps: a window cannot be reached within it
			const window = uncovered.values().next().value as number[]
			throw new Error(
				`The sequence ${window.map(index => describeStep(transitions[index])).join(", ")} cannot be tested within max_steps (${max_steps}).`
			)
		}
		sequences.push(sequence)
	}
	return sequences
}

/**
 * Writes the transition tests to the files given in the option, with the labels of the expected values.
 */
function exportTransitionTests(
	expected: Schema | undefined,
	cases: readonly { id: string, kind: string, steps: readonly Step[] }[],
	flat_expected: readonly Row[][],
	option: ExportOption,
) {
	const fs: typeof import("fs") = require("fs")
	const label = (key: string, value: Value): Value => expected?.labels[key]?.[String(value)] ?? value
	if (option.json) {
		const labelled = cases.map((test, t) => ({
			...test,
			steps: test.steps.map((step, s) => expected
				? { ...pick(step), valid: step.valid, expected: toTree(expected, flat_expected[t][s], label) }
				: step),
		}))
		fs.writeFileSync(option.json.file_path, JSON.stringify(labelled, null, "\t"))
	}
	if (option.markdown) {
		const { file_path, true_symbol = "T", false_symbol = "F" } = option.markdown
		const keys = expected ? Object.keys(expected.values) : []
		const line = (cells: readonly string[]) => `|${cells.map(escapeMarkdownCell).join("|")}|\n`
		let result = line(["ID", "Step", "From", "Event", "To", "Valid", ...keys])
		result += `|${"--|".repeat(6 + keys.length)}\n`
		cases.forEach((test, t) => {
			test.steps.forEach((step, s) => {
				result += line([
					// The ID is written only on the first step of a test
					s === 0 ? test.id : "",
					`${s + 1}`,
					step.from,
					step.event,
					step.to,
					step.valid ? true_symbol : false_symbol,
					...keys.map(key => String(label(key, flat_expected[t][s][key]))),
				])
			})
		})
		fs.writeFileSync(file_path, result)
	}
}
