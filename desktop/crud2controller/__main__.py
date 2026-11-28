"""Entry point: `python -m crud2controller` or the `crud2controller` command."""


def main() -> None:
    from .ui.app import run

    raise SystemExit(run())


if __name__ == "__main__":
    main()
