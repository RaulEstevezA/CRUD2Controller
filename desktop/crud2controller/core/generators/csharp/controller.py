"""The C# controller of a plan: a class that receives its service (or repository) through the constructor, with
one public method per planned method, named with `Async` when it awaits the CRUD. Each one passes the call on and
only converts what the plan says: a request into the entity, a `null` into `NotFoundException`, an entity into its
response (web: core/generators/csharp/controller.ts).

A project is `{"input", "namespaceOf": fn(controller) -> str, "notFound": {"name", "create": fn(resource, key)}}`."""

from __future__ import annotations

import re

from ...analysis.words import camel, words
from ..plan import pascal
from ..text import LINE_WIDTH, lines
from ..texts import article, describe_method, todo_text
from .types import VALUE_TYPES, CSharpUsings, csharp_type


def _simple(name: str) -> str:
    return name.split(".")[-1]


def controller_name(controller: dict) -> str:
    return pascal(controller["name"])


def field_name(controller: dict) -> str:
    """The field that holds the component: `_productService`."""
    return f"_{camel(controller['dependency'])}"


def parameter_name(controller: dict) -> str:
    """The constructor parameter that receives it: `productService`."""
    return camel(controller["dependency"])


def method_name(method: dict) -> str:
    """The method's name: `Create`, `GetAsync`, `ListByCategoryIdAsync`."""
    return f"{pascal(method['name'])}{'Async' if method['call']['async'] else ''}"


def summary(text: str, indent: str) -> str:
    """An XML documentation comment, on one line."""
    escaped = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return f"{indent}/// <summary>{escaped}</summary>"


def readable(field: dict) -> bool:
    """Whether a property can be read from outside its type."""
    return field.get("public") is not False and not field["static"]


def _settable(field: dict) -> bool:
    """Whether an object initializer can set a property."""
    return field.get("public") is not False and not field["static"] and field.get("readonly") is not True


def _empty_value(field: dict) -> str:
    type_ = field["type"]
    return "default" if type_ and type_["name"] in VALUE_TYPES and not type_.get("nullable") else "default!"


def build_object(type_: dict, values: dict[str, str], indent: str) -> dict:
    """The expression that builds an object from values: `new T(a, b)` for a positional record or a primary
    constructor, else `new T { A = a, B = b }`; with the fields that could not be set although they had a value."""
    fields = [field for field in type_["fields"] if not field["static"]]
    constructor = next((method for method in type_["methods"] if method["constructor"] and method["parameters"]), None)

    def args(items: list[str]) -> str:
        single = ", ".join(items)
        if len(single) + len(indent) + 20 <= LINE_WIDTH:
            return single
        joined = ",\n".join(f"{indent}    {item}" for item in items)
        return f"\n{joined}\n{indent}"

    if type_["kind"] == "record" and constructor:
        items = []
        for parameter in constructor["parameters"]:
            field = next((candidate for candidate in fields if candidate["name"] == parameter["name"]), None)
            value = values.get(parameter["name"])
            items.append(value if value is not None else _empty_value(field) if field else "default!")
        return {"text": f"new {type_['name']}({args(items)})", "unset": []}
    unset: list[str] = []
    assignments: list[str] = []
    for field in fields:
        value = values.get(field["name"])
        if value is None:
            continue
        if _settable(field):
            assignments.append(f"{field['name']} = {value}")
        else:
            unset.append(field["name"])
    if not assignments:
        return {"text": f"new {type_['name']}()", "unset": unset}
    single = f"new {type_['name']} {{ {', '.join(assignments)} }}"
    if len(single) + len(indent) + 8 <= LINE_WIDTH:
        return {"text": single, "unset": unset}
    body = "\n".join(f"{indent}    {item}," for item in assignments)
    return {"text": f"new {type_['name']}\n{indent}{{\n{body}\n{indent}}}", "unset": unset}


def response_values(response: dict, variable: str) -> tuple[dict[str, str], list[str]]:
    """The values of a response read from the entity in `variable`, with the `TODO`s of those it cannot."""
    entity = response["entity"]
    values: dict[str, str] = {}
    todos: list[str] = []
    for pair in response["fields"]:
        source = (
            None
            if pair["entity"] is None
            else next(field for field in entity["fields"] if field["name"] == pair["entity"])
        )
        if not source:
            todos.append(f"// TODO: {pair['field']} gets no value: {entity['name']} has no field for it.")
        elif not readable(source):
            todos.append(
                f"// TODO: {pair['field']} gets no value: {pair['entity']} of {entity['name']} cannot be read."
            )
        else:
            values[pair["field"]] = f"{variable}.{source['name']}"
    return values, todos


def _convert(response: dict, usings: CSharpUsings) -> str:
    """The conversion of an entity into a response, as a method group: `ProductResponse.From`, or a helper."""
    mapper = response["mapper"]
    # A conversion of Mapper's code: a static method, extension methods too
    if mapper and mapper["call"]["kind"] != "function":
        return f"{usings.name(mapper['call']['owner'])}.{mapper['call']['name']}"
    return f"{response['name']}.From" if response["generated"] else f"To{response['name']}"


def _page_maps(type_: dict, project: dict) -> bool:
    """Whether a page type can turn its rows into something else: one the CRUD gives a `Map`."""
    name = _simple(type_["name"])
    return any(
        candidate["name"] == name and any(method["name"] == "Map" for method in candidate["methods"])
        for candidate in project["input"]["surface"]["types"]
    )


def _value_of(type_: dict, is_async: bool) -> dict | None:
    """The type of the value a method gives, without the task around it."""
    if is_async and re.sub(r"^ValueTask$", "Task", _simple(type_["name"])) == "Task":
        return type_["args"][0] if type_["args"] else None
    return type_


def _body(controller: dict, method: dict, project: dict, usings: CSharpUsings) -> tuple[str, list[str]]:
    """The return type and the statements of one method."""
    call, result, input_, output = method["call"], method["result"], method["input"], method["output"]
    args = []
    for index, parameter in enumerate(call["parameters"]):
        if input_ and index == input_["parameter"]:
            mapper = input_["mapper"]
            if mapper and mapper["call"]["kind"] != "function":
                args.append(f"{usings.name(mapper['call']['owner'])}.{mapper['call']['name']}(request)")
            else:
                args.append(f"To{input_['entity']['name']}(request)")
        else:
            args.append(parameter["name"])
    awaited = "await " if call["async"] else ""
    invocation = f"{awaited}{field_name(controller)}.{call['name']}({', '.join(args)})"
    declared = usings.type(call["returns"]) if call["returns"] else "void"

    def task(type_: str) -> str:
        return f"Task<{type_}>" if call["async"] else type_

    if result["shape"] == "none" or not call["returns"]:
        return "Task" if call["async"] else declared, [f"{invocation};"]
    value = _value_of(call["returns"], call["async"])
    response = output["object"] if output["kind"] == "object" else None
    if response and not response["generated"]:
        usings.name(response["name"])
    if method["notFound"]:
        usings.name(project["notFound"]["name"])
        names = [parameter["name"] for parameter in call["parameters"]]
        key = names[0] if len(names) == 1 else f"new object[] {{ {', '.join(names)} }}"
        item = csharp_type({**result["item"], "nullable": False}) if result["item"] else "object"
        resource = controller["resource"]["name"] if controller["resource"] else controller["component"]["name"]
        throwing = f"{invocation} ?? throw {project['notFound']['create'](resource, key)}"
        if not response:
            return task(item), [f"return {throwing};"]
        return task(response["name"]), [f"var found = {throwing};", f"return {_convert(response, usings)}(found);"]
    if not response or not value:
        return declared, [f"return {invocation};"]
    shape = result["shape"]
    if shape == "one":
        return task(response["name"]), [f"return {_convert(response, usings)}({invocation});"]
    if shape == "optional":
        return task(f"{response['name']}?"), [
            f"var found = {invocation};",
            f"return found is null ? null : {_convert(response, usings)}(found);",
        ]
    if shape == "many":
        return task(f"List<{response['name']}>"), [
            f"return ({invocation}).Select({_convert(response, usings)}).ToList();"
        ]
    if _page_maps(value, project):
        return task(f"{value['name']}<{response['name']}>"), [
            f"return ({invocation}).Map({_convert(response, usings)});"
        ]
    return declared, [
        f"// TODO: the rows are returned as entities: {_simple(value['name'])} has no Map to turn them into {response['name']}.",
        f"return {invocation};",
    ]


def _method_text(controller: dict, method: dict, project: dict, usings: CSharpUsings) -> list[str]:
    """One public method of the controller."""
    parameters = []
    for index, parameter in enumerate(method["call"]["parameters"]):
        if method["input"] and index == method["input"]["parameter"]:
            parameters.append(f"{usings.name(method['input']['object']['name'])} request")
            continue
        type_ = usings.type(parameter["type"]) if parameter["type"] else parameter["typeText"]
        value = f" = {parameter['default']}" if "default" in parameter else ""
        parameters.append(f"{'params ' if parameter['variadic'] else ''}{type_} {parameter['name']}{value}")
    returns, statements = _body(controller, method, project, usings)
    todos = [f"// {todo_text(todo, method)}" for todo in method["todos"] if todo["code"] in ("pending", "noService")]
    description = describe_method(controller, method, project["notFound"]["name"])
    prefix = "async " if method["call"]["async"] else ""
    return [
        "",
        summary(f"{description} Calls {controller['component']['name']}.{method['call']['name']}.", "    "),
        f"    public {prefix}{returns} {method_name(method)}({', '.join(parameters)})",
        "    {",
        *(f"        {todo}" for todo in todos),
        *(f"        {line}" for statement in statements for line in statement.split("\n")),
        "    }",
    ]


def _entity_helper_text(input_: dict, usings: CSharpUsings) -> list[str]:
    """The private helper that builds the entity from a request."""
    entity, object_ = input_["entity"], input_["object"]
    usings.name(entity["name"])
    usings.name(object_["name"])
    values: dict[str, str] = {}
    todos: list[str] = []
    for pair in input_["fields"]:
        source = (
            None
            if pair["field"] is None
            else next(field for field in object_["fields"] if field["name"] == pair["field"])
        )
        if not source:
            todos.append(f"// TODO: {pair['entity']} gets no value: {object_['name']} has no field for it.")
        elif not readable(source):
            todos.append(
                f"// TODO: {pair['entity']} gets no value: {pair['field']} of {object_['name']} cannot be read."
            )
        else:
            values[pair["entity"]] = f"request.{source['name']}"
    built = build_object(entity, values, "        ")
    todos += [
        f"// TODO: {field} cannot be set: {entity['name']} does not let it be set from outside."
        for field in built["unset"]
    ]
    return [
        "",
        summary(f"The {entity['name']} {article(object_['name'])} describes.", "    "),
        f"    private static {entity['name']} To{entity['name']}({object_['name']} request)",
        "    {",
        *(f"        {todo}" for todo in todos),
        *(f"        {line}" for line in f"return {built['text']};".split("\n")),
        "    }",
    ]


def _response_helper_text(response: dict, usings: CSharpUsings) -> list[str]:
    """The private helper that builds a response object the user gave from the entity."""
    declaration = response["declaration"]
    entity = response["entity"]
    usings.name(entity["name"])
    variable = camel(words(entity["name"]))
    values, todos = response_values(response, variable)
    built = build_object(declaration, values, "        ")
    todos += [
        f"// TODO: {field} cannot be set: {response['name']} does not let it be set from outside."
        for field in built["unset"]
    ]
    return [
        "",
        summary(f"The {response['name']} of {article(entity['name'])}.", "    "),
        f"    private static {response['name']} To{response['name']}({entity['name']} {variable})",
        "    {",
        *(f"        {todo}" for todo in todos),
        *(f"        {line}" for line in f"return {built['text']};".split("\n")),
        "    }",
    ]


def controller_file(controller: dict, project: dict) -> str:
    """The source of a controller class."""
    namespace = project["namespaceOf"](controller)
    usings = CSharpUsings(namespace, project["input"]["surface"], project["input"]["objects"])
    name = controller_name(controller)
    component = usings.name(controller["component"]["name"])
    methods = [_method_text(controller, method, project, usings) for method in controller["methods"]]
    # A conversion of Mapper's code takes the place of a helper
    inputs: dict[str, dict] = {}
    for method in controller["methods"]:
        if method["input"] and not method["input"]["mapper"]:
            inputs[method["input"]["object"]["name"]] = method["input"]
    responses: dict[str, dict] = {}
    for method in controller["methods"]:
        output = method["output"]
        if output["kind"] == "object" and not output["object"]["generated"] and not output["object"]["mapper"]:
            responses[output["object"]["name"]] = output["object"]
    helpers = [_entity_helper_text(input_, usings) for input_ in inputs.values()] + [
        _response_helper_text(response, usings) for response in responses.values()
    ]
    role = f"{component}, as there is no service for it," if controller["onlyRepository"] else component
    subject = controller["resource"]["name"] if controller["resource"] else controller["component"]["name"]
    using_lines = usings.lines()
    text = lines(
        using_lines,
        len(using_lines) > 0 and "",
        namespace != "" and f"namespace {namespace};",
        namespace != "" and "",
        summary(
            f"Entry point of the operations on {subject}: takes what the caller gives, calls {role} and returns its "
            "result. It has nothing of HTTP.",
            "",
        ),
        f"public class {name}",
        "{",
        f"    private readonly {component} {field_name(controller)};",
        "",
        f"    public {name}({component} {parameter_name(controller)})",
        "    {",
        f"        {field_name(controller)} = {parameter_name(controller)};",
        "    }",
        methods,
        helpers,
        "}",
    )
    return f"{text}\n"
