"""The xUnit tests of a C# controller, over a simulated CRUD (NSubstitute): each method passes the call on and
returns what the CRUD gives, and a `get` or `find` that finds nothing throws `NotFoundException`. NSubstitute
simulates interfaces and abstract classes; a controller over a concrete class gets no tests, as its methods cannot
be replaced (CONTROLLERS.md says so) (web: core/generators/csharp/tests.ts)."""

from __future__ import annotations

from ..plan import pascal
from ..text import lines
from .controller import controller_name, method_name
from .types import CSharpUsings, csharp_type


def _simple(name: str) -> str:
    return name.split(".")[-1]


# Values of the language's own types
LITERALS = {
    "int": "1", "long": "1L", "short": "(short)1", "byte": "(byte)1", "bool": "true", "decimal": "1m",
    "double": "1.0", "float": "1.0f", "char": "'a'", "string": '"value"', "Guid": "Guid.Empty",
    "DateTime": "DateTime.UnixEpoch", "DateTimeOffset": "DateTimeOffset.UnixEpoch", "DateOnly": "DateOnly.MinValue",
    "TimeOnly": "TimeOnly.MinValue", "TimeSpan": "TimeSpan.Zero", "object": "new object()",
}  # fmt: skip

LISTS = {"List", "IList", "IReadOnlyList", "IEnumerable", "ICollection", "IReadOnlyCollection"}


def mockable(controller: dict) -> bool:
    """Whether a component can be simulated: an interface, or an abstract class."""
    declaration = controller["component"]["declaration"]
    return declaration["kind"] == "interface" or bool(declaration.get("abstract"))


def _sample(type_: dict | None, project: dict, usings: CSharpUsings, depth: int = 0) -> str:
    """A value of a type for a test."""
    if not type_:
        return "default!"
    name = _simple(type_["name"])
    args = type_["args"]
    if name in LITERALS:
        return LITERALS[name]
    if name == "[]":
        return f"Array.Empty<{usings.type(args[0])}>()"
    if name in LISTS:
        return f"new List<{usings.type(args[0]) if args else 'object'}>()"
    if name in ("Dictionary", "IDictionary", "IReadOnlyDictionary"):
        return f"new Dictionary<{', '.join(usings.type(arg) for arg in args)}>()"
    objects = project["input"]["objects"]
    candidates = [*project["input"]["surface"]["types"], *(objects["types"] if objects else [])]
    declared = next((candidate for candidate in candidates if candidate["name"] == name), None)
    if declared and declared["kind"] == "enum" and declared["enumValues"]:
        return f"{usings.name(name)}.{declared['enumValues'][0]}"
    text = usings.type({**type_, "nullable": False})
    abstract = bool(declared and (declared["kind"] == "interface" or declared.get("abstract")))
    if declared and depth < 3:
        constructor = next(
            (method for method in declared["methods"] if method["constructor"] and method["parameters"]), None
        )
        # A positional record or a class with a primary constructor is built from values; a class with properties
        # as it is. The generic parameters of the type (`Page<T>`) stand for the arguments of this use
        bound = {
            parameter: args[index] for index, parameter in enumerate(declared["typeParameters"]) if index < len(args)
        }

        def bind(ref: dict | None) -> dict | None:
            if not ref:
                return ref
            return bound.get(ref["name"]) or {**ref, "args": [bind(arg) for arg in ref["args"]]}

        if constructor:
            values = ", ".join(
                _sample(bind(parameter["type"]), project, usings, depth + 1) for parameter in constructor["parameters"]
            )
            return f"new {text}({values})"
        if not abstract:
            return f"new {text}()"
    if abstract:
        usings.namespace("NSubstitute")
        return f"Substitute.For<{text}>()"
    return "default!"


def _method_tests(method: dict, project: dict, usings: CSharpUsings) -> list:
    """The tests of one method."""
    call, input_ = method["call"], method["input"]
    setup: list[str] = []
    controller_args: list[str] = []
    crud_args: list[str] = []
    for index, parameter in enumerate(call["parameters"]):
        if input_ and index == input_["parameter"]:
            setup.append(f"var request = {_sample({'name': input_['object']['name'], 'args': []}, project, usings)};")
            controller_args.append("request")
            crud_args.append(f"Arg.Any<{usings.name(input_['entity']['name'])}>()")
            continue
        type_ = usings.type(parameter["type"]) if parameter["type"] else "object"
        setup.append(f"{type_} {parameter['name']} = {_sample(parameter['type'], project, usings)};")
        controller_args.append(parameter["name"])
        crud_args.append(parameter["name"])
    crud_call = f"crud.{call['name']}({', '.join(crud_args)})"
    awaited = "await " if call["async"] else ""
    controller_call = f"controller.{method_name(method)}({', '.join(controller_args)})"

    def name(rest: str) -> str:
        return f"{method_name(method)}{pascal(rest.split(' '))}"

    def test(title: str, body: list[str]) -> list[str]:
        returns = "async Task" if call["async"] else "void"
        return [
            "",
            "    [Fact]",
            f"    public {returns} {title}()",
            "    {",
            *(f"        {line}" for line in body),
            "    }",
        ]

    if method["result"]["shape"] == "none" or not call["returns"]:
        return [
            test(
                name(f"calls {call['name']}"),
                [
                    *setup,
                    f"{awaited}{controller_call};",
                    f"{awaited}crud.Received(1).{call['name']}({', '.join(crud_args)});",
                ],
            )
        ]
    returns = call["returns"]
    value = (returns["args"][0] if returns["args"] else None) if call["async"] else returns
    not_found = project["notFound"]["name"]
    if method["notFound"]:
        usings.name(not_found)
        missing = f"({csharp_type(value) if value else 'object?'})null"
        thrown = (
            f"await Assert.ThrowsAsync<{not_found}>(() => {controller_call});"
            if call["async"]
            else f"Assert.Throws<{not_found}>(() => {controller_call});"
        )
        return [
            test(
                name(f"returns what {call['name']} finds"),
                [
                    *setup,
                    f"{crud_call}.Returns({_sample(method['result']['item'], project, usings)});",
                    f"Assert.NotNull({awaited}{controller_call});",
                ],
            ),
            test(name("throws not found when nothing is found"), [*setup, f"{crud_call}.Returns({missing});", thrown]),
        ]
    result = f"var result = {_sample(value, project, usings)};"
    check = (
        f"Assert.NotNull({awaited}{controller_call});"
        if method["output"]["kind"] == "object"
        else f"Assert.Equal(result, {awaited}{controller_call});"
    )
    return [test(name(f"returns what {call['name']} gives"), [*setup, result, f"{crud_call}.Returns(result);", check])]


def test_file(controller: dict, project: dict, namespace: str) -> str:
    """The test class of a controller over a component that can be simulated."""
    usings = CSharpUsings(namespace, project["input"]["surface"], project["input"]["objects"])
    usings.namespace("NSubstitute")
    usings.namespace("Xunit")
    usings.namespace(project["namespaceOf"](controller))
    name = controller_name(controller)
    component = usings.name(controller["component"]["name"])
    tests = [test for method in controller["methods"] for test in _method_tests(method, project, usings)]
    text = lines(
        usings.lines(),
        "",
        f"namespace {namespace};",
        "",
        f"/// <summary>{name} over a simulated {component}: each method passes the call on and returns its result.</summary>",
        f"public class {name}Tests",
        "{",
        f"    private readonly {component} crud = Substitute.For<{component}>();",
        f"    private readonly {name} controller;",
        "",
        f"    public {name}Tests()",
        "    {",
        f"        controller = new {name}(crud);",
        "    }",
        tests,
        "}",
    )
    return f"{text}\n"
