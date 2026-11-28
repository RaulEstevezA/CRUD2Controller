# CRUD2Controller

CRUD2Controller genera los controladores de un programa a partir del CRUD que ya tiene: servicios o repositorios, escritos a mano o generados por [DB2CRUD](https://github.com/RaulEstevezA/DB2CRUD). No escribe entidades, repositorios ni servicios (eso es DB2CRUD), ni rutas, endpoints u OpenAPI (eso es Controller2API). Todo ocurre de tu lado, en el navegador: lo que pegas o abres no se envía a ningún sitio, y el código se analiza, nunca se ejecuta.

**Pruébalo en la web:** [raulesteveza.github.io/tools/CRUD2Controller](https://raulesteveza.github.io/tools/CRUD2Controller/)

```text
Pega o abre tus servicios o repositorios  →  Revisa las operaciones reconocidas  →  Elige el lenguaje  →  Descarga los controladores
```

## Qué hace

1. **Lee el CRUD que tienes**: clases e interfaces de servicios y repositorios, con los métodos que declaran (nombre, parámetros, tipo de retorno, excepciones, `async`) y los tipos que usan sus firmas. O el `crud-contract.json` que DB2CRUD escribe en cada proyecto, que describe los servicios sin tener que volver a leer el código.
2. **Reconoce cada operación** (crear, obtener, listar, actualizar, borrar, buscar por un campo, listar por un padre, enlazar y desenlazar) a partir de las interfaces del framework, de los nombres y de las firmas, y dice cuánta seguridad tiene y por qué. Un método que ninguna regla reconoce tiene su propio método en el controlador; no se adivina nada sobre él.
3. **Propone un controlador por servicio**, la puerta de entrada del programa: comprueba la forma de la entrada con lo que declaran sus DTOs, llama al servicio, convierte una ausencia en un error `NotFound` y deja pasar los errores de dominio. Nunca consulta, abre transacciones ni contiene reglas de negocio: eso es trabajo del servicio.
4. **Nunca decide una ambigüedad**: lo que no tiene claro espera a que decidas, y el código generado deja un `TODO` donde va cada decisión.
5. **Escribe pruebas** de cada controlador sobre un CRUD simulado, y un `controller-contract.json` que describe los controladores para Controller2API.

Un controlador no lleva nada de HTTP: ni rutas, ni verbos, ni códigos de estado, ni anotaciones como `@RestController`. Las dependencias llegan por el constructor; registrar los controladores en el contenedor de dependencias de Spring, ASP.NET Core, NestJS, Laravel o Symfony es un ajuste.

### Lenguajes

Python, Java, C#, PHP y TypeScript. JavaScript se leerá como entrada más adelante. Una combinación solo aparece como verificada después de que un proyecto generado con ella haya pasado sus pruebas en Docker.

## Versiones

- **Web**: React + TypeScript + Vite, en el navegador: [raulesteveza.github.io/tools/CRUD2Controller](https://raulesteveza.github.io/tools/CRUD2Controller/).
- **Escritorio**: Python + PySide6, la misma herramienta como aplicación instalable ([descarga](./desktop/README_es.md#descarga)), comprobada con los mismos casos de `shared/test-cases/` ([desktop/README_es.md](./desktop/README_es.md)).

## Desarrollo

La versión web está en `web/`:

```bash
cd web
npm install
npm run dev      # servidor de desarrollo
npm run check    # tipos, lint, formato y pruebas
npm run build    # compilación de producción
```

La versión de escritorio (Python + PySide6) está en `desktop/`. Hace lo mismo, pasa los mismos casos de prueba compartidos y abre a la vez varios archivos del CRUD; cómo ejecutarla y compilarla está en [desktop/README_es.md](./desktop/README_es.md).

El diseño de la herramienta está en [docs/](./docs/), en inglés: [arquitectura](./docs/architecture.md), [decisiones](./docs/decisions.md) y los [formatos que lee y escribe](./docs/interoperability.md).

## Sugerencias

Ideas de mejora, errores o un lenguaje que te gustaría que CRUD2Controller leyera: escribe a [contact.raulesteveza@gmail.com](mailto:contact.raulesteveza@gmail.com).

## Desarrollador

**Raul Estevez**

- [Web personal](https://raulesteveza.github.io/)
- [Perfil de LinkedIn](https://www.linkedin.com/in/raulesteveza/)

## Licencia

[MIT](./LICENSE)
