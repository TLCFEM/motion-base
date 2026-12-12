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

from __future__ import annotations

import base64
import json
import os.path
import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from http import HTTPStatus
from pathlib import Path

import aiohttp
import anyio
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.figure import Figure
from pint import Quantity
from rich.console import Console
from rich.progress import track

from mb.app.response import PaginationConfig, QueryConfig, RecordResponse


class MBRecord(RecordResponse):
    @staticmethod
    def new_record(data: dict):
        return MBRecord(**{k: v for k, v in data.items() if v is not None})

    def to_table(self, unit: str | None = None):
        """
        Convert the record to a two-column table with time and acceleration magnitude.
        """
        x_axis = np.arange(
            0, self.time_interval * len(self.waveform), self.time_interval
        )
        if unit is None:
            y_axis = self.waveform
        else:
            y_axis = (
                Quantity(self.waveform, self.processed_data_unit).to(unit).magnitude
            )
        return x_axis, y_axis

    def to_table_file(self, file_path: str, unit: str | None = None):
        """
        Write the two-column table to a file.
        """
        Path(file_path).write_text(
            "\n".join(
                f"{x:.14f} {y:.14f}" for x, y in zip(*self.to_table(unit), strict=True)
            )
        )

    def plot_waveform(self, fig: Figure | None = None):
        if fig is None:
            fig = plt.figure(figsize=(10, 6), dpi=100)
            gca = fig.add_subplot(111)
            gca.set_xlabel("Time (s)")
            gca.set_ylabel(f"Acceleration Magnitude ({self.processed_data_unit})")
        else:
            gca = fig.gca()

        gca.plot(*self.to_table(), label=self.id)

        fig.tight_layout()
        return fig

    def plot_spectrum(self, fig: Figure | None = None):
        self.to_spectrum()

        if fig is None:
            fig = plt.figure(figsize=(10, 6), dpi=100)
            gca = fig.add_subplot(111)
            gca.set_xlabel("Frequency (Hz)")
            gca.set_ylabel(f"Acceleration Magnitude ({self.processed_data_unit})")
        else:
            gca = fig.gca()

        x_axis = np.arange(
            0, self.frequency_interval * len(self.spectrum), self.frequency_interval
        )
        gca.plot(x_axis, self.spectrum, label=self.id)

        fig.tight_layout()
        return fig

    def plot_response_spectrum(
        self,
        damping_ratio: float = 0.05,
        period_bracket: np.ndarray = np.arange(0, 10, 0.01),
    ):
        self.to_response_spectrum(damping_ratio, period_bracket)

        fig = plt.figure(figsize=(10, 6), dpi=100)
        fig.add_subplot(311)
        plt.title(f"{self.id}")
        plt.plot(self.period, self.displacement_spectrum)
        plt.xlabel("Period (s)")
        plt.ylabel("SD")
        fig.add_subplot(312)
        plt.plot(self.period, self.velocity_spectrum)
        plt.xlabel("Period (s)")
        plt.ylabel("SV")
        fig.add_subplot(313)
        plt.plot(self.period, self.acceleration_spectrum)
        plt.xlabel("Period (s)")
        plt.ylabel("SA")
        fig.tight_layout()
        return fig

    def print(self):
        Console().print(self)


class MBToken:
    def __init__(self, access_token: str):
        self.token: str = access_token

        payload_segment = access_token.split(".", 2)[1]
        encoded = (payload_segment + "=" * (-len(payload_segment) % 4)).encode()
        expiry = json.loads(base64.urlsafe_b64decode(encoded).decode()).get("exp")
        self.expiry = datetime.fromtimestamp(expiry, tz=UTC)


class MBClient:
    def __init__(
        self,
        host_url: str | None = None,
        username: str | None = None,
        password: str | None = None,
        *,
        max_file_size: int = 0,
        **kwargs,
    ):
        """
        To create a new instance, provide the `host_url` such as `http://localhost:8000`.
        Apart from uploading new records, no need to assign `username` and `password`.
        Provide `semaphore` to limit the number of concurrent requests.

        All other keyword arguments are passed to `aiohttp.ClientSession`.
        For example, to set a timeout of 10 seconds, use `timeout=10`.

        :param host_url: The URL of the server, should not contain trailing slash.
        :param username: The username for authentication.
        :param password: The password for authentication.
        :param max_file_size: The maximum file size (in MB) to be uploaded.
            Some configurations may have size limit, for example, cloudflare (free tier) has a limit of 100MB for request body.
            Files larger than this size will be skipped.
            Set to 0 to disable this check.
        :param kwargs: Additional arguments for `aiohttp.ClientSession`.
        """
        self.host_url: str = (
            host_url.rstrip("/") if host_url else "http://localhost:8000"
        )
        while self.host_url.endswith("/"):
            self.host_url = self.host_url[:-1]
        self.username: str | None = username
        self.password: str | None = password
        self.max_file_size: int = max_file_size * 2**20

        self.console = Console()

        timeout = kwargs.pop("timeout", None)
        kwargs["timeout"] = (
            timeout
            if isinstance(timeout, aiohttp.ClientTimeout)
            else aiohttp.ClientTimeout(total=timeout)
        )

        self.semaphore = anyio.Semaphore(kwargs.pop("semaphore", 10))

        self._client: aiohttp.ClientSession | None = None
        self._client_kwargs = kwargs
        self.tasks: dict[str, float] = {}

        self.upload_size: int = 0
        self.download_size: int = 0
        self.current_upload_size: int = 0
        self.current_download_size: int = 0

        self.download_pool: list = []

        self._token: MBToken | None = None

    @property
    def client(self) -> aiohttp.ClientSession:
        if self._client is None:
            self._client = aiohttp.ClientSession(**self._client_kwargs)
        return self._client

    @client.setter
    def client(self, client):
        self._client = client

    async def __aenter__(self) -> MBClient:
        if (await self.client.get(f"{self.host_url}/alive")).status != HTTPStatus.OK:
            raise RuntimeError("Server is not reachable.")

        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        if self._client is not None:
            await self._client.close()

    def __iter__(self):
        return self.download_pool.__iter__()

    def __len__(self):
        return self.download_pool.__len__()

    def clear(self):
        self.download_pool.clear()
        self.download_size = 0
        self.current_download_size = 0

    def print(self, *args, **kwargs):
        self.console.print(*args, **kwargs)

    async def _header(self):
        if not self.username or not self.password:
            return {}

        if self._token and self._token.expiry > datetime.now(UTC) + timedelta(0, 30):
            return {"Authorization": f"Bearer {self._token.token}"}

        result = await self.client.post(
            f"{self.host_url}/user/token",
            data={"username": self.username, "password": self.password},
        )
        if result.status != HTTPStatus.OK:
            return {}

        self._token = MBToken((await result.json())["access_token"])

        return {"Authorization": f"Bearer {self._token.token}"}

    async def me(self):
        result = await self.client.get(
            f"{self.host_url}/user/whoami", headers=await self._header()
        )
        if result.status != HTTPStatus.OK:
            raise RuntimeError("Failed to get user info.")
        return await result.json()

    async def download(
        self,
        record: str | uuid.UUID | list[str | uuid.UUID] | MBRecord | list[MBRecord],
    ):
        if isinstance(record, list):
            self.download_size += len(record)
            async with anyio.create_task_group() as tg:
                for r in record:
                    tg.start_soon(self.download, r)
        else:
            record_id: str | uuid.UUID = (
                record.id if isinstance(record, MBRecord) else record
            )

            async with self.semaphore:
                result = await self.client.post(
                    f"{self.host_url}/waveform", json=[str(record_id)]
                )
                self.current_download_size += 1
                if result.status != HTTPStatus.OK:
                    self.print(
                        f"Fail to download file [green]{record_id}[/]. "
                        f"[[red]{self.current_download_size}/{self.download_size}[/]]."
                    )
                else:
                    self.download_pool.append(
                        MBRecord.new_record((await result.json())["records"][0])
                    )
                    self.print(
                        f"Successfully downloaded file [green]{record_id}[/]. "
                        f"[[red]{self.current_download_size}/{self.download_size}[/]]."
                    )

        return self

    @staticmethod
    async def _retry(
        fn,
        retries: int = 3,
        delay: float = 1,
        backoff: float = 2,
        exceptions=(Exception,),
    ):
        attempt: int = 0
        while True:
            try:
                return await fn()
            except exceptions:
                attempt += 1
                if attempt > retries:
                    raise
                await anyio.sleep(delay)
                delay *= backoff

    async def upload(
        self,
        region: str,
        path: str | Generator,
        wait_for_result: bool = False,
        overwrite_existing: bool = True,
    ):
        if not self.username or not self.password:
            self.print("Upload requires authentication.")
            return

        if isinstance(path, Generator):
            async with anyio.create_task_group() as tg:
                for file in path:
                    tg.start_soon(self.upload, region, file, wait_for_result)
            return

        def _include(parent: str, file_name: str) -> bool:
            if (
                0
                < self.max_file_size
                < os.path.getsize(os.path.join(parent, file_name))
            ):
                return False
            file_name = file_name.lower()
            if file_name.endswith((".tar.gz", ".zip")):
                return True

            return "v1a" in file_name or "v2a" in file_name

        if os.path.isdir(path):
            file_list: list[str] = []
            for root, _, files in os.walk(path):
                file_list.extend(
                    os.path.join(root, f) for f in files if _include(root, f)
                )
            self.upload_size = len(file_list)
            self.current_upload_size = 0
            async with anyio.create_task_group() as tg:
                for file in file_list:
                    tg.start_soon(self.upload, region, file, wait_for_result)

            return

        if not _include("", path) or not os.path.exists(path):
            if self.upload_size > 0:
                self.current_upload_size += 1
            return

        base_name = os.path.basename(path)

        async with self.semaphore:
            with open(path, "rb") as file:
                form = aiohttp.FormData()
                form.add_field(
                    "archives",
                    file,
                    filename=base_name,
                    content_type="multipart/form-data",
                )

                async def _post():
                    return await self.client.post(
                        f"{self.host_url}/{region}/upload"
                        f"?wait_for_result={'true' if wait_for_result else 'false'}"
                        f"&overwrite_existing={'true' if overwrite_existing else 'false'}",
                        data=form,
                        headers=await self._header(),
                    )

                result = await self._retry(_post)
                if result.status != HTTPStatus.ACCEPTED:
                    raise RuntimeError("Failed to upload.")

            if self.upload_size > 0:
                self.current_upload_size += 1
                self.print(
                    f"Successfully uploaded file [green]{base_name}[/]. "
                    f"[[red]{self.current_upload_size}/{self.upload_size}[/]]."
                )
            else:
                self.print(f"Successfully uploaded file [green]{base_name}[/].")

            for task_id in (await result.json())["task_ids"]:
                self.tasks[task_id] = 0

    async def jackpot(self) -> MBRecord | None:
        result = await self.client.get(f"{self.host_url}/waveform/jackpot")
        if result.status != HTTPStatus.OK:
            self.print("[red]Failed to get jackpot waveform.[/]")
            return None

        return MBRecord.new_record(await result.json())

    async def search(self, query: QueryConfig | dict) -> list[MBRecord] | None:
        result = await self.client.post(
            f"{self.host_url}/query",
            json=query.model_dump(exclude_none=True)
            if isinstance(query, QueryConfig)
            else query,
        )
        if result.status != HTTPStatus.OK:
            self.print("[red]Failed to perform query.[/]")
            return None

        return [MBRecord.new_record(r) for r in (await result.json())["records"]]

    async def retrieve_all(self, query: QueryConfig | dict):
        search_after = None
        json_query = (
            query.model_dump(exclude_none=True)
            if isinstance(query, QueryConfig)
            else query
        )
        while True:
            if search_after is not None:
                json_query["pagination"]["search_after"] = search_after
            result = await self.client.post(f"{self.host_url}/search", json=json_query)
            if result.status != HTTPStatus.OK:
                self.print("[red]Failed to perform query.[/]")
                return

            result_json = await result.json()
            search_after = result_json["pagination"]["search_after"]

            if not result_json["records"]:
                return

            for r in result_json["records"]:
                yield MBRecord.new_record(r)

    async def task_status(self, task_id: str):
        result = await self.client.get(f"{self.host_url}/task/status/{task_id}")
        if result.status != HTTPStatus.OK:
            del self.tasks[task_id]
            return

        response = await result.json()
        self.tasks[task_id] = response["current_size"] / max(1, response["total_size"])
        self.print(f"{task_id}: {self.tasks[task_id]:.2%}")

    async def status(self):
        while self.tasks:
            for task_id in track(
                list(self.tasks.keys()),
                description="Checking status...",
                console=self.console,
            ):
                await self.task_status(task_id)
            await anyio.sleep(2)


async def main():
    async with MBClient("https://tlcfem.top/mb/api", timeout=100) as client:
        counter = 0
        async for _ in client.retrieve_all(
            QueryConfig(
                min_magnitude=6,
                min_pga=300,
                pagination=PaginationConfig(page_size=100),
            )
        ):
            counter += 1

        print(counter)


if __name__ == "__main__":
    anyio.run(main)
