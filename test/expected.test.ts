import { test, describe } from "node:test"
import * as assert from "node:assert/strict"
import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import { generateTests, values, repeatDomain, fromKeys, Perspectives, Tree, Flat, Path } from "../src/index"

//=============================================================================================================
//	Fixture: conditions x per-action expected results, as in an access-control test
//=============================================================================================================
const ACTIONS = ["View", "Edit", "Delete"] as const

const domain = {
	Condition: {
		State: ["Draft", "Published"],
		Role: ["Admin", "Guest"],
	},
} as const

const expected = repeatDomain(ACTIONS, {
	Allowed: values([true, false, "unspecified"], { true: "可", false: "不可", unspecified: "仕様なし" }),
	Badge: values([true, false, null], { true: "あり", false: "なし", null: "—" }),
})

type D = typeof domain
type E = typeof expected

const expect = (conditions: Tree<D>): Tree<E> => fromKeys(ACTIONS, action => ({
	Allowed: conditions.Condition.Role === "Admin" || action === "View",
	Badge: action === "Edit" ? null : conditions.Condition.State === "Draft",
}))

const perspectives: Perspectives<D, E> = [{
	title: "Access by role",
	constants: {},
	variables: ["Condition.State", "Condition.Role"],
	expect,
}]

//=============================================================================================================
//	Tests
//=============================================================================================================
describe("expected results declared apart from the conditions", () => {
	test("expected results are not combined and need no defaults", () => {
		const tests = generateTests({ domain, expected, perspectives })
		assert.equal(tests.length, 4)
	})

	test("flat output: ID, Perspective, conditions, then expected results, with the actual values", () => {
		const tests = generateTests({ domain, expected, perspectives })
		assert.deepEqual(Object.keys(tests[0]), [
			"ID", "Perspective", "Condition.State", "Condition.Role",
			"View.Allowed", "View.Badge", "Edit.Allowed", "Edit.Badge", "Delete.Allowed", "Delete.Badge",
		])
		assert.deepEqual(tests[1], {
			"ID": "2",
			"Perspective": "Access by role",
			"Condition.State": "Draft",
			"Condition.Role": "Guest",
			"View.Allowed": true,
			"View.Badge": true,
			"Edit.Allowed": false,
			"Edit.Badge": null,
			"Delete.Allowed": false,
			"Delete.Badge": true,
		})
	})

	test("tree output: id, perspective, conditions and expected as trees", () => {
		const tests = generateTests({ domain, expected, perspectives, output: "tree" })
		assert.deepEqual(tests[3], {
			id: "4",
			perspective: "Access by role",
			conditions: { Condition: { State: "Published", Role: "Guest" } },
			expected: {
				View: { Allowed: true, Badge: false },
				Edit: { Allowed: false, Badge: null },
				Delete: { Allowed: false, Badge: false },
			},
		})
	})

	test("tree output without expected has only the conditions", () => {
		const tests = generateTests({
			domain,
			perspectives: [{ title: "p", constants: {}, variables: [], expect: () => {} }],
			output: "tree",
		})
		assert.deepEqual(tests, [{ id: "1", perspective: "p", conditions: { Condition: { State: "Draft", Role: "Admin" } } }])
	})

	test("expect receives the conditions as a tree and flattened", () => {
		const received: unknown[] = []
		generateTests({
			domain,
			expected,
			perspectives: [{
				title: "p",
				constants: { "Condition.Role": "Guest" },
				variables: [],
				expect: (conditions, flat) => {
					received.push(conditions, flat)
					return expect(conditions)
				},
			}],
		})
		assert.deepEqual(received, [
			{ Condition: { State: "Draft", Role: "Guest" } },
			{ "Condition.State": "Draft", "Condition.Role": "Guest" },
		])
	})

	test("an expected result with the same path as a parameter is rejected", () => {
		assert.throws(
			() => generateTests({ domain, expected: { Condition: { State: ["x"] } }, perspectives: [] }),
			/"Condition.State" is also a parameter/,
		)
	})
})

describe("checking the result of expect", () => {
	const run = (result: (conditions: Tree<D>) => unknown) => () => generateTests({
		domain,
		expected,
		perspectives: [{
			title: "p",
			constants: {},
			variables: ["Condition.State"],
			expect: ((conditions: Tree<D>) => conditions.Condition.State === "Published" ? result(conditions) : expect(conditions)) as never,
		}],
	})

	test("a missing result is reported with the testcase ID", () => {
		assert.throws(
			run(conditions => {
				const result = expect(conditions) as Record<string, unknown>
				delete result.Delete
				return result
			}),
			/^Error: Test 2 \(perspective "p"\): expected: "Delete" is not set\.$/,
		)
		assert.throws(
			run(conditions => ({ ...expect(conditions), Edit: { Allowed: true } })),
			/Test 2 .*"Edit.Badge" is not set/,
		)
	})

	test("a value outside the declared values is reported", () => {
		assert.throws(
			run(conditions => ({ ...expect(conditions), View: { Allowed: "可", Badge: true } })),
			/Test 2 .*"可" is not a value of "View.Allowed"/,
		)
	})

	test("an undeclared result is reported", () => {
		assert.throws(run(conditions => ({ ...expect(conditions), Print: {} })), /Test 2 .*"Print" is not declared/)
	})

	test("a result that is not an object is reported", () => {
		assert.throws(run(() => undefined), /Test 2 .*the result must be an object/)
	})
})

describe("values with labels", () => {
	test("non-string values can be conditions, combined and excluded", () => {
		const tests = generateTests({
			domain: { Flag: [true, false], Count: [0, 1, null] },
			exclusions: [{ Flag: false, Count: null }, { Count: /^1$/ }],
			perspectives: [{ title: "p", constants: {}, variables: ["Flag", "Count"], expect: () => {} }],
		})
		assert.deepEqual(tests.map(t => [t.Flag, t.Count]), [[true, 0], [true, null], [false, 0]])
	})

	test("labels are used in the exported files only", () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tdt-"))
		try {
			const json = path.join(dir, "out.json")
			const markdown = path.join(dir, "out.md")
			const tests = generateTests({
				domain: { Role: values(["admin", "guest"], { admin: "管理者" }) },
				expected: { Allowed: values([true, false], { true: "可", false: "不可" }) },
				perspectives: [{
					title: "p",
					constants: {},
					variables: ["Role"],
					expect: conditions => ({ Allowed: conditions.Role === "admin" }),
				}],
				export_option: { json: { file_path: json }, markdown: { file_path: markdown } },
			})
			assert.deepEqual(tests.map(t => [t.Role, t.Allowed]), [["admin", true], ["guest", false]])
			assert.deepEqual(JSON.parse(fs.readFileSync(json, "utf8")), [
				{ ID: "1", Perspective: "p", Role: "管理者", Allowed: "可" },
				{ ID: "2", Perspective: "p", Role: "guest", Allowed: "不可" },
			])
			assert.equal(fs.readFileSync(markdown, "utf8"), [
				"|||#1|#2|",
				"|--|--|--|--|",
				"|Role|管理者|T|F|",
				"||guest|F|T|",
				"|Allowed|可|T|F|",
				"||不可|F|T|",
				"",
			].join("\n"))
		} finally {
			fs.rmSync(dir, { recursive: true, force: true })
		}
	})

	test("the JSON file of the tree output keeps the tree shape", () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tdt-"))
		try {
			const json = path.join(dir, "out.json")
			generateTests({
				domain, expected, perspectives, output: "tree",
				export_option: { json: { file_path: json } },
			})
			const written = JSON.parse(fs.readFileSync(json, "utf8"))
			assert.deepEqual(written[0].expected.Edit, { Allowed: "可", Badge: "—" })
			assert.deepEqual(written[0].conditions, { Condition: { State: "Draft", Role: "Admin" } })
		} finally {
			fs.rmSync(dir, { recursive: true, force: true })
		}
	})

	test("invalid values and labels are rejected", () => {
		const p = [{ title: "p", constants: {}, variables: [], expect: () => {} }]
		assert.throws(() => generateTests({ domain: { A: [1, "1"] }, perspectives: p }), /must differ when converted to strings/)
		assert.throws(() => generateTests({ domain: { A: [Number.NaN] }, perspectives: p }), /finite number/)
		assert.throws(() => generateTests({ domain: { A: values(["a"], { b: "x" } as never) }, perspectives: p }), /label of "A" for "b"/)
		assert.throws(() => generateTests({ domain: { A: values([]) }, perspectives: p }), /has no values/)
	})
})

describe("helpers", () => {
	test("repeatDomain repeats the same subtree under each key", () => {
		assert.deepEqual(repeatDomain(["a", "b"], { X: [1, 2] }), { a: { X: [1, 2] }, b: { X: [1, 2] } })
	})

	test("fromKeys computes one property per key", () => {
		assert.deepEqual(fromKeys(["a", "bb"], (key, index) => key.length + index), { a: 1, bb: 3 })
	})
})

describe("values loaded at runtime", () => {
	test("a string[] built at runtime can be a leaf", () => {
		const personas: string[] = JSON.parse('["alice", "bob"]')
		const tests = generateTests({
			domain: { Persona: personas, Role: ["admin"] },
			perspectives: [{ title: "p", constants: {}, variables: ["Persona"], expect: () => {} }],
		})
		assert.deepEqual(tests.map(t => t.Persona), ["alice", "bob"])
	})
})

//=============================================================================================================
//	Type-level tests (checked by `tsc`, never run)
//=============================================================================================================
function typeTests() {
	// --- expect must return every expected result, with declared values only
	const complete: Perspectives<D, E>[number]["expect"] = () =>
		fromKeys(ACTIONS, () => ({ Allowed: "unspecified", Badge: null }))
	// @ts-expect-error: "Delete" is missing
	const missing: Perspectives<D, E>[number]["expect"] = () => ({
		View: { Allowed: true, Badge: true },
		Edit: { Allowed: true, Badge: true },
	})
	// @ts-expect-error: "可" is a label, not a value
	const wrong_value: Perspectives<D, E>[number]["expect"] = () => fromKeys(ACTIONS, () => ({ Allowed: "可", Badge: null }))

	// --- the conditions given to expect are typed
	const typed_conditions: Perspectives<D, E>[number]["expect"] = (conditions, flat) => {
		const state: "Draft" | "Published" = conditions.Condition.State
		const role: "Admin" | "Guest" = flat["Condition.Role"]
		return fromKeys(ACTIONS, () => ({ Allowed: state === "Draft", Badge: role === "Admin" }))
	}

	// --- the results are typed, in both outputs
	const flat = generateTests({ domain, expected, perspectives })
	const allowed: boolean | "unspecified" = flat[0]["Edit.Allowed"]
	const role: "Admin" | "Guest" = flat[0]["Condition.Role"]
	const tree = generateTests({ domain, expected, perspectives, output: "tree" })
	const badge: boolean | null = tree[0].expected.View.Badge
	const state: "Draft" | "Published" = tree[0].conditions.Condition.State
	// @ts-expect-error: no such action
	tree[0].expected.Print

	// --- inline perspectives are inferred too
	const inline = generateTests({
		domain,
		expected: { Ok: [true, false] },
		perspectives: [{
			title: "p",
			constants: {},
			variables: ["Condition.Role"],
			expect: conditions => ({ Ok: conditions.Condition.Role === "Admin" }),
		}],
	})
	const ok: boolean = inline[0].Ok

	// --- a string[] read at runtime widens to string
	const personas: string[] = []
	const runtime = { Persona: personas, Role: ["admin", "guest"] } as const
	type R = typeof runtime
	const runtime_flat: Flat<R> = { Persona: "anyone", Role: "guest" }

	// --- paths up to 6 levels deep
	const deep = { a: { b: { c: { d: { e: { f: ["x"] } } } } } } as const
	const deep_path: Path<typeof deep> = "a.b.c.d.e.f"

	return [complete, missing, wrong_value, typed_conditions, allowed, role, badge, state, ok, runtime_flat, deep_path]
}
void typeTests
