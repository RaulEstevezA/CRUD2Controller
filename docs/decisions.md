# Decisions

Choices that shape the project, with the reason, so they are not undone by accident.

| Decision | Reason |
|---|---|
| A controller has nothing of HTTP: a class with one method per operation that takes typed data, calls the CRUD and returns a result or a domain error; no routes, verbs, status codes or annotations such as `@RestController` (2026-11-11) | CRUD2Controller has one job; how a controller is exposed is Controller2API's |
| Controllers are as conventional as possible: the entry point of the program, thin over the services. They check the shape of the input from what the DTOs declare, convert between outside DTOs and what the service takes, never let an entity out unless a setting says so, turn an absence into `notFound`, and let domain errors pass (2026-11-27) | The service decides, the controller coordinates; queries, transactions and business rules are the service's |
| DB2CRUD is not assumed: hand-written code is the main input (2026-11-27) | Someone may already have the CRUD and want only the controllers |
| With only repositories, the controller calls them and leaves a `TODO` where service logic would go (2026-11-27) | Inventing a service layer is DB2CRUD's job, and its rules cannot be deduced |
| Errors are exceptions, as each of the five languages does it (2026-11-27) | A uniform result type is not what Java, C#, PHP, Python or TypeScript code usually returns |
| Python, Java, C#, PHP and TypeScript; JavaScript later as input only (2026-11-27) | The same five as DB2CRUD's main ones, so its output always has somewhere to go; nothing is published until the five work |
| Operations are recognized in layers: contract, framework interface, name and signature, with a confidence and a reason each; a method no rule recognizes is a `custom` operation (2026-11-27) | Deterministic rules that can be explained; nothing is guessed about an unknown method |
| Dependencies come through the constructor; registering them in the framework's container is a setting (2026-11-27) | Constructor injection works in every project; the container is a convention of the project around the code, and the web framework is Controller2API's |
| The objects a program shows outside (`ProductRequest`, `ProductResponse`) are an optional input, related to the types of the services with DB2CRUD's rules: names without their suffixes, fields by the same name or the same words in another naming style, requests only in and responses only out. Transformations come from the conversion code Mapper generated, an optional input read like the rest of the code: the signature of each function says what it converts into what, and the controller calls it. Any other difference is a `TODO` (2026-11-27) | The controller converts between the outside and the service, and the same objects must be related the same way across the suite; transforming models is Mapper's job |
