import argparse
import os
import sys
from pathlib import Path

from . import __version__

DEFAULT_PORT = 8770


def cache_folder():
    return Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "massembler_server"


def build_parser():
    parser = argparse.ArgumentParser(
        prog="massembler_server",
        description=(
            "Lets massembler show where the vocals, drums, bass and other "
            "instruments of a song play, and its beats and bars. Start it, then "
            "give its address to the Layers panel of massembler's Waveform Editor."
        ),
    )
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="default: %(default)s")
    parser.add_argument("--host", default="127.0.0.1",
                        help="address to listen on (default: %(default)s, this computer only; "
                             "0.0.0.0 lets other computers of the network in)")
    parser.add_argument("--allow-origin", action="append", default=[], metavar="URL",
                        help="also take songs from a massembler served at this address, such as "
                             "http://192.168.1.20:8080 (may be repeated)")
    parser.add_argument("--device", default="auto", choices=["auto", "cpu", "cuda", "mps"],
                        help="compute device; auto takes the graphics card when there is one")
    parser.add_argument("--no-cache", action="store_true",
                        help=f"do not keep the analyses (by default in {cache_folder()})")
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    return parser


def main(argv=None):
    args = build_parser().parse_args(argv)

    from .analysis import Analyser
    from .server import make_server

    analyser = Analyser(args.device)
    try:
        server = make_server(args.host, args.port, analyser,
                             None if args.no_cache else cache_folder(), args.allow_origin)
    except OSError as error:
        raise SystemExit(f"massembler_server: cannot listen on {args.host}:{args.port}: {error.strerror}")
    shown = "localhost" if args.host in ("127.0.0.1", "0.0.0.0") else args.host
    print(f"massembler_server {__version__} on http://{shown}:{server.server_port} ({analyser.device}); "
          "Ctrl+C stops it", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
