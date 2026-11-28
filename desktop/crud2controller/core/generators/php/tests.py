"""The PHPUnit tests of a PHP controller, over a simulated CRUD (`createMock`): each method passes the call on and
returns what the CRUD gives, and a `get` or `find` that finds nothing throws `NotFoundException`. PHPUnit cannot
stand in for a final class: a controller over one gets no tests (CONTROLLERS.md says so)
(web: core/generators/php/tests.ts)."""

from __future__ import annotations

import re

from ..plan import pascal
from ..text import lines
from .controller import controller_name, method_name
from .uses import PhpUses, simple

# Values of the language's own types
LITERALS = {
    "int": "1",
    "string": "'value'",
    "float": "1.0",
    "bool": "true",
    "array": "[]",
    "iterable": "[]",
    "list": "[]",
    "mixed": "'value'",
    "DateTimeImmutable": "new \\DateTimeImmutable('2026-01-01')",
    "DateTimeInterface": "new \\DateTimeImmutable('2026-01-01')",
    "DateTime": "new \\DateTime('2026-01-01')",
}


def mockable(controller: dict) -> bool:
    """Whether PHPUnit can stand in for a component: an interface or a class that is not final."""
    declaration = controller["component"]["declaration"]
    return declaration["kind"] == "interface" or not declaration.get("final")


def _sample(type_: dict | None, project: dict, uses: PhpUses, depth: int = 0) -> str:
    """A value of a type for a test."""
    if not type_:
        return "'value'"
    name = re.sub(r"^\\", "", simple(type_["name"]), count=1)
    if type_["name"] == "|":
        option = next((option for option in type_["args"] if option["name"].lower() != "null"), None)
        return _sample(option, project, uses, depth)
    if name in LITERALS:
        return LITERALS[name]
    objects = project["input"]["objects"]
    candidates = [*project["input"]["surface"]["types"], *(objects["types"] if objects else [])]
    declared = next((candidate for candidate in candidates if candidate["name"] == name), None)
    if declared and declared["kind"] == "enum" and declared["enumValues"]:
        return f"{uses.name(name)}::{declared['enumValues'][0]}"
    if declared and declared["kind"] == "class" and not declared.get("abstract") and depth < 3:
        constructor = next((method for method in declared["methods"] if method["constructor"]), None)
        required = (
            [parameter for parameter in constructor["parameters"] if "default" not in parameter] if constructor else []
        )
        # Built for real, from values for what its constructor needs: a page is mapped, an entity read
        values = ", ".join(
            f"{parameter['name']}: {_sample(parameter['type'], project, uses, depth + 1)}" for parameter in required
        )
        return f"new {uses.name(name)}({values})"
    if declared and declared["kind"] != "enum":
        return f"$this->createStub({uses.name(name)}::class)"
    return "'value'"


def _method_tests(method: dict, project: dict, uses: PhpUses, component: str, controller_class: str) -> list:
    """The tests of one method."""
    call, input_ = method["call"], method["input"]
    setup: list[str] = []
    controller_args: list[str] = []
    crud_args: list[str] = []
    for index, parameter in enumerate(call["parameters"]):
        if input_ and index == input_["parameter"]:
            setup.append(f"$request = {_sample({'name': input_['object']['name'], 'args': []}, project, uses)};")
            controller_args.append("$request")
            crud_args.append(f"$this->isInstanceOf({uses.name(input_['entity']['name'])}::class)")
            continue
        setup.append(f"${parameter['name']} = {_sample(parameter['type'], project, uses)};")
        controller_args.append(f"${parameter['name']}")
        crud_args.append(f"${parameter['name']}")
    with_args = f"->with({', '.join(crud_args)})" if crud_args else ""
    expect_call = f"$crud->expects($this->once())->method('{call['name']}'){with_args}"
    controller_call = f"$controller->{method_name(method)}({', '.join(controller_args)})"

    def name(rest: str) -> str:
        return f"test{pascal([*method['name'], *rest.split(' ')])}"

    # A test that checks no call of the CRUD stubs it: PHPUnit asks for a stub where nothing is expected
    def test(title: str, body: list[str], expects: bool = True) -> list[str]:
        return [
            "",
            f"    public function {title}(): void",
            "    {",
            f"        $crud = $this->{'createMock' if expects else 'createStub'}({component}::class);",
            *(f"        {line}" for line in body),
            "    }",
        ]

    build = f"$controller = new {controller_class}($crud);"
    if method["result"]["shape"] == "none":
        return [test(name(f"calls {call['name']}"), [*setup, f"{expect_call};", build, f"{controller_call};"])]
    not_found = project["notFound"]["name"]
    if method["notFound"]:
        uses.name(not_found)
        return [
            test(
                name(f"returns what {call['name']} finds"),
                [
                    *setup,
                    f"{expect_call}->willReturn({_sample(method['result']['item'], project, uses)});",
                    build,
                    f"self::assertNotNull({controller_call});",
                ],
            ),
            test(
                name("throws not found when nothing is found"),
                [
                    *setup,
                    f"$crud->method('{call['name']}')->willReturn(null);",
                    build,
                    f"$this->expectException({not_found}::class);",
                    f"{controller_call};",
                ],
                False,
            ),
        ]
    result = f"$result = {_sample(call['returns'], project, uses)};"
    check = (
        f"self::assertNotNull({controller_call});"
        if method["output"]["kind"] == "object"
        else f"self::assertSame($result, {controller_call});"
    )
    return [
        test(
            name(f"returns what {call['name']} gives"),
            [*setup, result, f"{expect_call}->willReturn($result);", build, check],
        )
    ]


def test_file(controller: dict, project: dict, namespace: str) -> str:
    """The test class of a controller over a component PHPUnit can stand in for."""
    uses = PhpUses(namespace, project["input"]["surface"], project["input"]["objects"])
    uses.qualified("PHPUnit\\Framework\\TestCase")
    name = controller_name(controller)
    uses.qualified(f"{project['namespaceOf'](controller)}\\{name}")
    component = uses.name(controller["component"]["name"])
    tests = [test for method in controller["methods"] for test in _method_tests(method, project, uses, component, name)]
    text = lines(
        "<?php",
        "",
        "declare(strict_types=1);",
        "",
        f"namespace {namespace};",
        "",
        uses.lines(),
        "",
        f"/** {name} over a simulated {component}: each method passes the call on and returns its result. */",
        f"final class {name}Test extends TestCase",
        "{",
        [test[1:] if index == 0 else test for index, test in enumerate(tests)],
        "}",
    )
    return f"{text}\n"
