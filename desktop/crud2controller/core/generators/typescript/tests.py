"""The Vitest tests of a TypeScript controller, over a simulated CRUD: an object with one `vi.fn()` per operation
the controller calls. Each method passes the call on and returns what the CRUD gives, and a `get` or `find` that
finds nothing throws `NotFoundError` (web: core/generators/typescript/tests.ts)."""

from __future__ import annotations

import re

from ..text import lines
from .controller import absent, controller_name, method_name
from .modules import TypeScriptImports


def _simple(name: str) -> str:
    return name.split(".")[-1]


# Values of the language's own types
LITERALS = {"number": "1", "string": "'value'", "boolean": "true", "bigint": "1n", "Date": "new Date(0)"}


def _type_text(type_: dict) -> str:
    """A type as written, from its reference."""
    if type_["name"] == "[]":
        return f"{_type_text(type_['args'][0])}[]"
    if type_["name"] in ("|", "&"):
        return f" {type_['name']} ".join(_type_text(arg) for arg in type_["args"])
    if type_["args"]:
        return f"{type_['name']}<{', '.join(_type_text(arg) for arg in type_['args'])}>"
    return type_["name"]


def _sample(type_: dict | None, text: str, project: dict, imports: TypeScriptImports, depth: int = 0) -> str:
    """A value of a type for a test, written as an expression of that type."""
    if not type_:
        return "{}"
    name = _simple(type_["name"])
    args = type_["args"]
    if name in LITERALS:
        return LITERALS[name]
    if name == "|":
        option = next((item for item in args if item["name"] not in ("null", "undefined")), None)
        return _sample(option, "", project, imports, depth)
    if name == "Promise":
        return _sample(args[0] if args else None, "", project, imports, depth)
    # An empty array says its type, which strict mode cannot infer
    if name in ("[]", "Array", "ReadonlyArray"):
        # Inside a page built for its test, the cast of the page gives it its type
        if depth > 0:
            return "[]"
        imports.type(type_)
        return f"[] as {text or _type_text(type_)}"
    if re.match(r"^[\"'`]", type_["name"]):
        return type_["name"]
    declared = next(
        (candidate for candidate in project["input"]["surface"]["types"] if candidate["name"] == name), None
    )
    if declared and declared["kind"] == "enum" and declared["enumValues"]:
        first = declared["enumValues"][0]
        # A union of strings is read as an enum: its values are the strings themselves
        return first if re.match(r"^[\"']", first) else f"{imports.value(name)}.{first}"
    # A page is built for real: the controller spreads it and maps its rows; anything else only stands for itself
    if declared and any(field["name"] == "items" for field in declared["fields"]) and depth < 2:
        fields = [field for field in declared["fields"] if not field["static"] and not field.get("optional")]
        imports.type(type_)
        values = ", ".join(
            f"{field['name']}: {_sample(field['type'], field['typeText'], project, imports, depth + 1)}"
            for field in fields
        )
        return f"{{ {values} }} as unknown as {text or _type_text(type_)}"
    imports.type(type_)
    return f"{{}} as unknown as {text or _type_text(type_)}"


def _method_tests(method: dict, project: dict, imports: TypeScriptImports) -> list:
    """The tests of one method."""
    call, input_ = method["call"], method["input"]
    setup = ["const { controller, crud } = make()"]
    controller_args: list[str] = []
    crud_args: list[str] = []
    for index, parameter in enumerate(call["parameters"]):
        if input_ and index == input_["parameter"]:
            setup.append(f"const request = {{}} as unknown as {imports.type_name(input_['object']['name'])}")
            controller_args.append("request")
            crud_args.append("expect.anything()")
            continue
        if parameter["type"]:
            value = _sample(parameter["type"], parameter["typeText"], project, imports)
        else:
            value = parameter.get("default", "{}")
        setup.append(f"const {parameter['name']} = {value}")
        controller_args.append(f"...[{parameter['name']}]" if parameter["variadic"] else parameter["name"])
        crud_args.append(parameter["name"])
    crud = f"crud.{call['name']}"
    controller_call = f"controller.{method_name(method)}({', '.join(controller_args)})"
    verify = f"expect({crud}).toHaveBeenCalledWith({', '.join(crud_args)})"
    resolve = "mockResolvedValue" if call["async"] else "mockReturnValue"
    awaited = "await " if call["async"] else ""
    name = method_name(method)

    def test(title: str, body: list[str]) -> list[str]:
        return ["", f"  it('{title}', async () => {{", *(f"    {line}" for line in body), "  })"]

    if method["result"]["shape"] == "none":
        return [test(f"{name} calls {call['name']}", [*setup, f"{awaited}{controller_call}", verify])]
    if method["notFound"]:
        value = _sample(method["result"]["item"], "", project, imports)
    else:
        value = _sample(
            call["returns"], re.sub(r"^Promise<(.*)>$", r"\1", call["returnsText"], count=1), project, imports
        )
    result = f"const result = {value}"
    not_found = project["notFound"]["name"]
    if method["notFound"]:
        imports.value(not_found)
        missing = absent(call["returnsText"])
        thrown = (
            f"await expect({controller_call}).rejects.toThrow({not_found})"
            if call["async"]
            else f"expect(() => {controller_call}).toThrow({not_found})"
        )
        return [
            test(
                f"{name} returns what {call['name']} finds",
                [
                    *setup,
                    result,
                    f"{crud}.{resolve}(result)",
                    f"expect({awaited}{controller_call}).toBeDefined()",
                    verify,
                ],
            ),
            test(
                f"{name} throws NotFoundError when nothing is found", [*setup, f"{crud}.{resolve}({missing})", thrown]
            ),
        ]
    check = (
        f"expect({awaited}{controller_call}).toBeDefined()"
        if method["output"]["kind"] == "object"
        else f"expect({awaited}{controller_call}).toBe(result)"
    )
    return [
        test(f"{name} returns what {call['name']} gives", [*setup, result, f"{crud}.{resolve}(result)", check, verify])
    ]


def test_file(controller: dict, project: dict, path: str) -> str:
    """The test file of a controller."""
    name = controller_name(controller)
    imports = TypeScriptImports(
        path, project["input"]["surface"], {**project["extra"], name: project["fileOf"](controller)}
    )
    for item in ("describe", "expect", "it", "vi"):
        imports.from_package("vitest", item)
    imports.value(name)
    component = imports.type_name(controller["component"]["name"])
    called = list(dict.fromkeys(method["call"]["name"] for method in controller["methods"]))
    tests = [test for method in controller["methods"] for test in _method_tests(method, project, imports)]
    text = lines(
        f"/** Tests of {name} over a simulated {component}: each method passes the call on and returns its result. */",
        imports.lines(),
        "",
        f"/** A {name} over a {component} that only records its calls. */",
        "function make() {",
        f"  const crud = {{ {', '.join(f'{operation}: vi.fn()' for operation in called)} }}",
        f"  return {{ controller: new {name}(crud as unknown as {component}), crud }}",
        "}",
        "",
        f"describe('{name}', () => {{",
        [test[1:] if index == 0 else test for index, test in enumerate(tests)],
        "})",
    )
    return f"{text}\n"
