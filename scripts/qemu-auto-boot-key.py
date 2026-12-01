#!/usr/bin/env python3
import socket
import json
import time
import os

sock_path = "qemu-windows-vm/qmp.sock"

# Wait up to 10 seconds for the socket to appear
for _ in range(50):
    if os.path.exists(sock_path):
        break
    time.sleep(0.2)

try:
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.connect(sock_path)
    s.recv(1024)
    s.sendall(json.dumps({"execute": "qmp_capabilities"}).encode() + b"\n")
    s.recv(1024)

    # Press Enter and Space every 200ms for 12 seconds to catch the Windows CD boot prompt immediately
    for _ in range(60):
        s.sendall(json.dumps({"execute": "send-key", "arguments": {"keys": [{"type": "qcode", "data": "ret"}]}}).encode() + b"\n")
        s.recv(1024)
        s.sendall(json.dumps({"execute": "send-key", "arguments": {"keys": [{"type": "qcode", "data": "spc"}]}}).encode() + b"\n")
        s.recv(1024)
        time.sleep(0.2)

    s.close()
    print("Auto-boot key sequence sent successfully.")
except Exception as e:
    print(f"Auto-boot key sender ended: {e}")
