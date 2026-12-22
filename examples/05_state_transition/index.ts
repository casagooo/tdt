/**
 * State Transition Example
 *
 * Generates tests from a state machine that cover every sequence of 2 consecutive transitions (1-switch),
 * plus one test for each event that a state does not accept.
 * Each step has typed expected results, and the tests are exported with their labels.
 */
import * as path from 'path';
import { generateTransitionTests, values } from '../../src/index';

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

const tests = generateTransitionTests({
    machine,
    switch: 1,
    invalid: true,
    expected: {
        "Screen": values(["list", "player"], { list: "List", player: "Player" }),
        "ErrorShown": values([true, false], { true: "Yes", false: "No" }),
    },
    expect: (step) => ({
        "Screen": step.to === "Idle" ? "list" : "player",
        "ErrorShown": !step.valid,
    }),
    export_option: {
        json: {
            file_path: path.join(__dirname, '05.json'),
        },
        markdown: {
            file_path: path.join(__dirname, '05.md'),
            true_symbol: 'X',
            false_symbol: '-',
        },
    },
});
console.dir(tests, { depth: null });
