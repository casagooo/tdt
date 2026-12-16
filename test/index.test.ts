import { test, describe } from "node:test"
import * as assert from "node:assert/strict"
import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import { generateTests, Exclusions, Perspectives, Defaults, Test, TreeDomain } from "../src/index"

//=============================================================================================================
//	Helpers
//=============================================================================================================
type Row = Record<string, string | undefined>

const noop = (t: Row) => t

/** Runs generateTests without generics, for tests that use simple flat domains. */
function generate(option: {
	domain: TreeDomain,
	defaults?: object,
	exclusions?: object[],
	perspectives: object[],
	export_option?: object,
}): Row[] {
	return generateTests(option as never) as Row[]
}

/** Every full assignment of the domain values (the domain must be flat). */
function allRows(domain: Record<string, readonly string[]>): Row[] {
	return Object.keys(domain).reduce<Row[]>(
		(rows, key) => rows.flatMap(row => domain[key].map(value => ({ ...row, [key]: value }))),
		[{}],
	)
}

function matches(row: Row, exclusion: Record<string, string | RegExp>): boolean {
	return Object.keys(exclusion).every(key => {
		const condition = exclusion[key]
		const value = row[key]
		return value !== undefined &&
			(condition instanceof RegExp ? new RegExp(condition.source, condition.flags.replace(/[gy]/g, "")).test(value) : value === condition)
	})
}

function subsets<T>(array: readonly T[], m: number): T[][] {
	if (m === 0) return [[]]
	return array.flatMap((x, i) => subsets(array.slice(i + 1), m - 1).map(rest => [x, ...rest]))
}

/**
 * Independent oracle: every t-way combination of the variables that appears in at least one valid
 * full row (with the constants applied) must appear in the output, and no output row may be excluded.
 */
function assertCovering(
	domain: Record<string, readonly string[]>,
	exclusions: Record<string, string | RegExp>[],
	constants: Record<string, string>,
	variables: string[],
	strength: number,
	tests: Row[],
) {
	for (const t of tests) {
		assert.ok(!exclusions.some(e => matches(t, e)), `excluded row in output: ${JSON.stringify(t)}`)
		for (const key of Object.keys(constants)) assert.equal(t[key], constants[key])
	}
	const valid = allRows(domain)
		.filter(row => Object.keys(constants).every(key => row[key] === constants[key]))
		.filter(row => !exclusions.some(e => matches(row, e)))
	for (const combination of subsets(variables, strength)) {
		for (const row of valid) {
			const covered = tests.some(t => combination.every(key => t[key] === row[key]))
			assert.ok(covered, `not covered: ${combination.map(k => `${k}=${row[k]}`).join(", ")}`)
		}
	}
}

//=============================================================================================================
//	Tests
//=============================================================================================================
describe("defaults", () => {
	test("first values are used with full paths when defaults are omitted", () => {
		const tests = generate({
			domain: { Condition: { User: { Type: ["a", "b"] }, Device: ["pc", "mobile"] }, Result: ["ok", "ng"] },
			perspectives: [{ title: "p", constants: {}, variables: ["Condition.Device"], expect: noop }],
		})
		assert.deepEqual(tests, [
			{ ID: "1", Perspective: "p", "Condition.User.Type": "a", "Condition.Device": "pc", Result: "ok" },
			{ ID: "2", Perspective: "p", "Condition.User.Type": "a", "Condition.Device": "mobile", Result: "ok" },
		])
	})

	test("leaves with the same name in different branches are kept apart", () => {
		const tests = generate({
			domain: { A: { Type: ["a1", "a2"] }, B: { Type: ["b1", "b2"] } },
			perspectives: [{ title: "p", constants: {}, variables: [], expect: noop }],
		})
		assert.deepEqual(tests, [{ ID: "1", Perspective: "p", "A.Type": "a1", "B.Type": "b1" }])
	})

	test("given defaults are used and missing ones take the first value", () => {
		const tests = generate({
			domain: { A: ["a1", "a2"], B: ["b1", "b2"] },
			defaults: { A: "a2" },
			perspectives: [{ title: "p", constants: {}, variables: [], expect: noop }],
		})
		assert.deepEqual(tests, [{ ID: "1", Perspective: "p", A: "a2", B: "b1" }])
	})

	test("an empty string is a value, not an empty cell", () => {
		const tests = generate({
			domain: { A: ["", "x"], B: ["b1", "b2"] },
			defaults: { A: "", B: "b2" },
			perspectives: [{ title: "p", constants: {}, variables: ["B"], expect: noop }],
		})
		assert.deepEqual(tests.map(t => [t.A, t.B]), [["", "b1"], ["", "b2"]])
	})
})

describe("output format", () => {
	test("columns are ID, Perspective, then the domain order; no extra key is added", () => {
		const tests = generate({
			domain: { Given: ["g1", "g2"], When: ["w"], Then: ["pass", "fail"] },
			perspectives: [{
				title: "p",
				constants: {},
				variables: ["Given"],
				expect: (t: Row) => { t.Then = t.Given === "g1" ? "pass" : "fail"; return t },
			}],
		})
		for (const t of tests) assert.deepEqual(Object.keys(t), ["ID", "Perspective", "Given", "When", "Then"])
		assert.deepEqual(tests.map(t => t.Then), ["pass", "fail"])
	})

	test("IDs are sequential across perspectives", () => {
		const tests = generate({
			domain: { A: ["a1", "a2"] },
			perspectives: [
				{ title: "p1", constants: {}, variables: ["A"], expect: noop },
				{ title: "p2", constants: {}, variables: ["A"], expect: noop },
			],
		})
		assert.deepEqual(tests.map(t => [t.ID, t.Perspective]), [["1", "p1"], ["2", "p1"], ["3", "p2"], ["4", "p2"]])
	})

	test("the title is kept as written", () => {
		const tests = generate({
			domain: { A: ["a"] },
			perspectives: [{ title: "Only (admin) users", constants: {}, variables: [], expect: noop }],
		})
		assert.equal(tests[0].Perspective, "Only (admin) users")
	})

	test("the value returned by expect is used", () => {
		const tests = generate({
			domain: { A: ["a1", "a2"], R: ["x", "y"] },
			perspectives: [{ title: "p", constants: {}, variables: ["A"], expect: (t: Row) => ({ ...t, R: "y" }) }],
		})
		assert.deepEqual(tests.map(t => t.R), ["y", "y"])
	})

	test("nothing is written to the console", (t) => {
		const log = t.mock.method(console, "log", () => {})
		generate({ domain: { A: ["a"] }, perspectives: [{ title: "p", constants: {}, variables: [], expect: noop }] })
		assert.equal(log.mock.callCount(), 0)
	})
})

describe("coverage", () => {
	const domain = { A: ["a1", "a2"], B: ["b1", "b2"], C: ["c1", "c2"] }

	test("full combination without strength", () => {
		const tests = generate({
			domain,
			perspectives: [{ title: "p", constants: {}, variables: ["A", "B", "C"], expect: noop }],
		})
		assert.equal(tests.length, 8)
		assertCovering(domain, [], {}, ["A", "B", "C"], 3, tests)
	})

	test("an exclusion on a default-filled cell does not drop a required value", () => {
		const exclusions = [{ A: "a2", C: "c1" }]
		const tests = generate({
			domain,
			defaults: { A: "a1", B: "b1", C: "c1" },
			exclusions,
			perspectives: [{ title: "p", constants: {}, variables: ["A", "B"], expect: noop }],
		})
		assertCovering(domain, exclusions, {}, ["A", "B"], 2, tests)
	})

	test("merging requirements into a row never creates an excluded row", () => {
		const exclusions = [{ A: "a2", B: "b2", C: "c2" }]
		const tests = generate({
			domain,
			exclusions,
			perspectives: [{ title: "p", constants: {}, variables: ["A", "B", "C"], strength: 2, expect: noop }],
		})
		assertCovering(domain, exclusions, {}, ["A", "B", "C"], 2, tests)
	})

	test("pairwise is smaller than the full combination and still covers every pair", () => {
		const big = { P: ["1", "2", "3"], Q: ["1", "2", "3"], R: ["1", "2", "3"], S: ["1", "2", "3"] }
		const exclusions: Record<string, string>[] = [{ P: "1", Q: "2" }, { R: "3", S: "3" }]
		const tests = generate({
			domain: big,
			exclusions,
			perspectives: [{ title: "p", constants: {}, variables: ["P", "Q", "R", "S"], strength: 2, expect: noop }],
		})
		assert.ok(tests.length <= 12, `${tests.length} rows`)
		assertCovering(big, exclusions, {}, ["P", "Q", "R", "S"], 2, tests)
	})

	test("strength 1 covers every single value", () => {
		const tests = generate({
			domain,
			perspectives: [{ title: "p", constants: {}, variables: ["A", "B", "C"], strength: 1, expect: noop }],
		})
		assert.equal(tests.length, 2)
		assertCovering(domain, [], {}, ["A", "B", "C"], 1, tests)
	})

	test("constants are applied and combined with exclusions", () => {
		const exclusions = [{ A: "a2", B: "b2" }]
		const tests = generate({
			domain,
			exclusions,
			perspectives: [{ title: "p", constants: { A: "a2" }, variables: ["B", "C"], expect: noop }],
		})
		assert.deepEqual(tests.map(t => [t.A, t.B, t.C]), [["a2", "b1", "c1"], ["a2", "b1", "c2"]])
		assertCovering(domain, exclusions, { A: "a2" }, ["B", "C"], 2, tests)
	})

	test("a perspective without variables yields one testcase", () => {
		const tests = generate({
			domain,
			perspectives: [{ title: "p", constants: { B: "b2" }, variables: [], expect: noop }],
		})
		assert.deepEqual(tests.map(t => [t.A, t.B, t.C]), [["a1", "b2", "c1"]])
	})

	test("regular expressions exclude, also with the global flag", () => {
		const big = { Course: ["Bachelor", "Master"], Grade: ["1", "2", "3", "4"] }
		const exclusions = [{ Course: "Master", Grade: /3|4/g }]
		const tests = generate({
			domain: big,
			exclusions,
			perspectives: [{ title: "p", constants: {}, variables: ["Course", "Grade"], expect: noop }],
		})
		assert.equal(tests.length, 6)
		assertCovering(big, exclusions, {}, ["Course", "Grade"], 2, tests)
	})
})

describe("array size", () => {
	/** P0, P1, ... with the given numbers of values */
	const uniform = (sizes: number[]) => Object.fromEntries(
		sizes.map((n, i) => [`P${i}`, Array.from({ length: n }, (_, v) => `v${v}`)]),
	)
	const run = (domain: Record<string, string[]>, strength: number, exclusions: Record<string, string>[] = []) =>
		generate({
			domain,
			exclusions,
			perspectives: [{ title: "p", constants: {}, variables: Object.keys(domain), strength, expect: noop }],
		})

	// Upper bounds near the best known sizes; the previous greedy algorithm gave the numbers in comments
	const cases: [string, number[], number, number][] = [
		["3^4, pairwise (optimal 9)", [3, 3, 3, 3], 2, 9],          // was 21
		["2^10, pairwise (optimal 6)", Array(10).fill(2), 2, 8],    // was 20
		["4^6, pairwise", Array(6).fill(4), 2, 27],                 // was 64
		["5^3 2^5, pairwise", [5, 5, 5, 2, 2, 2, 2, 2], 2, 27],     // was 45
		["2^8, 3-way", Array(8).fill(2), 3, 14],                    // was 28
		["3^6, 3-way", Array(6).fill(3), 3, 48],                    // was 81
	]
	for (const [name, sizes, strength, max] of cases) {
		test(name, () => {
			const domain = uniform(sizes)
			const tests = run(domain, strength)
			assert.ok(tests.length <= max, `${tests.length} rows, expected at most ${max}`)
			assertCovering(domain, [], {}, Object.keys(domain), strength, tests)
		})
	}

	test("4^6, pairwise with exclusions", () => {
		const domain = uniform(Array(6).fill(4))
		const exclusions: Record<string, string>[] = [{ P0: "v0", P1: "v1" }, { P2: "v3", P3: "v3" }, { P4: "v0", P5: "v0" }]
		const tests = run(domain, 2, exclusions)
		assert.ok(tests.length <= 24, `${tests.length} rows`) // was 48
		assertCovering(domain, exclusions, {}, Object.keys(domain), 2, tests)
	})

	test("3^13, pairwise", () => {
		const tests = run(uniform(Array(13).fill(3)), 2)
		assert.ok(tests.length <= 20, `${tests.length} rows`) // was 75
	})

	test("the output is the same on every run", () => {
		const domain = uniform([4, 3, 3, 2, 2])
		assert.deepEqual(run(domain, 2), run(domain, 2))
	})
})

describe("input validation", () => {
	const domain = { A: ["a1", "a2"], B: ["b1", "b2"] }
	const perspective = (extra: object) => ({ title: "p", constants: {}, variables: ["A", "B"], expect: noop, ...extra })

	test("strength must be from 1 to the number of variables", () => {
		for (const strength of [0, 3, 1.5]) {
			assert.throws(() => generate({ domain, perspectives: [perspective({ strength })] }), /strength must be/)
		}
		assert.throws(() => generate({ domain, perspectives: [perspective({ variables: [], strength: 1 })] }), /strength must be/)
		assert.doesNotThrow(() => generate({ domain, perspectives: [perspective({ strength: 2 })] }))
	})

	test("a parameter cannot be both a constant and a variable", () => {
		assert.throws(() => generate({ domain, perspectives: [perspective({ constants: { A: "a1" } })] }), /both a constant and a variable/)
	})

	test("unknown parameters and values are rejected", () => {
		assert.throws(() => generate({ domain, perspectives: [perspective({ variables: ["X"] })] }), /"X" is not in the domain/)
		assert.throws(() => generate({ domain, perspectives: [perspective({ constants: { A: "zz" } , variables: ["B"] })] }), /"zz" is not a value of "A"/)
		assert.throws(() => generate({ domain, defaults: { A: "zz" }, perspectives: [perspective({})] }), /Defaults/)
		assert.throws(() => generate({ domain, exclusions: [{ X: "a1" }], perspectives: [perspective({})] }), /Exclusion #1/)
		assert.throws(() => generate({ domain, exclusions: [{}], perspectives: [perspective({})] }), /Exclusion #1 is empty/)
	})

	test("constants that match an exclusion are rejected", () => {
		assert.throws(
			() => generate({ domain, exclusions: [{ A: "a1" }], perspectives: [perspective({ constants: { A: "a1" }, variables: ["B"] })] }),
			/constants match an exclusion/,
		)
	})

	test("invalid domains are rejected", () => {
		const p = [{ title: "p", constants: {}, variables: [], expect: noop }]
		assert.throws(() => generate({ domain: { A: [] }, perspectives: p }), /has no values/)
		assert.throws(() => generate({ domain: { A: ["x", "x"] }, perspectives: p }), /duplicate values/)
		assert.throws(() => generate({ domain: { A: "x" } as never, perspectives: p }), /must be an array of values, values\(\), or an object/)
		assert.throws(() => generate({ domain: { ID: ["1"] }, perspectives: p }), /reserved/)
		assert.throws(() => generate({ domain: { "A.B": ["1"], A: { B: ["2"] } }, perspectives: p }), /defined twice/)
	})
})

describe("export", () => {
	test("JSON and markdown files are written before returning", () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tdt-"))
		try {
			const json = path.join(dir, "out.json")
			const markdown = path.join(dir, "out.md")
			const tests = generate({
				domain: { "A|B": ["x|y", "z"], R: ["ok"] },
				perspectives: [{ title: "p", constants: {}, variables: ["A|B"], expect: noop }],
				export_option: { json: { file_path: json }, markdown: { file_path: markdown, true_symbol: "X", false_symbol: "-" } },
			})
			assert.deepEqual(JSON.parse(fs.readFileSync(json, "utf8")), tests)
			assert.equal(fs.readFileSync(markdown, "utf8"), [
				"|||#1|#2|",
				"|--|--|--|--|",
				"|A\\|B|x\\|y|X|-|",
				"||z|-|X|",
				"|R|ok|X|X|",
				"",
			].join("\n"))
		} finally {
			fs.rmSync(dir, { recursive: true, force: true })
		}
	})

	test("write errors are thrown to the caller", () => {
		assert.throws(() => generate({
			domain: { A: ["a"] },
			perspectives: [{ title: "p", constants: {}, variables: [], expect: noop }],
			export_option: { json: { file_path: path.join(os.tmpdir(), "no-such-dir-tdt", "x", "out.json") } },
		}), /ENOENT/)
	})
})

//=============================================================================================================
//	Type-level tests (checked by `tsc`, never run)
//=============================================================================================================
function typeTests() {
	const domain = { Given: { User: ["admin", "guest"] }, Then: ["ok", "ng"] } as const
	type D = typeof domain

	const defaults: Defaults<D> = { Given: { User: "admin" }, Then: "ok" }
	// @ts-expect-error: a value outside the domain
	const badDefaults: Defaults<D> = { Given: { User: "root" }, Then: "ok" }

	const exclusions: Exclusions<D> = [{ "Given.User": "guest" }, { "Given.User": /gu/ }]
	// @ts-expect-error: an unknown path
	const badExclusions: Exclusions<D> = [{ "Given.Role": "guest" }]

	const perspectives: Perspectives<D> = [{
		title: "p",
		constants: { Then: "ok" },
		variables: ["Given.User"],
		expect: (t: Test<D>) => { t.Then = "ng" },
		strength: 1,
	}]
	const badPerspectives: Perspectives<D> = [{
		title: "p",
		constants: {},
		// @ts-expect-error: an unknown variable
		variables: ["Given.Role"],
		expect: () => {},
	}]

	const tests = generateTests({ domain, defaults, exclusions, perspectives })
	const user: "admin" | "guest" | undefined = tests[0]["Given.User"]
	return [badDefaults, badExclusions, badPerspectives, user]
}
void typeTests
