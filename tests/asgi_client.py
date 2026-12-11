#  Copyright (C) 2022-2026 Theodore Chang
#
#  This program is free software: you can redistribute it and/or modify
#  it under the terms of the GNU General Public License as published by
#  the Free Software Foundation, either version 3 of the License, or
#  (at your option) any later version.
#
#  This program is distributed in the hope that it will be useful,
#  but WITHOUT ANY WARRANTY; without even the implied warranty of
#  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
#  GNU General Public License for more details.
#
#  You should have received a copy of the GNU General Public License
#  along with this program.  If not, see <https://www.gnu.org/licenses/>.

import json as json_module
from urllib.parse import urlencode, urlsplit
from uuid import uuid4


class ASGIResponse:
    def __init__(self, status_code: int, headers: list[tuple[str, str]], content: bytes):
        self.status_code = status_code
        self.headers = headers
        self.content = content

    @property
    def text(self) -> str:
        return self.content.decode()

    def json(self):
        return json_module.loads(self.content)


class ASGIClient:
    def __init__(self, app, base_url: str = "http://test"):
        self.app = app
        self.base_url = base_url.rstrip("/")

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        pass

    async def _request(
        self, method: str, url: str, *, json=None, data=None, files=None, headers=None
    ):
        request_headers = {k.lower(): v for k, v in (headers or {}).items()}
        body = b""

        if json is not None:
            body = json_module.dumps(json).encode()
            request_headers.setdefault("content-type", "application/json")
        elif files:
            boundary = uuid4().hex
            chunks = []
            for name, value in files.items():
                filename, payload, content_type = (
                    value
                    if isinstance(value, tuple)
                    else (name, value, "application/octet-stream")
                )
                if hasattr(payload, "read"):
                    payload = payload.read()
                if isinstance(payload, str):
                    payload = payload.encode()
                chunks.append(
                    f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{filename}"\r\nContent-Type: {content_type}\r\n\r\n'.encode()
                    + payload
                    + b"\r\n"
                )
            body = b"".join(chunks) + f"--{boundary}--\r\n".encode()
            request_headers.setdefault(
                "content-type", f"multipart/form-data; boundary={boundary}"
            )
        elif data:
            body = urlencode(data).encode()
            request_headers.setdefault(
                "content-type", "application/x-www-form-urlencoded"
            )

        if body:
            request_headers.setdefault("content-length", str(len(body)))

        parsed = urlsplit(
            url if "://" in url else f"{self.base_url}/{url.lstrip('/')}"
        )
        scope = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": "2.4"},
            "http_version": "1.1",
            "method": method.upper(),
            "scheme": parsed.scheme,
            "path": parsed.path,
            "raw_path": parsed.path.encode(),
            "query_string": parsed.query.encode(),
            "root_path": "",
            "headers": [
                (key.encode(), value.encode())
                for key, value in {
                    **request_headers,
                    "host": parsed.netloc,
                }.items()
            ],
            "client": ("testclient", 50000),
            "server": (parsed.hostname or "test", parsed.port or 80),
        }

        status = 500
        response_headers: list[tuple[str, str]] = []
        response_body = bytearray()

        async def receive():
            return {"type": "http.request", "body": body, "more_body": False}

        async def send(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                response_headers.extend(
                    (key.decode(), value.decode())
                    for key, value in message.get("headers", [])
                )
            elif message["type"] == "http.response.body":
                response_body.extend(message.get("body", b""))

        await self.app(scope, receive, send)
        return ASGIResponse(status, response_headers, bytes(response_body))

    async def get(self, url: str, **kwargs):
        return await self._request("GET", url, **kwargs)

    async def post(self, url: str, **kwargs):
        return await self._request("POST", url, **kwargs)

    async def delete(self, url: str, **kwargs):
        return await self._request("DELETE", url, **kwargs)
