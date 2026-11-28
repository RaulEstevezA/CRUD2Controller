"""The TypeScript controller of a plan: a class that receives its service (or repository) as a constructor
parameter property, with one method per planned method. Each one passes the call on, awaiting it when the CRUD is
asynchronous, and only converts what the plan says: a request into the entity, a missing value into
`NotFoundError`, an entity into its response (web: core/generators/typescript/controller.ts).

A project is `{"input", "fileOf": fn(controller) -> str, "extra": {name: file},
"notFound": {"name", "create": fn(resource, key) -> str}}`."""

from __future__ import annotations

import re

from ...analysis.words import camel, words
from ..plan import pascal
from ..text import LINE_WIDTH, lines, wrap
from ..texts import article, describe_method, todo_text
from .modules import TypeScriptImports


def _simple(name: str) -> str:
    return name.split(".")[-1]


def controller_name(controller: dict) -> str:
    return pascal(controller["name"])


def dependency_name(controller: dict) -> str:
    return camel(controller["dependency"])


def method_name(method: dict) -> str:
    return camel(method["name"])


def response_function(response: dict) -> str:
    """The function that turns an entity into its generated response: `toProductResponse`."""
    return f"to{response['name']}"


def _mapper_reference(conversion: dict, imports: TypeScriptImports) -> str:
    """A conversion of Mapper's code as a function to call: `mapUserDtoToUser`, `UserDtoMapper.toUser`."""
    call = conversion["call"]
    if call["kind"] == "function":
        return imports.value(call["name"])
    return f"{imports.value(call['owner'])}.{call['name']}"


def jsdoc(text: str, indent: str) -> list[str]:
    """A documentation comment: on one line when it fits, else wrapped."""
    single = f"{indent}/** {text} */"
    if len(single) <= LINE_WIDTH:
        return [single]
    return [
        f"{indent}/**",
        *(f"{indent} * {line}" for line in wrap(text, LINE_WIDTH - len(indent) - 3)),
        f"{indent} */",
    ]


def absent(text: str) -> str:
    """The value that stands for "nothing found" in a type: `null` or `undefined`."""
    return "undefined" if re.search(r"\bundefined\b", text) and not re.search(r"\bnull\b", text) else "null"


def readable(field: dict) -> bool:
    """Whether a field can be read from outside its class."""
    return field.get("public") is not False and not field["static"]


def is_class(type_: dict) -> bool:
    """A type of the CRUD as a value: a class can be built with `new`, an interface or a type cannot."""
    return type_["kind"] == "class"


def _literal(pairs: list[dict]) -> dict:
    """The object literal of some values, with a `TODO` for each field without one."""
    given = [pair for pair in pairs if pair["value"] is not None]
    body = ", ".join(
        pair["name"] if pair["value"] == pair["name"] else f"{pair['name']}: {pair['value']}" for pair in given
    )
    return {
        "text": "{}" if not given else f"{{ {body} }}",
        "todos": [f"// {pair['todo']}" for pair in pairs if pair["value"] is None],
        "complete": len(given) == len(pairs),
    }


def _build(type_: dict, value: dict) -> str:
    """The expression that builds an object of a type from a literal: `Object.assign(new Product(), {...})` for a
    class."""
    constructor = next((method for method in type_["methods"] if method["constructor"]), None)
    needs_args = bool(constructor) and any(
        not parameter.get("optional") and "default" not in parameter for parameter in constructor["parameters"]
    )
    if is_class(type_) and not needs_args:
        return f"Object.assign(new {type_['name']}(), {value['text']})"
    # An interface, or a class whose constructor takes values: the literal stands for it; a missing field is a TODO
    return value["text"] if value["complete"] and not is_class(type_) else f"{value['text']} as {type_['name']}"


def _entity_helper_text(input_: dict, imports: TypeScriptImports) -> list[str]:
    """The function that turns a request into the entity."""
    entity, object_ = input_["entity"], input_["object"]
    imports.type_name(object_["name"])
    if is_class(entity):
        imports.value(entity["name"])
    else:
        imports.type_name(entity["name"])
    pairs = []
    for pair in input_["fields"]:
        source = (
            None
            if pair["field"] is None
            else next(field for field in object_["fields"] if field["name"] == pair["field"])
        )
        pairs.append(
            {
                "name": pair["entity"],
                "value": f"request.{source['name']}" if source and readable(source) else None,
                "todo": f"TODO: {pair['entity']} gets no value: {object_['name']} has no field for it.",
            }
        )
    value = _literal(pairs)
    return [
        "",
        *jsdoc(f"The {entity['name']} {article(object_['name'])} describes.", ""),
        f"function to{entity['name']}(request: {object_['name']}): {entity['name']} {{",
        *(f"  {todo}" for todo in value["todos"]),
        f"  return {_build(entity, value)}",
        "}",
    ]


def response_literal(response: dict, variable: str) -> dict:
    """The literal of a response read from the entity in `variable`, with its `TODO`s."""
    entity = response["entity"]
    pairs = []
    for pair in response["fields"]:
        source = (
            None
            if pair["entity"] is None
            else next(field for field in entity["fields"] if field["name"] == pair["entity"])
        )
        pairs.append(
            {
                "name": pair["field"],
                "value": f"{variable}.{source['name']}" if source and readable(source) else None,
                "todo": f"TODO: {pair['field']} gets no value: {entity['name']} has no field for it.",
            }
        )
    return _literal(pairs)


def _response_helper_text(response: dict, imports: TypeScriptImports) -> list[str]:
    """The function that builds a response object the user gave from the entity."""
    declaration = response["declaration"]
    entity = response["entity"]
    imports.type_name(entity["name"])
    if is_class(declaration):
        imports.value(response["name"])
    else:
        imports.type_name(response["name"])
    variable = camel(words(entity["name"]))
    value = response_literal(response, variable)
    return [
        "",
        *jsdoc(f"The {response['name']} of {article(entity['name'])}.", ""),
        f"function {response_function(response)}({variable}: {entity['name']}): {response['name']} {{",
        *(f"  {todo}" for todo in value["todos"]),
        f"  return {_build(declaration, value)}",
        "}",
    ]


def _page_items(type_: dict, project: dict) -> bool:
    """Whether a page type of the CRUD keeps its rows in `items`, so the controller can return the same page of
    responses."""
    name = _simple(type_["name"])
    declared = next(
        (candidate for candidate in project["input"]["surface"]["types"] if candidate["name"] == name), None
    )
    return declared is not None and any(field["name"] == "items" for field in declared["fields"])


def _item_text(text: str) -> str:
    """The type of the value inside a promise and without its absence: `Promise<Product | null>` gives `Product`."""
    inner = re.sub(r"^Promise<(.*)>$", r"\1", text, count=1)
    parts = [part.strip() for part in inner.split("|")]
    return " | ".join(part for part in parts if part not in ("null", "undefined"))


def _body(controller: dict, method: dict, project: dict, imports: TypeScriptImports) -> tuple[str | None, list[str]]:
    """The return type and the statements of one method."""
    call, result, input_, output = method["call"], method["result"], method["input"], method["output"]
    args = []
    for index, parameter in enumerate(call["parameters"]):
        if input_ and index == input_["parameter"]:
            function = (
                _mapper_reference(input_["mapper"], imports) if input_["mapper"] else f"to{input_['entity']['name']}"
            )
            args.append(f"{function}(request)")
        else:
            args.append(f"...{parameter['name']}" if parameter["variadic"] else parameter["name"])
    awaited = "await " if call["async"] else ""
    invocation = f"{awaited}this.{dependency_name(controller)}.{call['name']}({', '.join(args)})"
    imports.type(call["returns"])
    declared = call["returnsText"] if call["returns"] else None

    def wrapped(type_: str) -> str:
        return f"Promise<{type_}>" if call["async"] else type_

    if result["shape"] == "none":
        return declared, [invocation]
    response = output["object"] if output["kind"] == "object" else None
    # The function that turns an entity into its response: a conversion of Mapper's code, or the one written
    converter = ""
    if response:
        converter = (
            _mapper_reference(response["mapper"], imports) if response["mapper"] else response_function(response)
        )

    def convert(value: str) -> str:
        return f"{converter}({value})"

    if response and response["generated"] and not response["mapper"]:
        imports.value(response_function(response))
    # The type of the response is written in the signature, whoever builds it
    if response:
        imports.type_name(response["name"])
    if method["notFound"]:
        imports.value(project["notFound"]["name"])
        names = [parameter["name"] for parameter in call["parameters"]]
        key = names[0] if len(names) == 1 else f"[{', '.join(names)}]"
        item = "unknown"
        if result["item"]:
            imports.type(result["item"])
            item = _item_text(call["returnsText"])
        resource = controller["resource"]["name"] if controller["resource"] else controller["component"]["name"]
        return wrapped(response["name"] if response else item), [
            f"const found = {invocation}",
            f"if (found === null || found === undefined) throw {project['notFound']['create'](resource, key)}",
            f"return {convert('found') if response else 'found'}",
        ]
    if not response or not call["returns"]:
        return declared, [f"return {invocation}"]
    shape = result["shape"]
    if shape == "one":
        return wrapped(response["name"]), [f"return {convert(invocation)}"]
    if shape == "optional":
        return wrapped(f"{response['name']} | null"), [
            f"const found = {invocation}",
            f"return found === null || found === undefined ? null : {convert('found')}",
        ]
    if shape == "many":
        return wrapped(f"{response['name']}[]"), [f"return ({invocation}).map({converter})"]
    returns = call["returns"]
    page_type = (returns["args"][0] if returns["args"] else None) if call["async"] else returns
    if page_type and _page_items(page_type, project):
        return wrapped(f"{page_type['name']}<{response['name']}>"), [
            f"const page = {invocation}",
            f"return {{ ...page, items: page.items.map({converter}) }}",
        ]
    return declared, [
        f"// TODO: the rows are returned as entities: {_simple(returns['name'])} has no items to turn into {response['name']}.",
        f"return {invocation}",
    ]


def _method_text(controller: dict, method: dict, project: dict, imports: TypeScriptImports) -> list[str]:
    """The source of a controller method."""
    parameters = []
    for index, parameter in enumerate(method["call"]["parameters"]):
        if method["input"] and index == method["input"]["parameter"]:
            parameters.append(f"request: {imports.type_name(method['input']['object']['name'])}")
            continue
        imports.type(parameter["type"])
        has_default = "default" in parameter
        optional = "?" if parameter.get("optional") and not has_default else ""
        type_ = f": {parameter['typeText']}" if parameter["typeText"] != "" else ""
        value = f" = {parameter['default']}" if has_default else ""
        parameters.append(f"{'...' if parameter['variadic'] else ''}{parameter['name']}{optional}{type_}{value}")
    returns, statements = _body(controller, method, project, imports)
    todos = [f"// {todo_text(todo, method)}" for todo in method["todos"] if todo["code"] in ("pending", "noService")]
    description = describe_method(controller, method, project["notFound"]["name"])
    prefix = "async " if method["call"]["async"] else ""
    annotation = f": {returns}" if returns else ""
    return [
        "",
        *jsdoc(f"{description} Calls {controller['component']['name']}.{method['call']['name']}.", "  "),
        f"  {prefix}{method_name(method)}({', '.join(parameters)}){annotation} {{",
        *(f"    {todo}" for todo in todos),
        *(f"    {statement}" for statement in statements),
        "  }",
    ]


def controller_file(controller: dict, project: dict) -> str:
    """The source of a controller file."""
    imports = TypeScriptImports(project["fileOf"](controller), project["input"]["surface"], project["extra"])
    name = controller_name(controller)
    nest = project["input"]["settings"]["container"] == "nestjs"
    # Nest finds what to inject by the class at run time: a class component is imported as a value there.
    # An interface has no class to find: it needs a token, which is the user's to choose
    component_name = controller["component"]["name"]
    injectable = nest and controller["component"]["declaration"]["kind"] == "class"
    component = imports.value(component_name) if injectable else imports.type_name(component_name)
    token = (
        f"  // TODO: Nest cannot inject the interface {component_name} by its type: give it a token with @Inject."
        if nest and not injectable
        else None
    )
    methods = [_method_text(controller, method, project, imports) for method in controller["methods"]]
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
    helpers = [_entity_helper_text(input_, imports) for input_ in inputs.values()] + [
        _response_helper_text(response, imports) for response in responses.values()
    ]
    if nest:
        imports.from_package("@nestjs/common", "Injectable")
    role = f"{component}, as there is no service for it," if controller["onlyRepository"] else component
    subject = controller["resource"]["name"] if controller["resource"] else component_name
    text = lines(
        f"/** Controller of {subject}: the entry point of its operations. */",
        imports.lines(),
        "",
        jsdoc(
            f"Takes what the caller gives, calls {role} and returns its result. It has nothing of HTTP: the endpoints "
            "go on top of it.",
            "",
        ),
        nest and "@Injectable()",
        f"export class {name} {{",
        token,
        f"  constructor(private readonly {dependency_name(controller)}: {component}) {{}}",
        methods,
        "}",
        helpers,
    )
    return f"{text}\n"
