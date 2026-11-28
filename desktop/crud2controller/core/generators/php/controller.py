"""The PHP controller of a plan: a final class that receives its service (or repository) as a promoted constructor
property, with one public method per planned method. Each one passes the call on and only converts what the plan
says: a request into the entity, a `null` into `NotFoundException`, an entity into its response
(web: core/generators/php/controller.ts).

A project is `{"input", "namespaceOf": fn(controller) -> str, "notFound": {"name", "create": fn(resource, key)}}`."""

from __future__ import annotations

import re

from ...analysis.words import camel, words
from ..plan import pascal
from ..text import LINE_WIDTH, lines, wrap
from ..texts import article, describe_method, todo_text
from .uses import PhpUses, simple


def controller_name(controller: dict) -> str:
    return pascal(controller["name"])


def property_name(controller: dict) -> str:
    return camel(controller["dependency"])


def method_name(method: dict) -> str:
    return camel(method["name"])


def docblock(text: str, indent: str, tags: list[str] | None = None) -> list[str]:
    """A docblock: on one line when it fits, else wrapped."""
    tags = tags or []
    single = f"{indent}/** {text} */"
    if len(single) <= LINE_WIDTH and not tags:
        return [single]
    return [
        f"{indent}/**",
        *(f"{indent} * {line}" for line in wrap(text, LINE_WIDTH - len(indent) - 3)),
        *([f"{indent} *", *(f"{indent} * {tag}" for tag in tags)] if tags else []),
        f"{indent} */",
    ]


def _reader(type_: dict, variable: str, field: dict) -> str | None:
    """How a property is read from outside its class: public, or with a getter; None when it cannot be."""
    getter = next(
        (
            method
            for method in type_["methods"]
            if not method["private"]
            and not method["parameters"]
            and method["name"].lower() == f"get{field['name']}".lower()
        ),
        None,
    )
    if getter:
        return f"${variable}->{getter['name']}()"
    return f"${variable}->{field['name']}" if field.get("public") is not False and not field["static"] else None


def build_object(type_: dict, variable: str, values: dict[str, str]) -> dict:
    """The statements that build an object from values: through its constructor when it takes the fields
    (`new Product(name: $request->name)`), else `new X()` and its public properties set one by one; with the fields
    that could not be set although they had a value."""
    constructor = next((method for method in type_["methods"] if method["constructor"]), None)
    if constructor and constructor["parameters"]:
        # Named arguments: a parameter without a value keeps its default, or gets null with a TODO the caller writes
        args = [
            f"{parameter['name']}: {values.get(parameter['name'], 'null')}"
            for parameter in constructor["parameters"]
            if parameter["name"] in values or "default" not in parameter
        ]
        single = f"${variable} = new {type_['name']}({', '.join(args)});"
        if len(single) + 8 <= LINE_WIDTH or len(args) < 2:
            return {"lines": [single], "unset": []}
        return {"lines": [f"${variable} = new {type_['name']}(", *(f"    {arg}," for arg in args), ");"], "unset": []}
    result = [f"${variable} = new {type_['name']}();"]
    unset: list[str] = []
    for field in type_["fields"]:
        if field["static"]:
            continue
        value = values.get(field["name"])
        if value is None:
            continue
        setter = next(
            (
                method
                for method in type_["methods"]
                if not method["private"]
                and len(method["parameters"]) == 1
                and method["name"].lower() == f"set{field['name']}".lower()
            ),
            None,
        )
        if setter:
            result.append(f"${variable}->{setter['name']}({value});")
        elif field.get("public") is not False and field.get("readonly") is not True:
            result.append(f"${variable}->{field['name']} = {value};")
        else:
            unset.append(field["name"])
    return {"lines": result, "unset": unset}


def return_object(variable: str, built: dict) -> list[str]:
    """`return new X(...)` when the object is built at once, else the statements and `return $x;`."""
    built_lines = built["lines"]
    at_once = len(built_lines) == 1 or built_lines[-1] == ");"
    # A blank line before the return of several statements, as PSR-12 tools leave it
    if not at_once:
        return [*built_lines, "", f"return ${variable};"]
    return [built_lines[0].replace(f"${variable} = ", "return ", 1), *built_lines[1:]]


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
        read = _reader(entity, variable, source) if source else None
        if not source:
            todos.append(f"// TODO: {pair['field']} gets no value: {entity['name']} has no field for it.")
        elif not read:
            todos.append(
                f"// TODO: {pair['field']} gets no value: {pair['entity']} of {entity['name']} cannot be read."
            )
        else:
            values[pair["field"]] = read
    return values, todos


def _converter(response: dict) -> str:
    """The callable that turns an entity into its response: `ProductResponse::fromEntity(...)`."""
    mapper = response["mapper"]
    if mapper and mapper["call"]["kind"] != "function":
        return f"{mapper['call']['owner']}::{mapper['call']['name']}(...)"
    return f"{response['name']}::fromEntity(...)" if response["generated"] else f"self::to{response['name']}(...)"


def _convert(response: dict, value: str) -> str:
    return re.sub(r"\(\.\.\.\)$", lambda _: f"({value})", _converter(response), count=1)


def _page_maps(type_: dict, project: dict) -> bool:
    """Whether a page type can turn its rows into something else: one the CRUD gives a `map`."""
    name = simple(type_["name"])
    return any(
        candidate["name"] == name and any(method["name"] == "map" for method in candidate["methods"])
        for candidate in project["input"]["surface"]["types"]
    )


def _body(controller: dict, method: dict, project: dict, uses: PhpUses) -> tuple[str, str | None, list[str]]:
    """The return type, its docblock tag and the statements of one method."""
    call, result, input_, output = method["call"], method["result"], method["input"], method["output"]
    args = []
    for index, parameter in enumerate(call["parameters"]):
        if input_ and index == input_["parameter"]:
            mapper = input_["mapper"]
            if mapper and mapper["call"]["kind"] != "function":
                args.append(f"{uses.name(mapper['call']['owner'])}::{mapper['call']['name']}($request)")
            else:
                args.append(f"self::to{input_['entity']['name']}($request)")
        else:
            args.append(f"{'...' if parameter['variadic'] else ''}${parameter['name']}")
    # A conversion of Mapper's code from the entity, used where the response would be built
    if (
        output["kind"] == "object"
        and output["object"]["mapper"]
        and output["object"]["mapper"]["call"]["kind"] != "function"
    ):
        uses.name(output["object"]["mapper"]["call"]["owner"])
    invocation = f"$this->{property_name(controller)}->{call['name']}({', '.join(args)})"
    uses.type(call["returns"])
    declared = call["returnsText"] or "mixed"
    if result["shape"] == "none":
        return "void" if declared == "mixed" else declared, None, [f"{invocation};"]
    response = output["object"] if output["kind"] == "object" else None
    if response and not response["generated"]:
        uses.name(response["name"])
    if method["notFound"]:
        uses.name(project["notFound"]["name"])
        names = [f"${parameter['name']}" for parameter in call["parameters"]]
        key = names[0] if len(names) == 1 else f"[{', '.join(names)}]"
        item = simple(result["item"]["name"]) if result["item"] else "mixed"
        resource = controller["resource"]["name"] if controller["resource"] else controller["component"]["name"]
        found = f"{invocation} ?? throw {project['notFound']['create'](resource, key)}"
        if not response:
            return item, None, [f"return {found};"]
        return response["name"], None, [f"$found = {found};", "", f"return {_convert(response, '$found')};"]
    if not response or not call["returns"]:
        return declared, None, [f"return {invocation};"]
    shape = result["shape"]
    if shape == "one":
        return response["name"], None, [f"return {_convert(response, invocation)};"]
    if shape == "optional":
        return (
            f"?{response['name']}",
            None,
            [f"$found = {invocation};", "", f"return $found === null ? null : {_convert(response, '$found')};"],
        )
    if shape == "many":
        # An array is mapped as it is; any other iterable is spread into one first
        rows = invocation if call["returnsText"] == "array" else f"[...{invocation}]"
        return "array", f"@return list<{response['name']}>", [f"return array_map({_converter(response)}, {rows});"]
    page = simple(call["returns"]["name"])
    if _page_maps(call["returns"], project):
        return page, f"@return {page}<{response['name']}>", [f"return {invocation}->map({_converter(response)});"]
    return (
        declared,
        None,
        [
            f"// TODO: the rows are returned as entities: {page} has no map to turn them into {response['name']}.",
            f"return {invocation};",
        ],
    )


def _method_text(controller: dict, method: dict, project: dict, uses: PhpUses) -> list[str]:
    """One public method of the controller."""
    parameters = []
    for index, parameter in enumerate(method["call"]["parameters"]):
        if method["input"] and index == method["input"]["parameter"]:
            parameters.append(f"{uses.name(method['input']['object']['name'])} $request")
            continue
        uses.type(parameter["type"])
        type_ = f"{parameter['typeText']} " if parameter["typeText"] != "" else ""
        value = f" = {parameter['default']}" if "default" in parameter else ""
        parameters.append(f"{type_}{'...' if parameter['variadic'] else ''}${parameter['name']}{value}")
    returns, tag, statements = _body(controller, method, project, uses)
    todos = [f"// {todo_text(todo, method)}" for todo in method["todos"] if todo["code"] in ("pending", "noService")]
    description = describe_method(controller, method, project["notFound"]["name"])
    return [
        "",
        *docblock(
            f"{description} Calls {controller['component']['name']}::{method['call']['name']}.",
            "    ",
            [tag] if tag else [],
        ),
        f"    public function {method_name(method)}({', '.join(parameters)}): {returns}",
        "    {",
        *(f"        {todo}" for todo in todos),
        *("" if statement == "" else f"        {statement}" for statement in statements),
        "    }",
    ]


def _entity_helper_text(input_: dict, uses: PhpUses) -> list[str]:
    """The private helper that builds the entity from a request."""
    entity, object_ = input_["entity"], input_["object"]
    uses.name(entity["name"])
    uses.name(object_["name"])
    values: dict[str, str] = {}
    todos: list[str] = []
    for pair in input_["fields"]:
        source = (
            None
            if pair["field"] is None
            else next(field for field in object_["fields"] if field["name"] == pair["field"])
        )
        read = _reader(object_, "request", source) if source else None
        if not source:
            todos.append(f"// TODO: {pair['entity']} gets no value: {object_['name']} has no field for it.")
        elif not read:
            todos.append(
                f"// TODO: {pair['entity']} gets no value: {pair['field']} of {object_['name']} cannot be read."
            )
        else:
            values[pair["entity"]] = read
    variable = camel(words(entity["name"]))
    built = build_object(entity, variable, values)
    todos += [
        f"// TODO: {field} cannot be set: {entity['name']} does not let it be set from outside."
        for field in built["unset"]
    ]
    return [
        "",
        *docblock(f"The {entity['name']} {article(object_['name'])} describes.", "    "),
        f"    private static function to{entity['name']}({object_['name']} $request): {entity['name']}",
        "    {",
        *(f"        {todo}" for todo in todos),
        *("" if line == "" else f"        {line}" for line in return_object(variable, built)),
        "    }",
    ]


def _response_helper_text(response: dict, uses: PhpUses) -> list[str]:
    """The private helper that builds a response object the user gave from the entity."""
    declaration = response["declaration"]
    entity = response["entity"]
    uses.name(entity["name"])
    variable = camel(words(entity["name"]))
    values, todos = response_values(response, variable)
    built = build_object(declaration, "response", values)
    todos += [
        f"// TODO: {field} cannot be set: {response['name']} does not let it be set from outside."
        for field in built["unset"]
    ]
    return [
        "",
        *docblock(f"The {response['name']} of {article(entity['name'])}.", "    "),
        f"    private static function to{response['name']}({entity['name']} ${variable}): {response['name']}",
        "    {",
        *(f"        {todo}" for todo in todos),
        *("" if line == "" else f"        {line}" for line in return_object("response", built)),
        "    }",
    ]


def controller_file(controller: dict, project: dict) -> str:
    """The source of a controller class."""
    namespace = project["namespaceOf"](controller)
    uses = PhpUses(namespace, project["input"]["surface"], project["input"]["objects"])
    name = controller_name(controller)
    component = uses.name(controller["component"]["name"])
    methods = [_method_text(controller, method, project, uses) for method in controller["methods"]]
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
    helpers = [_entity_helper_text(input_, uses) for input_ in inputs.values()] + [
        _response_helper_text(response, uses) for response in responses.values()
    ]
    role = f"{component}, as there is no service for it," if controller["onlyRepository"] else component
    subject = controller["resource"]["name"] if controller["resource"] else controller["component"]["name"]
    use_lines = uses.lines()
    text = lines(
        "<?php",
        "",
        "declare(strict_types=1);",
        "",
        namespace != "" and f"namespace {namespace};",
        namespace != "" and "",
        use_lines,
        len(use_lines) > 0 and "",
        docblock(
            f"Entry point of the operations on {subject}: takes what the caller gives, calls {role} and returns its "
            "result. It has nothing of HTTP: the endpoints go on top of it.",
            "",
        ),
        f"final class {name}",
        "{",
        f"    public function __construct(private readonly {component} ${property_name(controller)})",
        "    {",
        "    }",
        methods,
        helpers,
        "}",
    )
    return f"{text}\n"
