# CRUD2Controller · Escritorio

Versión de escritorio de CRUD2Controller: Python + PySide6.

Hace lo mismo que la versión web, en tu equipo y sin navegador: pasa los mismos casos de prueba de [`shared/test-cases/`](../shared/README.md), así que lee el CRUD, propone los controladores y escribe los mismos archivos exactamente igual. Llega más lejos en una cosa: abre a la vez varios archivos del CRUD y los lee juntos con sus nombres, mientras que la versión web lee un solo texto.

Qué hace la herramienta y su filosofía están en el [README principal](../README_es.md).

## Descarga

La aplicación empaquetada para macOS, Windows y Linux estará en [Releases](https://github.com/RaulEstevezA/CRUD2Controller/releases) cuando se publique la primera versión. Hasta entonces, se ejecuta desde el código (más abajo).

La aplicación no está firmada (firmar exige cuentas de pago de Apple y Microsoft), así que el sistema mostrará un aviso la primera vez que se abra. Los archivos los compila GitHub Actions desde este repositorio ([workflow](../.github/workflows/release-desktop.yml)).

## Diferencias con la versión web

- Abre a la vez varios archivos del CRUD (Abrir, o soltándolos sobre el editor); se listan encima del editor y se leen juntos.
- Guarda los archivos donde eliges en lugar de descargarlos.
- Funciona sin conexión: no hay enlaces a las otras herramientas.

## Ejecutar en local

Requisitos: Python 3.11 o posterior.

```bash
cd desktop
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
python -m pytest                   # tests (casos compartidos de shared/test-cases/ y la ventana)
ruff check .                       # análisis estático
python -m crud2controller          # abrir la aplicación
```

## Generar el ejecutable

```bash
pip install -e ".[build]"
pyinstaller packaging/crud2controller.spec
dist/CRUD2Controller.app/Contents/MacOS/CRUD2Controller --smoke-test   # macOS; dist/CRUD2Controller/CRUD2Controller en los demás
```

El resultado queda en `dist/`: `CRUD2Controller.app` en macOS y una carpeta `CRUD2Controller` con el ejecutable en Windows y Linux. PyInstaller no compila para otros sistemas: cada uno se genera en su propio sistema operativo. `--smoke-test` abre la ventana, carga todos los ejemplos y guarda los controladores en un .zip, para comprobar que no falta nada en el paquete.

## Estructura

```
crud2controller/
  core/          La misma lógica que web/src/core/, módulo a módulo: lectores de código, superficie del CRUD,
                 análisis, diseño, objetos de fuera, contratos, el plan y el generador de cada lenguaje, y exportación
  ui/            La ventana (PySide6): paneles de CRUD, diseño y proyecto, sesión, textos y tema
  crud_input.py  Lectura de la entrada, como web/src/app/crudInput.ts
  pipeline.py    De la entrada a los archivos, como los ejecutan los casos compartidos
  examples.py    Los ejemplos incluidos, los mismos que web/src/examples/
packaging/       Spec de PyInstaller, lanzador, prueba de arranque e iconos
tests/           Casos compartidos (llamadas y vocabularios), ejemplos, exportación y la ventana
```

## Desarrollador

**Raul Estevez**

- [Web personal](https://raulesteveza.github.io/)
- [Perfil de LinkedIn](https://www.linkedin.com/in/raulesteveza/)

## Licencia

[MIT](../LICENSE)
