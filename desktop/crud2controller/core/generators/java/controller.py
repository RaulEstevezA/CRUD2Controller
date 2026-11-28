"""The Java controller of a plan: a class that receives its service (or repository) through the constructor,
with one public method per planned method (web: core/generators/java/controller.ts)."""

from __future__ import annotations

from ...analysis.words import camel
from ..plan import pascal
from ..text import LINE_WIDTH, lines, wrap
from ..texts import article, describe_method, todo_text
from .access import build_object, read_field, return_object, same_type
from .types import JavaImports


def _simple(name: str) -> str:
    return name.split(".")[-1]


def javadoc(text: str, indent: str) -> list[str]:
    """A documentation comment: on one line when it fits, else wrapped."""
    single = f"{indent}/** {text} */"
    if len(single) <= LINE_WIDTH:
        return [single]
    return [
        f"{indent}/**",
        *(f"{indent} * {line}" for line in wrap(text, LINE_WIDTH - len(indent) - 3)),
        f"{indent} */",
    ]


def controller_name(controller: dict) -> str:
    return pascal(controller["name"])


def dependency_name(controller: dict) -> str:
    return camel(controller["dependency"])


def method_name(method: dict) -> str:
    return camel(method["name"])


def _entity_helper(input_: dict) -> str:
    return f"to{input_['entity']['name']}"


def _response_helper(response: dict) -> str:
    return f"to{response['name']}"


def _mapper_call(conversion: dict, value: str, imports: JavaImports) -> str:
    call = conversion["call"]
    if call["kind"] == "mapstruct":
        mappers = imports.qualified("org.mapstruct.factory.Mappers")
        return f"{mappers}.getMapper({imports.name(call['owner'])}.class).{call['name']}({value})"
    owner = f"{imports.name(call['owner'])}." if call["kind"] == "static" else ""
    return f"{owner}{call['name']}({value})"


def _mapper_reference(conversion: dict, imports: JavaImports) -> str:
    call = conversion["call"]
    if call["kind"] == "mapstruct":
        mappers = imports.qualified("org.mapstruct.factory.Mappers")
        return f"{mappers}.getMapper({imports.name(call['owner'])}.class)::{call['name']}"
    owner = imports.name(call["owner"]) if call["kind"] == "static" else "this"
    return f"{owner}::{call['name']}"


def _response_reference(controller: dict, response: dict, imports: JavaImports) -> str:
    if response["mapper"]:
        return _mapper_reference(response["mapper"], imports)
    return (
        f"{response['name']}::from"
        if response["generated"]
        else f"{controller_name(controller)}::{_response_helper(response)}"
    )


def _with_item(type_: dict, item: str) -> dict:
    return {"name": type_["name"], "args": [*type_["args"][:-1], {"name": item, "args": []}] if type_["args"] else []}


def _map_many(type_: dict, call: str, reference: str, imports: JavaImports) -> str:
    name = _simple(type_["name"])
    if type_["name"] == "[]":
        return f"{imports.name('Arrays')}.stream({call}).map({reference}).toList()"
    if name == "Stream":
        return f"{call}.map({reference}).toList()"
    if name == "Iterable":
        return f"{imports.name('StreamSupport')}.stream({call}.spliterator(), false).map({reference}).toList()"
    return f"{call}.stream().map({reference}).toList()"


def _page_maps(type_: dict, project: dict) -> bool:
    name = _simple(type_["name"])
    types = project["input"]["surface"]["types"]
    if name in ("Page", "Slice"):
        declared = next((candidate for candidate in types if candidate["name"] == name), None)
        return declared is None or any(method["name"] == "map" for method in declared["methods"])
    return any(
        candidate["name"] == name and any(method["name"] == "map" for method in candidate["methods"])
        for candidate in types
    )


def _body(controller: dict, method: dict, project: dict, imports: JavaImports) -> tuple[str, list[str]]:
    call, result, input_, output = method["call"], method["result"], method["input"], method["output"]
    args = []
    for index, parameter in enumerate(call["parameters"]):
        if input_ and index == input_["parameter"]:
            args.append(
                _mapper_call(input_["mapper"], "request", imports)
                if input_["mapper"]
                else f"{_entity_helper(input_)}(request)"
            )
        else:
            args.append(parameter["name"])
    invocation = f"{dependency_name(controller)}.{call['name']}({', '.join(args)})"
    declared = imports.type(call["returns"]) if call["returns"] else "void"
    if result["shape"] == "none" or not call["returns"]:
        return declared, [f"{invocation};"]
    response = output["object"] if output["kind"] == "object" else None
    if response and not response["generated"]:
        imports.name(response["name"])

    def not_found() -> str:
        # A key of several fields is given as the list of its values
        names = [parameter["name"] for parameter in call["parameters"]]
        key = "null" if not names else names[0] if len(names) == 1 else f"{imports.name('List')}.of({', '.join(names)})"
        resource = controller["resource"]["name"] if controller["resource"] else controller["component"]["name"]
        return f"() -> {project['notFound']['create'](resource, key)}"

    if method["notFound"]:
        imports.name(project["notFound"]["name"])
        item = imports.type(result["item"]) if result["item"] else "Object"
        if not response:
            return item, [f"return {invocation}.orElseThrow({not_found()});"]
        reference = _response_reference(controller, response, imports)
        return response["name"], [f"return {invocation}.map({reference}).orElseThrow({not_found()});"]
    if not response:
        return declared, [f"return {invocation};"]
    reference = _response_reference(controller, response, imports)
    shape = result["shape"]
    if shape == "one":
        if response["mapper"]:
            return response["name"], [f"return {_mapper_call(response['mapper'], invocation, imports)};"]
        convert = f"{response['name']}.from" if response["generated"] else _response_helper(response)
        return response["name"], [f"return {convert}({invocation});"]
    if shape == "optional":
        return f"{imports.name('Optional')}<{response['name']}>", [f"return {invocation}.map({reference});"]
    if shape == "many":
        return f"{imports.name('List')}<{response['name']}>", [
            f"return {_map_many(call['returns'], invocation, reference, imports)};"
        ]
    if _page_maps(call["returns"], project):
        return imports.type(_with_item(call["returns"], response["name"])), [f"return {invocation}.map({reference});"]
    page = _simple(call["returns"]["name"])
    return declared, [
        f"// TODO: the rows are returned as entities: {page} has no map to turn them into {response['name']}.",
        f"return {invocation};",
    ]


def fit(statement: str, indent: str) -> list[str]:
    """A statement on one line when it fits, else with each call of its chain on a line of its own."""
    if len(indent) + len(statement) <= LINE_WIDTH:
        return [indent + statement]
    parts: list[str] = []
    depth = 0
    closed = False
    start = 0
    quote = None
    for index, char in enumerate(statement):
        if quote:
            if char == quote and statement[index - 1] != "\\":
                quote = None
            continue
        if char in ('"', "'"):
            quote = char
        elif char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
            if depth == 0:
                closed = True
        elif char == "." and depth == 0 and closed:
            parts.append(statement[start:index])
            start = index
    parts.append(statement[start:])
    if len(parts) == 1:
        return [indent + statement]
    return [indent + parts[0], *(f"{indent}        {part}" for part in parts[1:])]


def _method_text(controller: dict, method: dict, project: dict, imports: JavaImports) -> list[str]:
    parameters = []
    for index, parameter in enumerate(method["call"]["parameters"]):
        if method["input"] and index == method["input"]["parameter"]:
            parameters.append(f"{imports.type({'name': method['input']['object']['name'], 'args': []})} request")
            continue
        type_ = imports.type(parameter["type"]) if parameter["type"] else parameter["typeText"]
        if parameter["variadic"]:
            parameters.append(f"{type_.removesuffix('[]')}... {parameter['name']}")
        else:
            parameters.append(f"{type_} {parameter['name']}")
    returns, statements = _body(controller, method, project, imports)
    todos = [f"// {todo_text(todo, method)}" for todo in method["todos"] if todo["code"] in ("pending", "noService")]
    component = controller["component"]["name"]
    description = describe_method(controller, method, project["notFound"]["name"])
    return [
        "",
        *javadoc(f"{description} Calls {component}.{method['call']['name']}.", "    "),
        f"    public {returns} {method_name(method)}({', '.join(parameters)}) {{",
        *(f"        {todo}" for todo in todos),
        *(line for statement in statements for line in fit(statement, "        ")),
        "    }",
    ]


def _entity_helper_text(input_: dict, imports: JavaImports) -> list[str]:
    entity, object_ = input_["entity"], input_["object"]
    imports.name(entity["name"])
    imports.name(object_["name"])
    values: dict[str, str] = {}
    todos: list[str] = []
    variable = entity["name"][0].lower() + entity["name"][1:]
    for pair in input_["fields"]:
        target = next(field for field in entity["fields"] if field["name"] == pair["entity"])
        if pair["field"] is None:
            todos.append(f"// TODO: {pair['entity']} gets no value: {object_['name']} has no field for it.")
            continue
        source = next(field for field in object_["fields"] if field["name"] == pair["field"])
        read = read_field(object_, "request", source)
        if not read:
            todos.append(
                f"// TODO: {pair['entity']} gets no value: {pair['field']} of {object_['name']} cannot be read."
            )
        elif not same_type(source, target):
            todos.append(
                f"// TODO: {pair['entity']} gets no value: it is a {target['typeText']} and {pair['field']} a {source['typeText']}."
            )
        else:
            values[pair["entity"]] = read
    built = build_object(entity, variable, values)
    todos.extend(f"// TODO: {field} cannot be set: {entity['name']} has no setter for it." for field in built["unset"])
    return [
        "",
        f"    /** The {entity['name']} {article(object_['name'])} describes. */",
        f"    private static {entity['name']} {_entity_helper(input_)}({object_['name']} request) {{",
        *(f"        {todo}" for todo in todos),
        *(f"        {line}" for line in return_object(entity, variable, built)),
        "    }",
    ]


def response_values(response: dict, fields: list[dict], variable: str) -> tuple[dict[str, str], list[str]]:
    """The expressions that read each field of a response from the entity, with the `TODO`s of those it cannot."""
    entity = response["entity"]
    values: dict[str, str] = {}
    todos: list[str] = []
    for pair in response["fields"]:
        target = next((field for field in fields if field["name"] == pair["field"]), None)
        if target is None:
            continue
        if pair["entity"] is None:
            todos.append(f"// TODO: {pair['field']} gets no value: {entity['name']} has no field for it.")
            continue
        source = next(field for field in entity["fields"] if field["name"] == pair["entity"])
        read = read_field(entity, variable, source)
        if not read:
            todos.append(
                f"// TODO: {pair['field']} gets no value: {pair['entity']} of {entity['name']} cannot be read."
            )
        elif not same_type(source, target):
            todos.append(
                f"// TODO: {pair['field']} gets no value: it is a {target['typeText']} and {pair['entity']} a {source['typeText']}."
            )
        else:
            values[pair["field"]] = read
    return values, todos


def _response_helper_text(response: dict, imports: JavaImports) -> list[str]:
    declaration = response["declaration"]
    entity = response["entity"]
    imports.name(entity["name"])
    variable = entity["name"][0].lower() + entity["name"][1:]
    values, todos = response_values(response, declaration["fields"], variable)
    built = build_object(declaration, "response", values)
    todos.extend(
        f"// TODO: {field} cannot be set: {response['name']} has no setter for it." for field in built["unset"]
    )
    return [
        "",
        f"    /** The {response['name']} of {article(entity['name'])}. */",
        f"    private static {response['name']} {_response_helper(response)}({entity['name']} {variable}) {{",
        *(f"        {todo}" for todo in todos),
        *(f"        {line}" for line in return_object(declaration, "response", built)),
        "    }",
    ]


def controller_file(controller: dict, project: dict) -> str:
    """The source of a controller class."""
    package_name = project["packageOf"](controller)
    imports = JavaImports(package_name, project["input"]["surface"], project["input"]["objects"])
    name = controller_name(controller)
    dependency = dependency_name(controller)
    component = imports.name(controller["component"]["name"])
    container = project["input"]["settings"]["container"]
    methods = [_method_text(controller, method, project, imports) for method in controller["methods"]]
    # Helpers once per class, after the public methods; a conversion of Mapper's code takes the place of one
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
    if container == "spring":
        imports.qualified("org.springframework.stereotype.Component")
    if container == "cdi":
        imports.qualified("jakarta.enterprise.context.ApplicationScoped")
        imports.qualified("jakarta.inject.Inject")
    role = f"{component}, as there is no service for it" if controller["onlyRepository"] else component
    subject = controller["resource"]["name"] if controller["resource"] else controller["component"]["name"]
    import_lines = imports.lines()
    header = [
        package_name != "" and f"package {package_name};",
        package_name != "" and "",
        *import_lines,
        len(import_lines) > 0 and "",
        *javadoc(
            f"Entry point of the operations on {subject}: takes what the caller gives, calls {role} and returns its result. "
            "It has nothing of HTTP: the endpoints go on top of it.",
            "",
        ),
        container == "spring" and "@Component",
        container == "cdi" and "@ApplicationScoped",
        f"public class {name} {{",
        f"    private final {component} {dependency};",
        "",
        container == "cdi" and "    @Inject",
        f"    public {name}({component} {dependency}) {{",
        f"        this.{dependency} = {dependency};",
        "    }",
    ]
    return f"{lines(header, methods, helpers, '}')}\n"
