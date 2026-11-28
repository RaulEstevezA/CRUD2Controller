# CRUD2Controller · Escritorio

Versión de escritorio de CRUD2Controller: Python + PySide6.

Hace lo mismo que la versión web, en tu equipo y sin navegador: pasa los mismos casos de prueba de [`shared/test-cases/`](../shared/README.md), así que lee el CRUD, propone los controladores y escribe los mismos archivos exactamente igual. Llega más lejos en una cosa: abre a la vez varios archivos del CRUD y los lee juntos con sus nombres, mientras que la versión web lee un solo texto.

Qué hace la herramienta y su filosofía están en el [README principal](../README_es.md).

## Descarga

| Sistema | Archivo |
|---|---|
| macOS (Apple Silicon) | [CRUD2Controller-macOS.dmg](https://github.com/RaulEstevezA/CRUD2Controller/releases/latest/download/CRUD2Controller-macOS.dmg) |
| Windows (x64) | [CRUD2Controller-Windows.zip](https://github.com/RaulEstevezA/CRUD2Controller/releases/latest/download/CRUD2Controller-Windows.zip) |
| Windows (ARM64) | [CRUD2Controller-Windows-ARM64.zip](https://github.com/RaulEstevezA/CRUD2Controller/releases/latest/download/CRUD2Controller-Windows-ARM64.zip) |
| Linux (x64) | [CRUD2Controller-Linux.tar.gz](https://github.com/RaulEstevezA/CRUD2Controller/releases/latest/download/CRUD2Controller-Linux.tar.gz) |
| Linux (ARM64, Ubuntu 24.04 o más nueva) | [CRUD2Controller-Linux-ARM64.tar.gz](https://github.com/RaulEstevezA/CRUD2Controller/releases/latest/download/CRUD2Controller-Linux-ARM64.tar.gz) |

Todas las versiones están en [Releases](https://github.com/RaulEstevezA/CRUD2Controller/releases).

> [!NOTE]
> La aplicación empaquetada se ha compilado y comprobado en **macOS** (Apple Silicon). Las versiones de Windows y Linux las compila GitHub Actions y pasan los tests y una prueba de arranque automática, pero nadie las ha usado todavía en un equipo real. Si encuentras algún problema, escríbeme a [contact.raulesteveza@gmail.com](mailto:contact.raulesteveza@gmail.com).

- **macOS:** abre el `.dmg` y arrastra CRUD2Controller a Aplicaciones.
- **Windows:** descomprime el `.zip` y ejecuta `CRUD2Controller.exe` dentro de la carpeta `CRUD2Controller`.
- **Linux:** descomprime con `tar -xzf CRUD2Controller-Linux.tar.gz` (o `CRUD2Controller-Linux-ARM64.tar.gz`) y ejecuta `CRUD2Controller/CRUD2Controller`. En algunas distribuciones hace falta instalar `libxcb-cursor0`. La versión ARM64 necesita una distribución de 2024 o más nueva (glibc 2.39, como Ubuntu 24.04).

### Abrirla la primera vez

La aplicación no está firmada (firmarla requiere cuentas de pago de Apple y Microsoft), así que el sistema avisa la primera vez que se abre:

- **macOS** dice que no ha podido verificar que la app esté libre de software malicioso. Pulsa **Hecho**, ve a **Ajustes del Sistema → Privacidad y seguridad**, baja hasta **Seguridad** y pulsa **Abrir igualmente**. Solo hay que hacerlo una vez.
- **Windows** muestra "Windows protegió su PC". Pulsa **Más información** y después **Ejecutar de todas formas**.

El código es el de este repositorio y los archivos los compila GitHub Actions ([workflow](../.github/workflows/release-desktop.yml)).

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
