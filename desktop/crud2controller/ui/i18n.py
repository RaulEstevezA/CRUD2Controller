"""English and Spanish texts. Mirrors web/src/i18n/messages.ts for the texts both versions share; the desktop says
"this computer" where the web says "this browser", and "Save" where it says "Download". Texts that depend on a
value are functions. To add a text, add it to both languages."""

from types import SimpleNamespace

from PySide6.QtCore import QLocale, QObject, QSettings, Signal


def _en_number(value: int) -> str:
    return f"{value:,}"


def _es_number(value: int) -> str:
    # Spanish groups thousands only from five digits on: 1234, 12.345
    return f"{value:,}".replace(",", ".") if abs(value) >= 10000 else str(value)


def _plural(count: int, one: str, many: str) -> str:
    return one if count == 1 else many


def _signal_en(signal: dict) -> str:
    if signal["kind"] == "framework":
        return f"extends {signal['base']}"
    if signal["kind"] == "annotation":
        return f"marked @{signal['annotation']}"
    return f"its name ends in {signal['suffix']}"


def _signal_es(signal: dict) -> str:
    if signal["kind"] == "framework":
        return f"extiende {signal['base']}"
    if signal["kind"] == "annotation":
        return f"marcado con @{signal['annotation']}"
    return f"su nombre termina en {signal['suffix']}"


def _reason_en(reason: dict) -> str:
    code = reason["code"]
    if code == "framework":
        return f"Inherited from {reason['base']}."
    if code == "verb":
        return f"Its name starts with “{reason['verb']}”."
    if code == "signature":
        return "Its parameters and result fit."
    if code == "noTypes":
        return "The code gives no types to check it: confirm it."
    if code == "signatureMismatch":
        return f"Its result does not fit: one of {', '.join(reason['expected'])} was expected."
    if code == "field":
        return f"Looks rows up by “{reason['field']}”."
    if code == "missingField":
        return f"The entity has no field “{reason['field']}”."
    if code == "noVerb":
        return "No verb recognized: it keeps its own controller method."
    if code == "duplicate":
        return f"Also gets by key: {', '.join(reason['others'])}. Choose one."
    return "The crud-contract of DB2CRUD says so."


def _reason_es(reason: dict) -> str:
    code = reason["code"]
    if code == "framework":
        return f"Heredada de {reason['base']}."
    if code == "verb":
        return f"Su nombre empieza por «{reason['verb']}»."
    if code == "signature":
        return "Sus parámetros y su resultado encajan."
    if code == "noTypes":
        return "El código no da tipos para comprobarla: confírmala."
    if code == "signatureMismatch":
        return f"Su resultado no encaja: se esperaba {', '.join(reason['expected'])}."
    if code == "field":
        return f"Busca por «{reason['field']}»."
    if code == "missingField":
        return f"La entidad no tiene el campo «{reason['field']}»."
    if code == "noVerb":
        return "No se reconoce el verbo: tendrá su propio método en el controlador."
    if code == "duplicate":
        return f"También obtiene por clave: {', '.join(reason['others'])}. Elige una."
    return "Lo dice el crud-contract de DB2CRUD."


_LANGUAGE_NAMES = {"python": "Python", "typescript": "TypeScript", "java": "Java", "csharp": "C#", "php": "PHP"}

EN = SimpleNamespace(
    language_label="Language",
    processed_locally="Processed locally",
    tagline="Generate the controllers of a program from the CRUD it already has",
    intro_description=(
        "Paste or open your services or repositories, written by hand or by DB2CRUD. CRUD2Controller recognizes "
        "each operation, explains what it found and lets you change it, then writes one controller per service with "
        "its tests. Routes and HTTP are left for Controller2API."
    ),
    privacy_title="Your code stays with you",
    privacy_points=[
        "Your code is read on this computer and never sent anywhere.",
        "It is analysed, never run.",
        "Nothing is applied when the reading is unsure: you decide.",
    ],
    examples_label="Try an example",
    examples={"shop": "Online shop (Java)", "library": "Library (Python)"},
    example_descriptions={
        "shop": "A Spring Data repository and a service with DTOs and an operation of its own",
        "library": "Protocols and services partly without type hints: some operations wait for review",
    },
    confirm_replace="The code in the CRUD pane will be replaced by the example. Continue?",
    status={
        "exact": "Exact",
        "probable": "Likely",
        "review": "Review",
        "conflict": "Conflict",
        "none": "No match",
        "manual": "Edited",
    },
    roles={"service": "Service", "repository": "Repository"},
    signal=_signal_en,
    kinds={
        "create": "create",
        "get": "get by key",
        "list": "list",
        "update": "update",
        "delete": "delete",
        "find": "find by field",
        "listByParent": "list by parent",
        "link": "link",
        "unlink": "unlink",
        "custom": "own operation",
    },
    resource_label="Resource",
    key_label="key",
    no_resource="No resource: only its own operations",
    no_key="key not found",
    resource_reason={
        "framework": "given by the framework interface",
        "returns": "from what its operations return",
        "name": "from its name",
    },
    key_reason={
        "annotation": "marked as the key",
        "framework": "key type given by the framework",
        "name": "from its name",
    },
    reason=_reason_en,
    design_waiting="The proposed controllers will appear here when the CRUD can be read.",
    pending_summary=lambda count: f"{_en_number(count)} {_plural(count, 'proposal', 'proposals')} to review",
    operations_label=lambda name: f"Operations of {name}",
    inherited_summary=lambda base, included, count: (
        f"Inherited from {base}: {_en_number(included)} of {_en_number(count)} in the controller"
    ),
    show_inherited="Show",
    hide_inherited="Hide",
    include_operation=lambda name: f"Include “{name}” in the controller",
    kind_of=lambda name: f"What “{name}” does",
    confirm="Confirm",
    undo="Undo",
    redo="Redo",
    undo_shortcut="Undo (Ctrl/Cmd+Z)",
    redo_shortcut="Redo (Ctrl/Cmd+Shift+Z)",
    reset="Reset",
    developed_by="Developed by",
    workspace_parts={"crud": "CRUD", "design": "Design", "project": "Project"},
    code_language_label="Language of the code",
    language_auto="Detect",
    language_names=_LANGUAGE_NAMES,
    open_file="Open",
    open_dialog="Open code",
    code_files="Code",
    all_files="All files",
    files_label="Files read",
    input_sections_label="What to read",
    clear="Clear",
    crud_input_label="CRUD to read",
    crud_placeholder="Paste your services or repositories here (Python, TypeScript, Java, C# or PHP), or drop the file…",
    file_too_large=lambda name: f"“{name}” is larger than 5 MB.",
    file_error=lambda name: f"“{name}” could not be read.",
    directions={"in": "goes in", "out": "comes out", "both": "both ways"},
    fields_without_match=lambda fields: f"no match for {', '.join(fields)}: a TODO in the code",
    objects_without_resource=lambda count: (
        f"{_en_number(count)} {_plural(count, 'object relates', 'objects relate')} to no resource"
    ),
    input_sections={"crud": "CRUD", "objects": "Objects", "mapper": "Mapper", "contract": "Contract"},
    contract_input_label="DB2CRUD's crud-contract to read",
    contract_placeholder=(
        "Optional: when the CRUD comes from DB2CRUD, paste or open its crud-contract.json. What it says of each "
        "operation is taken as sure; the code still gives what they take and return."
    ),
    contract_wait_crud="The contract is read once the CRUD can be read.",
    contract_waiting="Optional: without it, what each operation does is read from the code.",
    contract_summary=lambda count: (
        f"{_en_number(count)} {_plural(count, 'operation', 'operations')} of the code made sure by the contract"
    ),
    contract_errors={
        "notJson": "It is not JSON.",
        "notContract": "It is not a crud-contract of DB2CRUD.",
        "newerVersion": "It is of a newer version than this tool reads.",
        "language": "It is of a project in another language.",
    },
    mapper_input_label="Mapper's conversions to read",
    mapper_placeholder=(
        "Optional: paste the conversions Mapper wrote for your project (toProduct, mapProductToProductResponse…), in "
        "the language of the CRUD. The controllers call them instead of copying fields."
    ),
    mapper_wait_crud="Mapper's code is read once the CRUD can be read.",
    mapper_waiting=(
        "Optional: without it, the controllers copy the fields with the same name and leave a TODO for the rest."
    ),
    mapper_summary=lambda count: f"{_en_number(count)} {_plural(count, 'conversion', 'conversions')} found",
    mapper_none="No conversion found: a function that takes one object and gives another.",
    converted_by_mapper="converted by Mapper's code",
    objects_input_label="Outside objects to read",
    objects_placeholder=(
        "Optional: paste the objects your controllers take and return (ProductRequest, ProductResponse…), in the "
        "language of the CRUD."
    ),
    objects_wait_crud="The objects are read once the CRUD can be read.",
    objects_waiting="Optional: without objects, the controllers use the types of the services.",
    objects_summary=lambda count, related: (
        f"{_en_number(count)} {_plural(count, 'object', 'objects')}, {_en_number(related)} related to a resource"
    ),
    crud_waiting="Paste or open your services or repositories to start.",
    read_summary=lambda language, services, repositories, types: (
        f"{language} · {_en_number(services)} {_plural(services, 'service', 'services')}, "
        f"{_en_number(repositories)} {_plural(repositories, 'repository', 'repositories')}, "
        f"{_en_number(types)} other {_plural(types, 'type', 'types')}"
    ),
    no_components=(
        "No service or repository found: their names end in Service or Repository, or they extend a repository of "
        "their framework."
    ),
    position=lambda line, column: f"Line {_en_number(line)}, column {_en_number(column)}",
    read_errors={
        "empty": "There is nothing to read.",
        "noTypes": "No class, interface or type is declared.",
        "unterminatedString": "A string is not closed.",
        "unterminatedComment": "A comment is not closed.",
        "unknownLanguage": "The language of the code is not recognized: choose it.",
    },
    project_empty="The generated controllers will appear here.",
    container_label="Container",
    containers={
        "none": "None: built by hand",
        "spring": "Spring",
        "cdi": "Jakarta CDI",
        "aspnet": "ASP.NET Core",
        "nestjs": "NestJS",
        "laravel": "Laravel",
        "symfony": "Symfony",
    },
    response_label="Entities returned",
    responses={"dto": "As a response DTO", "entity": "As they are"},
    entity_notice=(
        "The controllers return the entities as the CRUD gives them: every field goes out, also those meant to stay "
        "inside."
    ),
    verified="Verified: controllers with these settings build and pass their tests in Docker.",
    not_verified="Not verified yet with these settings.",
    copy="Copy",
    copied="Copied",
    save_file="Save file",
    save_zip=lambda count: f"Save .zip ({_en_number(count)} {_plural(count, 'file', 'files')})",
    saved=lambda name: f"Saved as “{name}”.",
    file_tree_label="Generated files",
    file_label=lambda path: f"Contents of {path}",
    todo_count=lambda count: f"{_en_number(count)} TODO",
)

ES = SimpleNamespace(
    language_label="Idioma",
    processed_locally="Procesado en local",
    tagline="Genera los controladores de un programa a partir del CRUD que ya tiene",
    intro_description=(
        "Pega o abre tus servicios o repositorios, escritos a mano o con DB2CRUD. CRUD2Controller reconoce cada "
        "operación, explica lo que ha encontrado y te deja cambiarlo; después escribe un controlador por servicio "
        "con sus pruebas. Las rutas y el HTTP quedan para Controller2API."
    ),
    privacy_title="Tu código se queda contigo",
    privacy_points=[
        "Tu código se lee en este ordenador y no se envía a ningún sitio.",
        "Se analiza, nunca se ejecuta.",
        "Si la lectura no es segura, no se aplica nada: decides tú.",
    ],
    examples_label="Prueba un ejemplo",
    examples={"shop": "Tienda online (Java)", "library": "Biblioteca (Python)"},
    example_descriptions={
        "shop": "Un repositorio de Spring Data y un servicio con DTOs y una operación propia",
        "library": "Protocolos y servicios en parte sin tipos: algunas operaciones esperan revisión",
    },
    confirm_replace="El código del panel CRUD se sustituirá por el ejemplo. ¿Continuar?",
    status={
        "exact": "Exacta",
        "probable": "Probable",
        "review": "Revisar",
        "conflict": "Conflicto",
        "none": "Sin coincidencia",
        "manual": "Editada",
    },
    roles={"service": "Servicio", "repository": "Repositorio"},
    signal=_signal_es,
    kinds={
        "create": "crear",
        "get": "obtener por clave",
        "list": "listar",
        "update": "actualizar",
        "delete": "borrar",
        "find": "buscar por campo",
        "listByParent": "listar por padre",
        "link": "enlazar",
        "unlink": "desenlazar",
        "custom": "operación propia",
    },
    resource_label="Recurso",
    key_label="clave",
    no_resource="Sin recurso: solo operaciones propias",
    no_key="clave no encontrada",
    resource_reason={
        "framework": "lo da la interfaz del framework",
        "returns": "por lo que devuelven sus operaciones",
        "name": "por su nombre",
    },
    key_reason={"annotation": "marcada como clave", "framework": "el framework da su tipo", "name": "por su nombre"},
    reason=_reason_es,
    design_waiting="Los controladores propuestos aparecerán aquí cuando el CRUD se pueda leer.",
    pending_summary=lambda count: f"{_es_number(count)} {_plural(count, 'propuesta', 'propuestas')} para revisar",
    operations_label=lambda name: f"Operaciones de {name}",
    inherited_summary=lambda base, included, count: (
        f"Heredadas de {base}: {_es_number(included)} de {_es_number(count)} en el controlador"
    ),
    show_inherited="Mostrar",
    hide_inherited="Ocultar",
    include_operation=lambda name: f"Incluir «{name}» en el controlador",
    kind_of=lambda name: f"Qué hace «{name}»",
    confirm="Confirmar",
    undo="Deshacer",
    redo="Rehacer",
    undo_shortcut="Deshacer (Ctrl/Cmd+Z)",
    redo_shortcut="Rehacer (Ctrl/Cmd+Shift+Z)",
    reset="Restablecer",
    developed_by="Desarrollado por",
    workspace_parts={"crud": "CRUD", "design": "Diseño", "project": "Proyecto"},
    code_language_label="Lenguaje del código",
    language_auto="Detectar",
    language_names=_LANGUAGE_NAMES,
    open_file="Abrir",
    open_dialog="Abrir código",
    code_files="Código",
    all_files="Todos los archivos",
    files_label="Archivos leídos",
    input_sections_label="Qué leer",
    clear="Limpiar",
    crud_input_label="CRUD que leer",
    crud_placeholder="Pega aquí tus servicios o repositorios (Python, TypeScript, Java, C# o PHP), o suelta el archivo…",
    file_too_large=lambda name: f"“{name}” supera los 5 MB.",
    file_error=lambda name: f"“{name}” no se ha podido leer.",
    directions={"in": "entra", "out": "sale", "both": "en los dos sentidos"},
    fields_without_match=lambda fields: f"sin pareja: {', '.join(fields)}; un TODO en el código",
    objects_without_resource=lambda count: (
        f"{_es_number(count)} {_plural(count, 'objeto no se relaciona', 'objetos no se relacionan')} con ningún recurso"
    ),
    input_sections={"crud": "CRUD", "objects": "Objetos", "mapper": "Mapper", "contract": "Contrato"},
    contract_input_label="crud-contract de DB2CRUD que leer",
    contract_placeholder=(
        "Opcional: si el CRUD viene de DB2CRUD, pega o abre su crud-contract.json. Lo que dice de cada operación se "
        "toma como seguro; el código sigue dando lo que reciben y devuelven."
    ),
    contract_wait_crud="El contrato se lee cuando el CRUD se puede leer.",
    contract_waiting="Opcional: sin él, lo que hace cada operación se lee del código.",
    contract_summary=lambda count: (
        f"{_es_number(count)} "
        f"{_plural(count, 'operación del código asegurada', 'operaciones del código aseguradas')} por el contrato"
    ),
    contract_errors={
        "notJson": "No es JSON.",
        "notContract": "No es un crud-contract de DB2CRUD.",
        "newerVersion": "Es de una versión más nueva de la que esta herramienta lee.",
        "language": "Es de un proyecto en otro lenguaje.",
    },
    mapper_input_label="Conversiones de Mapper que leer",
    mapper_placeholder=(
        "Opcional: pega las conversiones que Mapper escribió para tu proyecto (toProduct, "
        "mapProductToProductResponse…), en el lenguaje del CRUD. Los controladores las llaman en vez de copiar campos."
    ),
    mapper_wait_crud="El código de Mapper se lee cuando el CRUD se puede leer.",
    mapper_waiting=(
        "Opcional: sin él, los controladores copian los campos con el mismo nombre y dejan un TODO para el resto."
    ),
    mapper_summary=lambda count: (
        f"{_es_number(count)} {_plural(count, 'conversión encontrada', 'conversiones encontradas')}"
    ),
    mapper_none="No se encuentra ninguna conversión: una función que recibe un objeto y devuelve otro.",
    converted_by_mapper="lo convierte el código de Mapper",
    objects_input_label="Objetos de fuera que leer",
    objects_placeholder=(
        "Opcional: pega los objetos que reciben y devuelven tus controladores (ProductRequest, ProductResponse…), en "
        "el lenguaje del CRUD."
    ),
    objects_wait_crud="Los objetos se leen cuando el CRUD se puede leer.",
    objects_waiting="Opcional: sin objetos, los controladores usan los tipos de los servicios.",
    objects_summary=lambda count, related: (
        f"{_es_number(count)} {_plural(count, 'objeto', 'objetos')}, {_es_number(related)} relacionados con un recurso"
    ),
    crud_waiting="Pega o abre tus servicios o repositorios para empezar.",
    read_summary=lambda language, services, repositories, types: (
        f"{language} · {_es_number(services)} {_plural(services, 'servicio', 'servicios')}, "
        f"{_es_number(repositories)} {_plural(repositories, 'repositorio', 'repositorios')}, "
        f"{_es_number(types)} {_plural(types, 'tipo más', 'tipos más')}"
    ),
    no_components=(
        "No hay servicios ni repositorios: su nombre termina en Service o Repository, o extienden un repositorio de "
        "su framework."
    ),
    position=lambda line, column: f"Línea {_es_number(line)}, columna {_es_number(column)}",
    read_errors={
        "empty": "No hay nada que leer.",
        "noTypes": "No se declara ninguna clase, interfaz ni tipo.",
        "unterminatedString": "Una cadena no está cerrada.",
        "unterminatedComment": "Un comentario no está cerrado.",
        "unknownLanguage": "No se reconoce el lenguaje del código: elígelo.",
    },
    project_empty="Los controladores generados aparecerán aquí.",
    container_label="Contenedor",
    containers={
        "none": "Ninguno: se crean a mano",
        "spring": "Spring",
        "cdi": "Jakarta CDI",
        "aspnet": "ASP.NET Core",
        "nestjs": "NestJS",
        "laravel": "Laravel",
        "symfony": "Symfony",
    },
    response_label="Entidades devueltas",
    responses={"dto": "Como DTO de respuesta", "entity": "Tal cual"},
    entity_notice=(
        "Los controladores devuelven las entidades tal como las da el CRUD: salen todos sus campos, también los que "
        "deberían quedarse dentro."
    ),
    verified="Verificado: los controladores con estos ajustes compilan y pasan sus pruebas en Docker.",
    not_verified="Aún no verificado con estos ajustes.",
    copy="Copiar",
    copied="Copiado",
    save_file="Guardar archivo",
    save_zip=lambda count: f"Guardar .zip ({_es_number(count)} {_plural(count, 'archivo', 'archivos')})",
    saved=lambda name: f"Guardado como «{name}».",
    file_tree_label="Archivos generados",
    file_label=lambda path: f"Contenido de {path}",
    todo_count=lambda count: f"{_es_number(count)} TODO",
)

# Texts of every language, in the order the language switcher shows them
MESSAGES = {"en": EN, "es": ES}


class I18n(QObject):
    """The current language, remembered in the settings. Widgets listen to `changed` to update their texts."""

    changed = Signal()

    def __init__(self, settings: QSettings):
        super().__init__()
        self._settings = settings
        stored = settings.value("language")
        if stored not in MESSAGES:
            stored = "es" if QLocale.system().name().startswith("es") else "en"
        self.language: str = stored

    @property
    def t(self) -> SimpleNamespace:
        return MESSAGES[self.language]

    def set_language(self, language: str) -> None:
        if language == self.language:
            return
        self.language = language
        self._settings.setValue("language", language)
        self.changed.emit()
