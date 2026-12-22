import { test, describe } from "node:test"
import * as assert from "node:assert/strict"
import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import { generateTransitionTests, values, Step, StateMachine } from "../src/index"

//=============================================================================================================
//	Fixtures and helpers
//=============================================================================================================
const player = {
	initial: "Idle",
	transitions: [
		{ from: "Idle", event: "Start", to: "Running" },
		{ from: "Running", event: "Pause", to: "Paused" },
		{ from: "Paused", event: "Resume", to: "Running" },
		{ from: "Running", event: "Stop", to: "Idle" },
		{ from: "Paused", event: "Stop", to: "Idle" },
	],
} as const

/** A machine with a final state and a branch, to test dead ends */
const order = {
	initial: "Cart",
	transitions: [
		{ from: "Cart", event: "Checkout", to: "Payment" },
		{ from: "Payment", event: "Back", to: "Cart" },
		{ from: "Payment", event: "Pay", to: "Paid" },
		{ from: "Paid", event: "Ship", to: "Shipped" },
		{ from: "Paid", event: "Refund", to: "Refunded" },
	],
} as const

type AnyStep = { from: string, event: string, to: string, valid: boolean }

/** Every sequence of n + 1 consecutive transitions of a machine (independent oracle) */
function windows(machine: StateMachine, n: number): string[][] {
	const result: string[][] = []
	const extend = (window: string[], state: string) => {
		if (window.length === n + 1) {
			result.push(window)
			return
		}
		for (const t of machine.transitions.filter(t => t.from === state)) {
			extend([...window, `${t.from}-${t.event}`], t.to)
		}
	}
	for (const t of machine.transitions) {
		extend([`${t.from}-${t.event}`], t.to)
	}
	return result
}

/** Checks that every test is a valid walk from the initial state and that every window is covered */
function assertSwitchCoverage(machine: StateMachine, n: number, tests: { kind: string, steps: AnyStep[] }[]) {
	for (const t of tests.filter(t => t.kind === "valid")) {
		assert.equal(t.steps[0].from, machine.initial)
		t.steps.forEach((step, s) => {
			assert.ok(step.valid)
			assert.ok(machine.transitions.some(tr => tr.from === step.from && tr.event === step.event && tr.to === step.to))
			if (s > 0) assert.equal(step.from, t.steps[s - 1].to)
		})
	}
	const sequences = tests.filter(t => t.kind === "valid").map(t => t.steps.map(s => `${s.from}-${s.event}`))
	for (const window of windows(machine, n)) {
		const covered = sequences.some(seq =>
			seq.some((_, i) => window.every((w, k) => seq[i + k] === w)))
		assert.ok(covered, `not covered: ${window.join(" > ")}`)
	}
}

//=============================================================================================================
//	Tests
//=============================================================================================================
describe("n-switch coverage", () => {
	for (const n of [0, 1, 2, 3]) {
		test(`${n}-switch covers every sequence of ${n + 1} transitions`, () => {
			for (const machine of [player, order]) {
				assertSwitchCoverage(machine, n, generateTransitionTests({ machine, switch: n }))
			}
		})
	}

	test("0-switch is the default", () => {
		assert.deepEqual(generateTransitionTests({ machine: player }), generateTransitionTests({ machine: player, switch: 0 }))
	})

	test("a test ends at a state with no transition, and the next one starts again", () => {
		const tests = generateTransitionTests({ machine: order })
		assert.ok(tests.length >= 2)
		for (const t of tests) {
			const last = t.steps[t.steps.length - 1]
			assert.ok(["Shipped", "Refunded"].includes(last.to) || t === tests[tests.length - 1])
		}
	})

	test("tests are few and short: 0-switch of the player needs 7 steps", () => {
		const tests = generateTransitionTests({ machine: player })
		assert.deepEqual(tests.map(t => t.steps.map(s => s.event)), [
			["Start", "Pause", "Resume", "Stop", "Start", "Pause", "Stop"],
		])
		assert.deepEqual(tests[0].steps[0], { from: "Idle", event: "Start", to: "Running", valid: true })
		assert.equal(tests[0].id, "1")
		assert.equal(tests[0].kind, "valid")
	})

	test("max_steps splits the tests and still covers everything", () => {
		// The longest route needed: Start, Pause, then Resume > Pause > Resume for 2-switch
		for (const n of [0, 1, 2]) {
			const tests = generateTransitionTests({ machine: player, switch: n, max_steps: 5 })
			assert.ok(tests.length > 1)
			assert.ok(tests.every(t => t.steps.length <= 5))
			assertSwitchCoverage(player, n, tests)
		}
	})

	test("a sequence that cannot fit in max_steps is reported", () => {
		assert.throws(
			// Back > Checkout needs Checkout first: 3 steps
			() => generateTransitionTests({ machine: order, switch: 1, max_steps: 2 }),
			/^Error: The sequence Payment --Back--> Cart, Cart --Checkout--> Payment cannot be tested within max_steps \(2\)\.$/,
		)
	})

	test("the result is the same on every run", () => {
		assert.deepEqual(
			generateTransitionTests({ machine: order, switch: 2, invalid: true }),
			generateTransitionTests({ machine: order, switch: 2, invalid: true }),
		)
	})

	test("a machine without transitions has no valid test", () => {
		assert.deepEqual(generateTransitionTests({ machine: { initial: "Only", transitions: [] } }), [])
	})
})

describe("invalid events", () => {
	test("each event a state does not accept is tested once, after a shortest path to the state", () => {
		const tests = generateTransitionTests({ machine: player, invalid: true }).filter(t => t.kind === "invalid")
		assert.deepEqual(tests.map(t => t.steps.map(s => s.valid ? s.event : `${s.event}(x)`)), [
			["Pause(x)"], ["Resume(x)"], ["Stop(x)"],
			["Start", "Start(x)"], ["Start", "Resume(x)"],
			["Start", "Pause", "Start(x)"], ["Start", "Pause", "Pause(x)"],
		])
		const last = tests[3].steps[1]
		assert.deepEqual(last, { from: "Running", event: "Start", to: "Running", valid: false })
	})

	test("IDs continue after the valid tests", () => {
		const tests = generateTransitionTests({ machine: player, invalid: true })
		assert.deepEqual(tests.map(t => t.id), tests.map((_, i) => `${i + 1}`))
		assert.equal(tests[0].kind, "valid")
	})

	test("no invalid test is made without the option", () => {
		assert.ok(generateTransitionTests({ machine: player }).every(t => t.kind === "valid"))
	})

	test("an invalid event too far for max_steps is reported", () => {
		assert.throws(
			() => generateTransitionTests({ machine: order, invalid: true, max_steps: 3 }),
			/invalid event "\w+" in the state "Shipped" needs 4 steps/,
		)
	})
})

describe("expected results of each step", () => {
	const expected = {
		Screen: values(["list", "player", "dialog"], { list: "一覧", player: "再生画面", dialog: "確認" }),
		Error: [true, false],
	} as const

	test("expect is called for each step with its context, and the results are returned", () => {
		const contexts: [number, string[]][] = []
		const tests = generateTransitionTests({
			machine: player,
			invalid: true,
			expected,
			expect: (step, context) => {
				contexts.push([context.index, context.previous.map(p => p.event)])
				return { Screen: step.to === "Idle" ? "list" : "player", Error: !step.valid }
			},
		})
		assert.deepEqual(tests[0].steps[0], {
			from: "Idle", event: "Start", to: "Running", valid: true,
			expected: { Screen: "player", Error: false },
		})
		const invalid = tests.find(t => t.kind === "invalid")
		assert.deepEqual(invalid?.steps[0].expected, { Screen: "list", Error: true })
		assert.deepEqual(contexts[2], [2, ["Start", "Pause"]])
	})

	test("a missing or invalid result is reported with the test and the step", () => {
		assert.throws(
			() => generateTransitionTests({
				machine: player,
				expected,
				expect: ((step: Step) => step.event === "Resume" ? { Screen: "player" } : { Screen: "list", Error: false }) as never,
			}),
			/^Error: Test 1 step 3 \(Paused --Resume--> Running\): expected: "Error" is not set\.$/,
		)
		assert.throws(
			() => generateTransitionTests({ machine: player, expected, expect: (() => ({ Screen: "一覧", Error: false })) as never }),
			/"一覧" is not a value of "Screen"/,
		)
	})

	test("expected and expect go together", () => {
		assert.throws(() => generateTransitionTests({ machine: player, expected }), /expect is required/)
		assert.throws(() => generateTransitionTests({ machine: player, expect: (() => ({})) as never }), /expected is required/)
	})
})

describe("input validation", () => {
	test("switch and max_steps must be valid integers", () => {
		for (const n of [-1, 1.5]) {
			assert.throws(() => generateTransitionTests({ machine: player, switch: n }), /switch must be an integer/)
		}
		for (const max of [0, 2.5]) {
			assert.throws(() => generateTransitionTests({ machine: player, max_steps: max }), /max_steps must be an integer/)
		}
	})

	test("two transitions for the same event in a state are rejected", () => {
		assert.throws(() => generateTransitionTests({
			machine: { initial: "A", transitions: [{ from: "A", event: "e", to: "B" }, { from: "A", event: "e", to: "C" }] },
		}), /transition #2: the state "A" already has a transition for "e" \(#1\)/)
	})

	test("states that cannot be reached are rejected", () => {
		assert.throws(() => generateTransitionTests({
			machine: { initial: "A", transitions: [{ from: "A", event: "e", to: "B" }, { from: "X", event: "e", to: "Y" }] },
		}), /"X", "Y" cannot be reached from the initial state "A"/)
	})

	test("malformed machines are rejected", () => {
		assert.throws(() => generateTransitionTests({ machine: { initial: 1, transitions: [] } as never }), /initial must be a string/)
		assert.throws(() => generateTransitionTests({ machine: { initial: "A" } as never }), /transitions must be an array/)
		assert.throws(() => generateTransitionTests({ machine: { initial: "A", transitions: [{ from: "A", to: "B" }] } as never }), /#1 must have the strings/)
	})
})

describe("export", () => {
	test("JSON and markdown files use the labels of the expected values", () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tdt-"))
		try {
			const json = path.join(dir, "out.json")
			const markdown = path.join(dir, "out.md")
			generateTransitionTests({
				machine: { initial: "A", transitions: [{ from: "A", event: "go", to: "B" }] },
				invalid: true,
				expected: { Screen: values(["a", "b"], { a: "画面A", b: "画面B" }) },
				expect: step => ({ Screen: step.to === "A" ? "a" : "b" }),
				export_option: { json: { file_path: json }, markdown: { file_path: markdown, true_symbol: "○", false_symbol: "×" } },
			})
			assert.deepEqual(JSON.parse(fs.readFileSync(json, "utf8")), [
				{ id: "1", kind: "valid", steps: [{ from: "A", event: "go", to: "B", valid: true, expected: { Screen: "画面B" } }] },
				{ id: "2", kind: "invalid", steps: [
					{ from: "A", event: "go", to: "B", valid: true, expected: { Screen: "画面B" } },
					{ from: "B", event: "go", to: "B", valid: false, expected: { Screen: "画面B" } },
				] },
			])
			assert.equal(fs.readFileSync(markdown, "utf8"), [
				"|ID|Step|From|Event|To|Valid|Screen|",
				"|--|--|--|--|--|--|--|",
				"|1|1|A|go|B|○|画面B|",
				"|2|1|A|go|B|○|画面B|",
				"||2|B|go|B|×|画面B|",
				"",
			].join("\n"))
		} finally {
			fs.rmSync(dir, { recursive: true, force: true })
		}
	})
})

//=============================================================================================================
//	Type-level tests (checked by `tsc`, never run)
//=============================================================================================================
function typeTests() {
	const tests = generateTransitionTests({ machine: player, switch: 1 })
	const from: "Idle" | "Running" | "Paused" = tests[0].steps[0].from
	const event: "Start" | "Pause" | "Resume" | "Stop" = tests[0].steps[0].event
	// @ts-expect-error: no expected results without `expected`
	tests[0].steps[0].expected

	// An inline machine is typed without `as const`
	const inline = generateTransitionTests({
		machine: { initial: "On", transitions: [{ from: "On", event: "toggle", to: "Off" }] },
	})
	const state: "On" | "Off" = inline[0].steps[0].to

	const with_expected = generateTransitionTests({
		machine: player,
		expected: { Screen: ["list", "player"] },
		expect: step => {
			// @ts-expect-error: a typo in an event name
			if (step.event === "Strat") {}
			return { Screen: step.to === "Idle" ? "list" : "player" }
		},
	})
	const screen: "list" | "player" = with_expected[0].steps[0].expected.Screen

	generateTransitionTests({
		machine: player,
		expected: { Screen: ["list", "player"] },
		// @ts-expect-error: "Screen" is missing
		expect: () => ({}),
	})

	return [from, event, state, screen]
}
void typeTests
