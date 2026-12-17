"""Small adapter shared by the Vercel Python function entrypoints."""
from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse

from app import api_response


class ApiHandler(BaseHTTPRequestHandler):
    route = "/api/health"

    def log_message(self, fmt: str, *args: object) -> None:
        # Keep search terms and coordinates out of platform request logs.
        request_line = str(args[0]) if args else ""
        path = urlparse(request_line.split(" ")[1]).path if " " in request_line else self.route
        print(f"[{self.log_date_time_string()}] {path}")

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        payload, status = api_response(self.route, parse_qs(parsed.query))
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:
        self.send_error(405, "Method not allowed")
