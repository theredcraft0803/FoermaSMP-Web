import json
import os
import socket
import struct
import time

HOST = os.environ.get("MC_HOST", "192.168.178.39")
PORT = int(os.environ.get("MC_PORT", "25565"))
INTERVAL = int(os.environ.get("INTERVAL", "30"))
TIMEOUT = float(os.environ.get("TIMEOUT", "5"))
OUTPUT = os.environ.get("OUTPUT", "/data/status.json")


def pack_varint(value: int) -> bytes:
    value &= 0xFFFFFFFF
    out = bytearray()
    while True:
        byte = value & 0x7F
        value >>= 7
        if value:
            out.append(byte | 0x80)
        else:
            out.append(byte)
            return bytes(out)

def read_exact(sock: socket.socket, n: int) -> bytes:
    data = bytearray()
    while len(data) < n:
        chunk = sock.recv(n - len(data))
        if not chunk:
            raise ConnectionError("Verbindung vorzeitig geschlossen")
        data.extend(chunk)
    return bytes(data)

def read_varint(sock: socket.socket) -> int:
    result = 0
    for i in range(5):
        byte = read_exact(sock, 1)[0]
        result |= (byte & 0x7F) << (7 * i)
        if not byte & 0x80:
            return result
    raise ValueError("VarInt zu lang")

def packet(packet_id: int, payload: bytes = b"") -> bytes:
    body = pack_varint(packet_id) + payload
    return pack_varint(len(body)) + body

def ping(host: str, port: int) -> tuple[dict, int]:
    start = time.monotonic()
    with socket.create_connection((host, port), timeout=TIMEOUT) as sock:
        sock.settimeout(TIMEOUT)
        host_b = host.encode("utf-8")
        handshake = (
            pack_varint(-1)
            + pack_varint(len(host_b)) + host_b
            + struct.pack(">H", port)
            + pack_varint(1)
        )
        sock.sendall(packet(0x00, handshake) + packet(0x00))

        read_varint(sock)
        if read_varint(sock) != 0x00:
            raise ValueError("Unerwartete Paket-ID")
        length = read_varint(sock)
        raw = read_exact(sock, length)
    latency = round((time.monotonic() - start) * 1000)
    return json.loads(raw.decode("utf-8")), latency

def check() -> dict:
    result = {"online": False, "checked_at": int(time.time())}
    try:
        data, latency = ping(HOST, PORT)
        players = data.get("players") or {}
        version = data.get("version") or {}
        result.update(
            online=True,
            players_online=int(players.get("online", 0)),
            players_max=int(players.get("max", 0)),
            version=version.get("name"),
            latency_ms=latency,
        )
    except Exception as exc:
        result["error"] = type(exc).__name__
    return result

def write(result: dict) -> None:
    os.makedirs(os.path.dirname(OUTPUT) or ".", exist_ok=True)
    tmp = OUTPUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(result, f)
    os.chmod(tmp, 0o644)
    os.replace(tmp, OUTPUT)

def main() -> None:
    once = os.environ.get("ONCE") == "1"
    print(f"Statusabfrage {HOST}:{PORT} alle {INTERVAL}s -> {OUTPUT}", flush=True)
    while True:
        result = check()
        write(result)
        state = f"online {result['players_online']}/{result['players_max']}" if result["online"] else f"offline ({result.get('error')})"
        print(time.strftime("%Y-%m-%d %H:%M:%S"), state, flush=True)
        if once:
            break
        time.sleep(INTERVAL)

if __name__ == "__main__":
    main()
