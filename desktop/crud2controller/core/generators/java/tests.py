"""The JUnit 5 tests of a Java controller, over a simulated CRUD (Mockito): each method passes the call on and
returns what the CRUD gives, and a `get` or `find` that finds nothing raises `notFound`. No database and no
framework are needed to run them (web: core/generators/java/tests.ts)."""

from __future__ import annotations

import re

from ..plan import pascal
from ..text import lines
from .controller import controller_name, dependency_name, method_name
from .types import JavaImports, is_primitive, java_type


def _simple(name: str) -> str:
    return name.split(".")[-1]


def _zoned(name: str):
    def literal(imports: JavaImports) -> str:
        zone = imports.qualified("java.time.ZoneOffset")
        return f"{imports.qualified(f'java.time.{name}')}.of(2026, 1, 1, 0, 0, 0, 0, {zone}.UTC)"

    return literal


# Literal values of the JDK's own types, which cannot be mocked
LITERALS = {
    "String": lambda imports: '"value"',
    "Long": lambda imports: "1L",
    "long": lambda imports: "1L",
    "Integer": lambda imports: "1",
    "int": lambda imports: "1",
    "Short": lambda imports: "(short) 1",
    "short": lambda imports: "(short) 1",
    "Byte": lambda imports: "(byte) 1",
    "byte": lambda imports: "(byte) 1",
    "Double": lambda imports: "1.0",
    "double": lambda imports: "1.0",
    "Float": lambda imports: "1.0f",
    "float": lambda imports: "1.0f",
    "Boolean": lambda imports: "true",
    "boolean": lambda imports: "true",
    "Character": lambda imports: "'a'",
    "char": lambda imports: "'a'",
    "Object": lambda imports: '"value"',
    "BigDecimal": lambda imports: f"{imports.name('BigDecimal')}.ONE",
    "BigInteger": lambda imports: f"{imports.name('BigInteger')}.ONE",
    "UUID": lambda imports: f'{imports.name("UUID")}.fromString("00000000-0000-0000-0000-000000000001")',
    "LocalDate": lambda imports: f"{imports.name('LocalDate')}.of(2026, 1, 1)",
    "LocalDateTime": lambda imports: f"{imports.name('LocalDateTime')}.of(2026, 1, 1, 0, 0)",
    "LocalTime": lambda imports: f"{imports.name('LocalTime')}.of(12, 0)",
    "OffsetDateTime": _zoned("OffsetDateTime"),
    "ZonedDateTime": _zoned("ZonedDateTime"),
    "Instant": lambda imports: f"{imports.name('Instant')}.EPOCH",
    "Duration": lambda imports: f"{imports.name('Duration')}.ZERO",
}

# Collections, built empty or with one value
COLLECTIONS = {
    "List": "List",
    "Collection": "List",
    "Iterable": "List",
    "ArrayList": "List",
    "Set": "Set",
    "Map": "Map",
}


def _sample(type_: dict, project: dict, imports: JavaImports, depth: int = 0) -> str:
    """A value of a type for a test: a literal, a collection, a record built from values, or a mock."""
    name = _simple(type_["name"])
    args = type_["args"]
    if type_["name"] == "[]":
        return f"new {re.sub(r'<.*>', '', java_type(args[0]), count=1)}[0]"
    if name in LITERALS:
        return LITERALS[name](imports)
    if re.match(r"^[A-Z]$", name):
        return "null"
    if name in COLLECTIONS:
        factory = imports.name(COLLECTIONS[name])
        if name == "Map":
            return f"{factory}.of()"
        # `List.of(null)` throws: a type parameter gives an empty list
        item = _sample(args[0], project, imports, depth + 1) if args and depth < 2 else "null"
        return f"{factory}.of()" if item == "null" else f"{factory}.of({item})"
    if name == "Optional":
        optional = imports.name("Optional")
        return f"{optional}.of({_sample(args[0], project, imports, depth + 1)})" if args else f"{optional}.empty()"
    if name == "Stream":
        stream = imports.name("Stream")
        return f"{stream}.of({_sample(args[0], project, imports, depth + 1) if args else ''})"
    surface = project["input"]["surface"]
    if name in ("Page", "Slice") and not surface["locations"].get(name):
        impl = imports.qualified(f"org.springframework.data.domain.{name}Impl")
        return f"new {impl}<>({imports.name('List')}.of())"
    objects = project["input"]["objects"]
    candidates = [*surface["types"], *(objects["types"] if objects else [])]
    declared = next((candidate for candidate in candidates if candidate["name"] == name), None)
    if declared and declared["kind"] == "enum" and declared["enumValues"]:
        return f"{imports.name(name)}.{declared['enumValues'][0]}"
    if declared and declared["kind"] == "record" and depth < 3:
        fields = [field for field in declared["fields"] if not field["static"]]
        # A generic record (`Page<T>`) is built with the diamond
        diamond = "<>" if declared["typeParameters"] else ""
        values = ", ".join(
            _sample(field["type"], project, imports, depth + 1) if field["type"] else "null" for field in fields
        )
        return f"new {imports.name(name)}{diamond}({values})"
    # A nested type (`Order.Line`) is named through its outer type
    imports.type(type_)
    return f"mock({type_['name']}.class)"


def _any_of(type_: dict) -> str:
    """The argument matcher of a value the controller builds itself, which the test cannot hold."""
    if is_primitive(type_):
        return f"any{type_['name'][0].upper()}{type_['name'][1:]}()"
    return f"any({type_['name']}.class)"


def _test_name(method: dict, rest: str) -> str:
    """The name of a test: `getThrowsNotFoundWhenNothingIsFound`."""
    return f"{method_name(method)}{pascal(rest.split(' '))}"


def _method_tests(controller: dict, method: dict, project: dict, imports: JavaImports) -> list:
    """The tests of one method."""
    call, input_ = method["call"], method["input"]
    dependency = dependency_name(controller)
    # Values for the controller: the CRUD's arguments, or the request in place of the entity
    declarations: list[str] = []
    controller_args: list[str] = []
    crud_args: list[str] = []
    for index, parameter in enumerate(call["parameters"]):
        if input_ and index == input_["parameter"]:
            request = _sample({"name": input_["object"]["name"], "args": []}, project, imports)
            declarations.append(f"{imports.name(input_['object']['name'])} request = {request};")
            controller_args.append("request")
            crud_args.append(_any_of({"name": input_["entity"]["name"], "args": []}))
            continue
        type_ = parameter["type"] or {"name": "Object", "args": []}
        variable = parameter["name"]
        declarations.append(f"{imports.type(type_)} {variable} = {_sample(type_, project, imports)};")
        controller_args.append(variable)
        crud_args.append(variable)
    # Mockito needs matchers for every argument once one is a matcher
    matched = [arg if arg.startswith("any") else f"eq({arg})" for arg in crud_args] if input_ else crud_args
    crud_call = f"{dependency}.{call['name']}({', '.join(matched)})"
    controller_call = f"controller.{method_name(method)}({', '.join(controller_args)})"

    def test(name: str, body: list[str]) -> list[str]:
        return ["", "    @Test", f"    void {name}() {{", *(f"        {item}" for item in body), "    }"]

    if method["result"]["shape"] == "none" or not call["returns"]:
        return [
            test(
                _test_name(method, f"calls {call['name']}"),
                [*declarations, f"{controller_call};", f"verify({dependency}).{call['name']}({', '.join(matched)});"],
            )
        ]
    returns = call["returns"]
    result = f"{imports.type(returns)} result = {_sample(returns, project, imports)};"
    converted = method["output"]["kind"] == "object"
    if method["notFound"]:
        empty = f"{imports.name('Optional')}.empty()"
        return [
            test(
                _test_name(method, f"returns what {call['name']} finds"),
                [*declarations, result, f"when({crud_call}).thenReturn(result);", f"assertNotNull({controller_call});"],
            ),
            test(
                _test_name(method, "throws not found when nothing is found"),
                [
                    *declarations,
                    f"when({crud_call}).thenReturn({empty});",
                    f"assertThrows({imports.name(project['notFound']['name'])}.class, () -> {controller_call});",
                ],
            ),
        ]
    check = f"assertNotNull({controller_call});" if converted else f"assertSame(result, {controller_call});"
    return [
        test(
            _test_name(method, f"returns what {call['name']} gives"),
            [*declarations, result, f"when({crud_call}).thenReturn(result);", check],
        )
    ]


def test_file(controller: dict, project: dict) -> str:
    """The test class of a controller."""
    package_name = project["packageOf"](controller)
    imports = JavaImports(package_name, project["input"]["surface"], project["input"]["objects"])
    imports.qualified("org.junit.jupiter.api.Test")
    imports.static_import("org.junit.jupiter.api.Assertions.*")
    imports.static_import("org.mockito.Mockito.*")
    name = controller_name(controller)
    component = imports.name(controller["component"]["name"])
    dependency = dependency_name(controller)
    tests = [test for method in controller["methods"] for test in _method_tests(controller, method, project, imports)]
    text = lines(
        package_name != "" and f"package {package_name};",
        package_name != "" and "",
        imports.lines(),
        "",
        f"/** {name} over a simulated {component}: each method passes the call on and returns its result. */",
        '@SuppressWarnings("unchecked")',
        f"class {name}Test {{",
        f"    private final {component} {dependency} = mock({component}.class);",
        f"    private final {name} controller = new {name}({dependency});",
        tests,
        "}",
    )
    return f"{text}\n"
