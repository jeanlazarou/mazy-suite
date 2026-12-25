import http.client
import io
import json
import threading
import time

import numpy as np
import pytest
import soundfile as sf

from massembler_server.server import make_server

RESULT = {"duration": 1.0, "hop": 0.05, "stems": {}, "beats": [0.5], "downbeats": [0.5]}


def wav(seconds=1.0, sr=8000, level=0.5):
    out = io.BytesIO()
    sf.write(out, np.full((int(seconds * sr), 2), level, dtype=np.float32), sr, format="WAV")
    return out.getvalue()


@pytest.fixture
def start(tmp_path):
    servers = []

    def _start(analyse, **options):
        server = make_server("127.0.0.1", 0, analyse, **{"cache_dir": tmp_path / "cache", **options})
        threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()
        servers.append(server)
        return server.server_port

    yield _start
    for server in servers:
        server.shutdown()
        server.server_close()


def call(port, method, path, body=None, origin=None):
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    connection.request(method, path, body, {"Origin": origin} if origin else {})
    response = connection.getresponse()
    text = response.read().decode()
    connection.close()
    return response, [json.loads(line) for line in text.splitlines()]


def simple(samples, sr, report):
    report("separating", 0.5)
    return RESULT


def test_says_who_it_is(start):
    response, [body] = call(start(simple), "GET", "/", origin="http://localhost:5173")
    assert response.status == 200
    assert body["service"] == "massembler_server"
    assert body["allowed"] is True
    assert response.headers["Access-Control-Allow-Origin"] == "*"


def test_streams_progress_then_the_result(start):
    seen = []

    def analyse(samples, sr, report):
        seen.append((samples.shape, sr))
        return simple(samples, sr, report)

    response, lines = call(start(analyse), "POST", "/analyse", wav())
    assert response.status == 200
    assert lines == [{"stage": "separating", "progress": 0.5}, {"result": RESULT}]
    assert seen == [((8000, 2), 8000)]


def test_answers_a_known_song_without_listening_again(start):
    calls = []

    def analyse(samples, sr, report):
        calls.append(1)
        return RESULT

    port = start(analyse)
    call(port, "POST", "/analyse", wav())
    assert call(port, "POST", "/analyse", wav())[1] == [{"result": RESULT}]
    call(port, "POST", "/analyse", wav(level=0.25))
    assert len(calls) == 2


@pytest.mark.parametrize("origin, allowed", [
    (None, True),
    ("http://localhost:5173", True),
    ("http://127.0.0.1:4173", True),
    ("https://jeanlazarou.github.io", True),
    ("http://192.168.1.20:8080", True),  # allowed by the option below
    ("https://example.com", False),
    ("http://localhost.example.com", False),
    ("null", False),
])
def test_takes_songs_only_from_allowed_pages(start, origin, allowed):
    port = start(simple, allowed_origins=["http://192.168.1.20:8080/"])
    assert call(port, "GET", "/", origin=origin)[1][0]["allowed"] is allowed
    assert call(port, "POST", "/analyse", wav(), origin)[0].status == (200 if allowed else 403)


def test_refuses_what_is_not_audio(start):
    port = start(simple)
    assert call(port, "POST", "/analyse", b"not audio")[0].status == 400
    assert call(port, "POST", "/analyse", b"")[0].status == 413
    assert call(port, "POST", "/other", wav())[0].status == 404


def test_a_failure_is_told_and_does_not_stop_the_server(start):
    def analyse(samples, sr, report):
        raise RuntimeError("no memory left at /some/private/path")

    port = start(analyse)
    [line] = call(port, "POST", "/analyse", wav())[1]
    assert "failed" in line["error"] and "private" not in line["error"]
    assert call(port, "GET", "/")[0].status == 200


def test_songs_take_turns(start):
    running = []
    most = []

    def analyse(samples, sr, report):
        running.append(1)
        most.append(len(running))
        time.sleep(0.1)
        running.pop()
        return RESULT

    port = start(analyse)
    threads = [threading.Thread(target=call, args=(port, "POST", "/analyse", wav(level=v))) for v in (0.1, 0.2, 0.3)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert most == [1, 1, 1]


def test_stops_working_once_the_page_is_closed(start):
    stopped = threading.Event()

    def analyse(samples, sr, report):
        try:
            for _ in range(500):
                report("separating", 0.1)
                time.sleep(0.01)
        except Exception:
            stopped.set()
            raise
        return RESULT

    connection = http.client.HTTPConnection("127.0.0.1", start(analyse), timeout=10)
    connection.request("POST", "/analyse", wav())
    connection.getresponse().readline()
    connection.sock and connection.sock.close()
    connection.close()
    assert stopped.wait(3)
