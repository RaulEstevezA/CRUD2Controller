"""The pytest tests of a Python controller, over a simulated CRUD (`unittest.mock.create_autospec`): each method
passes the call on and returns what the CRUD gives, and a `get` or `find` that finds nothing raises
`NotFoundError`. Asynchronous methods run with `asyncio.run`, so no plugin is needed
(web: core/generators/python/tests.ts)."""

from __future__ import annotations

import re

from ...analysis.words import words
from ..text import lines
from .controller import controller_name, method_name, snake
from .modules import PythonImports


def _simple(name: str) -> str:
    return name.split(".")[-1]


def _standard(module: str, name: str, value: str):
    def literal(imports: PythonImports) -> str:
        imports.from_(module, name)
        return value

    return literal


# Values of the builtin and standard types
LITERALS = {
    "int": lambda imports: "1",
    "str": lambda imports: '"value"',
    "float": lambda imports: "1.0",
    "bool": lambda imports: "True",
    "bytes": lambda imports: 'b"value"',
    "Decimal": _standard("decimal", "Decimal", 'Decimal("1")'),
    "UUID": _standard("uuid", "UUID", "UUID(int=1)"),
    "datetime": _standard("datetime", "datetime", "datetime(2026, 1, 1)"),
    "date": _standard("datetime", "date", "date(2026, 1, 1)"),
}


def _sample(type_: dict | None, project: dict, imports: PythonImports, depth: int = 0) -> str:
    """A value of a type for a test: a literal, a collection, a dataclass built from values, or a `Mock`."""
    if not type_:
        return "Mock()"
    name = re.sub(r"[\"']$", "", re.sub(r"^[\"']", "", _simple(type_["name"]), count=1), count=1)
    args = type_["args"]
    if name in LITERALS:
        return LITERALS[name](imports)
    if name == "|":
        return _sample(next((option for option in args if option["name"] != "None"), None), project, imports, depth)
    if name == "Optional":
        return _sample(args[0] if args else None, project, imports, depth)
    if re.match(r"^(list|Sequence|Iterable|set|frozenset|tuple)$", name):
        item = _sample(args[0], project, imports, depth + 1) if args and depth < 2 else None
        if name in ("set", "frozenset"):
            return f"{{{item}}}" if item else "set()"
        if name == "tuple":
            return f"({item},)" if item else "()"
        return f"[{item}]" if item else "[]"
    if re.match(r"^(dict|Mapping)$", name):
        return "{}"
    declared = next(
        (candidate for candidate in project["input"]["surface"]["types"] if candidate["name"] == name), None
    )
    if declared and declared["kind"] == "enum" and declared["enumValues"]:
        return f"{imports.name(name)}.{declared['enumValues'][0]}"
    # A page of the CRUD is built for real: the controller rebuilds it with `replace`. Anything else is a `Mock`
    page = (
        declared is not None
        and any(_simple(annotation["name"]) == "dataclass" for annotation in declared["annotations"])
        and any(field["name"] == "items" for field in declared["fields"])
    )
    if declared and page and depth < 3:
        values = [
            f"{field['name']}={_sample(field['type'], project, imports, depth + 1)}"
            for field in declared["fields"]
            if not field["static"]
        ]
        return f"{imports.name(name)}({', '.join(values)})"
    return "Mock()"


def _method_tests(method: dict, project: dict, imports: PythonImports) -> list:
    """The tests of one method."""
    call, input_ = method["call"], method["input"]
    setup = ["controller, crud = make()"]
    controller_args: list[str] = []
    crud_args: list[str] = []
    for index, parameter in enumerate(call["parameters"]):
        if input_ and index == input_["parameter"]:
            setup.append("request = Mock()")
            controller_args.append("request")
            crud_args.append("ANY")
            imports.from_("unittest.mock", "ANY")
            continue
        setup.append(f"{parameter['name']} = {_sample(parameter['type'], project, imports)}")
        argument = f"*[{parameter['name']}]" if parameter["variadic"] else parameter["name"]
        controller_args.append(argument)
        crud_args.append(argument)
    if call["async"]:
        imports.module("asyncio")
    controller_call = f"controller.{method_name(method)}({', '.join(controller_args)})"
    if call["async"]:
        controller_call = f"asyncio.run({controller_call})"
    crud = f"crud.{call['name']}"
    verify = f"{crud}.assert_called_once_with({', '.join(crud_args)})"

    def test(name: str, body: list[str]) -> list[str]:
        return ["", "", f"def test_{method_name(method)}_{name}() -> None:", *(f"    {line}" for line in body)]

    if method["result"]["shape"] == "none":
        return [test(f"calls_{call['name']}", [*setup, controller_call, verify])]
    returned = (
        method["result"]["item"] if method["result"]["shape"] == "optional" and method["notFound"] else call["returns"]
    )
    result = f"{crud}.return_value = result = {_sample(returned, project, imports)}"
    if method["notFound"]:
        imports.module("pytest")
        imports.name(project["notFound"]["name"])
        return [
            test(
                f"returns_what_{call['name']}_finds", [*setup, result, f"assert {controller_call} is not None", verify]
            ),
            test(
                "raises_not_found_when_nothing_is_found",
                [
                    *setup,
                    f"{crud}.return_value = None",
                    f"with pytest.raises({project['notFound']['name']}):",
                    f"    {controller_call}",
                ],
            ),
        ]
    check = (
        f"assert {controller_call} is not None"
        if method["output"]["kind"] == "object"
        else f"assert {controller_call} is result"
    )
    return [test(f"returns_what_{call['name']}_gives", [*setup, result, check, verify])]


def test_file(controller: dict, project: dict) -> str:
    """The test module of a controller."""
    imports = PythonImports("", project["input"]["surface"], project["extra"])
    imports.from_("unittest.mock", "Mock")
    imports.from_("unittest.mock", "create_autospec")
    name = controller_name(controller)
    imports.from_(project["moduleOf"](controller), name)
    component = imports.name(controller["component"]["name"])
    tests = [test for method in controller["methods"] for test in _method_tests(method, project, imports)]
    text = lines(
        f'"""Tests of {name} over a simulated {component}: each method passes the call on and returns its result."""',
        "",
        imports.lines(),
        "",
        "",
        f"def make() -> tuple[{name}, Mock]:",
        f'    """A {name} over a {component} that only records its calls."""',
        f"    crud = create_autospec({component}, instance=True)",
        f"    return {name}(crud), crud",
        tests,
    )
    return f"{text}\n"


def test_module(controller: dict) -> str:
    """The name of a controller's test module: `test_product_controller`."""
    return f"test_{snake(words(controller_name(controller)))}"
