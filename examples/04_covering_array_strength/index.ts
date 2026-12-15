/**
 * Covering Array Strength Example
 * 
 * By introducing the concept of Covering Array and specifying the strength for each Perspective,
 * it is possible to reduce relatively less effective test cases. 
 * If nothing is specified, it results in complete coverage.
 */
import * as path from 'path';
import { generateTests, Exclusions, Perspectives, Defaults, Test } from '../../src/index';

const domain = {
    "Given":{
        "User":{
            "Age":[
                "0-9",
                "10-19",
                "20-",
            ],
            "Job":[
                "Student",
                "Teacher",
                "Other",
            ],
            "isRegistered":[
                "True",
                "False",
            ],
            "isEmailVerified":[
                "True",
                "False",
            ],
        }
    },
    "When":[
        "Try to post comments",
    ],
    "Then":[
        "Success",
        "Failure",
        "Any",
    ],
} as const;
type ExampleDomain = typeof domain
const defaults:Defaults<ExampleDomain> = {
    "Given":{
        "User":{
            "Age":"10-19",
            "Job":"Student",
            "isRegistered":"False",
            "isEmailVerified":"False",
        }
    },
    "When":"Try to post comments",
    "Then": "Any",
};
const exclusions:Exclusions<ExampleDomain> = [
    {
        "Given.User.isRegistered" : "False",
        "Given.User.isEmailVerified" : "True",
    },
    {
        "Given.User.Age" : "0-9",
        "Given.User.Job" : "Teacher",
    },
];
const perspectives:Perspectives<ExampleDomain> = [
    {
        "title": "Only verified students or verified teachers can post comments.",
        "constants": {
        },
        "variables": [
            "Given.User.Age",
            "Given.User.Job",
            "Given.User.isRegistered",
            "Given.User.isEmailVerified",
        ],
        "expect": (test:Test<ExampleDomain>)=>{
            if(test["Given.User.isEmailVerified"] === "True" && 
                (test["Given.User.Job"] === "Student" || test["Given.User.Job"] === "Teacher")
            ){
                test["Then"] = "Success";
            }else{
                test["Then"] = "Failure";
            }
            return test
        },
        "strength" : 2,
    }
];
const tests = generateTests({
    domain,
    defaults,
    exclusions,
    perspectives,
    export_option: {
        json:{
            file_path: path.join(__dirname, '04.json'),
        },
        markdown:{
            file_path: path.join(__dirname, '04.md'),
            true_symbol: 'X',
            false_symbol: '-',
        }
    },
})
console.log(tests)
